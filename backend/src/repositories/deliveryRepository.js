
const {
  GetCommand,
  UpdateCommand,
  TransactWriteCommand,
} = require("@aws-sdk/lib-dynamodb");

const { randomUUID } = require("crypto");

const { documentClient } = require("./dynamoDBClient");

const {
  buildDeliveryTransaction,
  ALLOWED_TRANSITIONS,
} = require("./deliveryTransaction");

async function getRecord(client, tableName, PK) {
  const result = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  return result.Item || null;
}

async function getExistingDelivery(client, tableName, idempotencyKey) {
  const idempotencyRecord = await getRecord(
    client,
    tableName,
    `DELIVERY_IDEMPOTENCY#${idempotencyKey}`
  );

  if (!idempotencyRecord) {
    return null;
  }

  const storedReservation =
    idempotencyRecord.transitionResult?.reservation;

  if (storedReservation) {
    return {
      reservation: storedReservation,
      idempotencyRecord,
    };
  }

  const reservation = await getRecord(
    client,
    tableName,
    `RESERVATION#${idempotencyRecord.reservationId}`
  );

  if (!reservation) {
    throw new Error(
      "Idempotency record exists but reservation was not found"
    );
  }

  return {
    reservation,
    idempotencyRecord,
  };
}

function resolveDuplicate(
  existing,
  reservationId,
  nextStatus,
  volunteerId
) {
  const record = existing.idempotencyRecord;

  if (
    record.reservationId !== reservationId ||
    record.nextStatus !== nextStatus
  ) {
    throw new Error(
      "Idempotency key already used for a different delivery transition"
    );
  }

  if (record.volunteerId !== volunteerId) {
    const error = new Error(
      "Volunteer is not authorized to access this delivery operation"
    );
    error.statusCode = 403;
    throw error;
  }

  return {
    reservation: existing.reservation,
    duplicate: true,
  };
}

function assertReservationOwnership(reservation, volunteerId) {
  if (
    !reservation.volunteerId ||
    reservation.volunteerId !== volunteerId
  ) {
    const error = new Error(
      "Volunteer does not own this reservation"
    );
    error.statusCode = 403;
    throw error;
  }
}

async function ensureReservationVersion(
  client,
  tableName,
  reservation
) {
  if (
    Number.isSafeInteger(reservation.version) &&
    reservation.version >= 1
  ) {
    return reservation;
  }

  try {
    await client.send(
      new UpdateCommand({
        TableName: tableName,
        Key: {
          PK: `RESERVATION#${reservation.reservationId}`,
          SK: "METADATA",
        },
        UpdateExpression: "SET #version = :initialVersion",
        ConditionExpression: "attribute_not_exists(#version)",
        ExpressionAttributeNames: {
          "#version": "version",
        },
        ExpressionAttributeValues: {
          ":initialVersion": 1,
        },
      })
    );
  } catch (error) {
    if (error.name !== "ConditionalCheckFailedException") {
      throw error;
    }
  }

  const refreshedReservation = await getRecord(
    client,
    tableName,
    `RESERVATION#${reservation.reservationId}`
  );

  if (!refreshedReservation) {
    throw new Error("Reservation not found");
  }

  if (
    !Number.isSafeInteger(refreshedReservation.version) ||
    refreshedReservation.version < 1
  ) {
    throw new Error("Reservation version could not be initialized");
  }

  return refreshedReservation;
}

function createDeliveryReference(timestamp) {
  const year = new Date(timestamp).getUTCFullYear();

  if (!Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new Error("Invalid delivery timestamp");
  }

  return `DEL-${year}-${randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase()}`;
}

