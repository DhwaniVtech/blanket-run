
const {
  GetCommand,
  TransactWriteCommand,
} = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");
const { buildReservationTransaction } = require("./reservationTransaction");

async function getExistingReservation(client, tableName, idempotencyKey) {
  const idempotencyResult = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: `IDEMPOTENCY#${idempotencyKey}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  if (!idempotencyResult.Item) {
    return null;
  }

  const reservationResult = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: `RESERVATION#${idempotencyResult.Item.reservationId}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  return reservationResult.Item || null;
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

  // Check whether this request was already processed.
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

  // Build the transaction using our existing service.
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
    await client.send(
      new TransactWriteCommand(transaction)
    );

    return {
      reservation: {
        reservationId,
        bundleId,
        requestId,
        quantity,
        status: "RESERVED",
        idempotencyKey,
        createdAt,
        updatedAt: createdAt,
      },
      duplicate: false,
    };
  } catch (error) {
    // Another concurrent request may have used the same key.
    // Check whether that request successfully created the reservation.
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

    // Preserve the original AWS error for proper handling upstream.
    throw error;
  }
}

module.exports = {
  createReservation,
  getExistingReservation,
};
