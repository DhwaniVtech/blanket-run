
const {
  GetCommand,
  TransactWriteCommand,
} = require("@aws-sdk/lib-dynamodb");

const { randomUUID } = require("crypto");

const { documentClient } = require("./dynamoDBClient");
const { buildRerouteTransaction } = require("./rerouteTransaction");

async function getRecord(client, tableName, PK, SK = "METADATA") {
  const result = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: { PK, SK },
      ConsistentRead: true,
    })
  );

  return result.Item || null;
}

async function getExistingReroute(client, tableName, idempotencyKey) {
  const idempotencyRecord = await getRecord(
    client,
    tableName,
    `REROUTE_IDEMPOTENCY#${idempotencyKey}`
  );

  if (!idempotencyRecord) {
    return null;
  }

  return idempotencyRecord;
}

function createError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function rerouteReservation({
  tableName = "BlanketRun",
  reservationId,
  targetRequestId,
  rerouteQuantity,
  volunteerId,
  expectedVersion,
  idempotencyKey,
  timestamp = new Date().toISOString(),
  client = documentClient,
}) {
  if (!reservationId) {
    throw createError("Reservation ID is required", 400);
  }

  if (!targetRequestId) {
    throw createError("Destination shelter request ID is required", 400);
  }

  if (!volunteerId) {
    throw createError("Volunteer ID is required", 400);
  }

  if (!idempotencyKey) {
    throw createError("Idempotency key is required", 400);
  }

  if (
    !Number.isSafeInteger(rerouteQuantity) ||
    rerouteQuantity <= 0
  ) {
    throw createError("Invalid reroute quantity", 400);
  }

  if (
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion <= 0
  ) {
    throw createError("Invalid reservation version", 400);
  }

  // Check idempotency before reading or modifying any records.
  const existingReroute = await getExistingReroute(
    client,
    tableName,
    idempotencyKey
  );

  if (existingReroute) {
    if (
      existingReroute.reservationId !== reservationId ||
      existingReroute.volunteerId !== volunteerId
    ) {
      throw createError(
        "Idempotency key has already been used for another reroute",
        409
      );
    }

    return {
      ...existingReroute.transitionResult,
      duplicate: true,
    };
  }

  const reservation = await getRecord(
    client,
    tableName,
    `RESERVATION#${reservationId}`
  );

  if (!reservation) {
    throw createError("Reservation not found", 404);
  }

  if (reservation.volunteerId !== volunteerId) {
    throw createError(
      "Volunteer does not own this reservation",
      403
    );
  }

  if (reservation.version !== expectedVersion) {
    throw createError("Reservation version mismatch", 409);
  }

  if (reservation.requestId === targetRequestId) {
    throw createError(
      "Destination must differ from the current shelter",
      400
    );
  }

  const sourceRequest = await getRecord(
    client,
    tableName,
    `REQUEST#${reservation.requestId}`
  );

  if (!sourceRequest) {
    throw createError("Source shelter request not found", 404);
  }

  const targetRequest = await getRecord(
    client,
    tableName,
    `REQUEST#${targetRequestId}`
  );

  if (!targetRequest) {
    throw createError("Destination shelter request not found", 404);
  }

  const isFullReroute = rerouteQuantity === reservation.quantity;

  const rerouteId = randomUUID();

  const newReservationId = isFullReroute
    ? undefined
    : `RES-${randomUUID()}`;

  const transaction = buildRerouteTransaction({
    tableName,
    reservation,
    sourceRequest,
    targetRequest,
    rerouteQuantity,
    expectedVersion,
    volunteerId,
    idempotencyKey,
    timestamp,
    rerouteId,
    newReservationId,
  });

  try {
    await client.send(new TransactWriteCommand(transaction));

    return {
      ...transaction.TransactItems[
        transaction.TransactItems.length - 1
      ].Put.Item.transitionResult,
      duplicate: false,
    };
  } catch (error) {
    // Another request may have completed this reroute first.
    const rerouteAfterFailure = await getExistingReroute(
      client,
      tableName,
      idempotencyKey
    );

    if (rerouteAfterFailure) {
      if (
        rerouteAfterFailure.reservationId !== reservationId ||
        rerouteAfterFailure.volunteerId !== volunteerId
      ) {
        throw createError(
          "Idempotency key has already been used for another reroute",
          409
        );
      }

      return {
        ...rerouteAfterFailure.transitionResult,
        duplicate: true,
      };
    }

    // A different reroute may have changed the reservation version.
    const latestReservation = await getRecord(
      client,
      tableName,
      `RESERVATION#${reservationId}`
    );

    if (
      latestReservation &&
      latestReservation.version !== expectedVersion
    ) {
      throw createError(
        "Reservation was modified by another operation. Refresh and retry.",
        409
      );
    }

    throw error;
  }
}

module.exports = {
  rerouteReservation,
  getExistingReroute,
};