async function updateDeliveryStatus({
  reservationId,
  nextStatus,
  expectedVersion,
  volunteerId,
  idempotencyKey,
  timestamp = new Date().toISOString(),
  tableName = "BlanketRun",
  client = documentClient,
}) {
  if (
    typeof reservationId !== "string" ||
    !reservationId.trim()
  ) {
    throw new Error("Reservation ID is required");
  }

  if (!Object.values(ALLOWED_TRANSITIONS).includes(nextStatus)) {
    throw new Error("Invalid delivery status transition");
  }

  if (
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    throw new Error("Invalid reservation version");
  }

  if (
    typeof volunteerId !== "string" ||
    !volunteerId.trim()
  ) {
    throw new Error("Volunteer identity is required");
  }

  if (
    typeof idempotencyKey !== "string" ||
    !idempotencyKey.trim()
  ) {
    throw new Error("Idempotency key is required");
  }

  if (!timestamp || Number.isNaN(Date.parse(timestamp))) {
    throw new Error("Invalid delivery timestamp");
  }

  // Check idempotency before processing a new transition.
  const existingDelivery = await getExistingDelivery(
    client,
    tableName,
    idempotencyKey
  );

  if (existingDelivery) {
    return resolveDuplicate(
      existingDelivery,
      reservationId,
      nextStatus,
      volunteerId
    );
  }

  let reservation = await getRecord(
    client,
    tableName,
    `RESERVATION#${reservationId}`
  );

  if (!reservation) {
    throw new Error("Reservation not found");
  }

  // Verify ownership before changing or initializing reservation data.
  assertReservationOwnership(reservation, volunteerId);

  reservation = await ensureReservationVersion(
    client,
    tableName,
    reservation
  );

  // Check ownership again after refreshing the reservation.
  assertReservationOwnership(reservation, volunteerId);

  if (reservation.version !== expectedVersion) {
    throw new Error("Reservation version conflict");
  }

  if (ALLOWED_TRANSITIONS[reservation.status] !== nextStatus) {
    throw new Error("Invalid delivery status transition");
  }

  if (
    !Number.isSafeInteger(reservation.quantity) ||
    reservation.quantity <= 0 ||
    !reservation.bundleId ||
    !reservation.requestId
  ) {
    throw new Error("Invalid reservation details");
  }

  let deliveryReference;
  let bundleVersion;
  let requestVersion;
  let requestAllocatedQuantity;
  let requestDeliveredQuantity;
  let publicDeliveryDetails;

  if (nextStatus === "DELIVERED") {
    const [bundle, request] = await Promise.all([
      getRecord(
        client,
        tableName,
        `BUNDLE#${reservation.bundleId}`
      ),
      getRecord(
        client,
        tableName,
        `REQUEST#${reservation.requestId}`
      ),
    ]);

    if (!bundle || !request) {
      throw new Error("Bundle or shelter request not found");
    }

    if (
      !Number.isSafeInteger(bundle.version) ||
      bundle.version < 1 ||
      !Number.isSafeInteger(request.version) ||
      request.version < 1
    ) {
      throw new Error("Invalid bundle or request version");
    }

    requestAllocatedQuantity = request.allocatedQuantity;
    requestDeliveredQuantity = request.deliveredQuantity;

    if (
      !Number.isSafeInteger(requestAllocatedQuantity) ||
      requestAllocatedQuantity < 0 ||
      !Number.isSafeInteger(requestDeliveredQuantity) ||
      requestDeliveredQuantity < 0 ||
      requestDeliveredQuantity > requestAllocatedQuantity
    ) {
      throw new Error("Invalid shelter request quantities");
    }

    const outstandingAllocatedQuantity =
      requestAllocatedQuantity - requestDeliveredQuantity;

    if (outstandingAllocatedQuantity < reservation.quantity) {
      throw new Error(
        "Insufficient outstanding allocated quantity for delivery"
      );
    }

    if (
      !Number.isSafeInteger(bundle.reservedQuantity) ||
      bundle.reservedQuantity < reservation.quantity
    ) {
      throw new Error("Insufficient reserved bundle quantity");
    }

    bundleVersion = bundle.version;
    requestVersion = request.version;

    deliveryReference = createDeliveryReference(timestamp);

    const isPublicDelivery =
      reservation.isTestData === false &&
      bundle.isTestData === false &&
      request.isTestData === false;

    if (isPublicDelivery) {
      publicDeliveryDetails = {
        deliveryReference,
        quantity: reservation.quantity,
        deliveredAt: timestamp,
      };
    }
  }

  const transaction = buildDeliveryTransaction({
    tableName,
    reservation,
    expectedVersion,
    nextStatus,
    volunteerId,
    idempotencyKey,
    timestamp,
    deliveryReference,
    bundleVersion,
    requestVersion,
    requestAllocatedQuantity,
    requestDeliveredQuantity,
    publicDeliveryDetails,
  });

  try {
    await client.send(
      new TransactWriteCommand(transaction)
    );

    return {
      reservation:
        transaction.TransactItems[2].Put.Item
          .transitionResult.reservation,
      duplicate: false,
    };
  } catch (error) {
    let reservationAfterFailure;

    try {
      reservationAfterFailure = await getExistingDelivery(
        client,
        tableName,
        idempotencyKey
      );
    } catch {
      throw error;
    }

    if (reservationAfterFailure) {
      return resolveDuplicate(
        reservationAfterFailure,
        reservationId,
        nextStatus,
        volunteerId
      );
    }

    throw error;
  }
}

module.exports = {
  updateDeliveryStatus,
  getExistingDelivery,
  createDeliveryReference,
};
