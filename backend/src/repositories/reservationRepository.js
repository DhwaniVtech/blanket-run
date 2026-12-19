
const {
  GetCommand,
  TransactWriteCommand,
} = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");
const { buildReservationTransaction } = require("./reservationTransaction");
const {
  buildReservationClaimTransaction,
} = require("./reservationClaimTransaction");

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

async function getExistingReservation(client, tableName, idempotencyKey) {
  const idempotencyRecord = await getRecord(
    client,
    tableName,
    `IDEMPOTENCY#${idempotencyKey}`
  );

  if (!idempotencyRecord) {
    return null;
  }

  return getRecord(
    client,
    tableName,
    `RESERVATION#${idempotencyRecord.reservationId}`
  );
}

async function createReservation({
  tableName = "BlanketRun",
  bundleId,
  requestId,
  reservationId,
  idempotencyKey,
  quantity,
  bundleVersion,
  requestVersion,
  createdAt = new Date().toISOString(),
  client = documentClient,
}) {
  if (!idempotencyKey) {
    throw new Error("Idempotency key is required");
  }

  const existingReservation = await getExistingReservation(
    client,
    tableName,
    idempotencyKey
  );

  if (existingReservation) {
    return {
      reservation: existingReservation,
      duplicate: true,
    };
  }

  const transaction = buildReservationTransaction({
    tableName,
    bundleId,
    requestId,
    reservationId,
    idempotencyKey,
    quantity,
    bundleVersion,
    requestVersion,
    createdAt,
  });

  try {
    await client.send(new TransactWriteCommand(transaction));

    return {
      reservation: {
        reservationId,
        bundleId,
        requestId,
        quantity,
        status: "RESERVED",
        version: 1,
        idempotencyKey,
        createdAt,
        updatedAt: createdAt,
      },
      duplicate: false,
    };
  } catch (error) {
    const reservationAfterFailure = await getExistingReservation(
      client,
      tableName,
      idempotencyKey
    );

    if (reservationAfterFailure) {
      return {
        reservation: reservationAfterFailure,
        duplicate: true,
      };
    }

    throw error;
  }
}

async function claimReservation({
  tableName = "BlanketRun",
  reservationId,
  volunteerId,
  claimedAt = new Date().toISOString(),
  client = documentClient,
}) {
  if (!reservationId) {
    throw new Error("Reservation ID is required");
  }

  if (!volunteerId) {
    throw new Error("Volunteer ID is required");
  }

  const reservation = await getRecord(
    client,
    tableName,
    `RESERVATION#${reservationId}`
  );

  if (!reservation) {
    const error = new Error("Reservation not found");
    error.statusCode = 404;
    throw error;
  }

  if (reservation.status !== "RESERVED") {
    const error = new Error("Reservation is not available to claim");
    error.statusCode = 409;
    throw error;
  }

  if (reservation.volunteerId) {
    const error = new Error("Reservation has already been claimed");
    error.statusCode = 409;
    throw error;
  }

  const expectedVersion = reservation.version ?? 1;

  const transaction = buildReservationClaimTransaction({
    tableName,
    reservation,
    volunteerId,
    expectedVersion,
    claimedAt,
  });

  try {
    await client.send(new TransactWriteCommand(transaction));

    return {
      reservation: {
        ...reservation,
        volunteerId,
        claimedAt,
        updatedAt: claimedAt,
        version: expectedVersion + 1,
      },
      duplicate: false,
    };
  } catch (error) {
    // A competing claim may have won after our initial read.
    const latestReservation = await getRecord(
      client,
      tableName,
      `RESERVATION#${reservationId}`
    );

    if (latestReservation?.volunteerId) {
      const conflict = new Error("Reservation has already been claimed");
      conflict.statusCode = 409;
      throw conflict;
    }

    throw error;
  }
}

module.exports = {
  createReservation,
  getExistingReservation,
  claimReservation,
};
