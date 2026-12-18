
function buildReservationTransaction({
  tableName,
  bundleId,
  requestId,
  reservationId,
  idempotencyKey,
  quantity,
  bundleVersion,
  requestVersion,
  createdAt,
}) {
  // Validate required identifiers
  if (
    !tableName ||
    !bundleId ||
    !requestId ||
    !reservationId ||
    !idempotencyKey ||
    !createdAt
  ) {
    throw new Error("Missing required reservation details");
  }

  // Validate quantity
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("Quantity must be a positive safe integer");
  }

  // Validate record versions
  if (
    !Number.isSafeInteger(bundleVersion) ||
    bundleVersion < 1 ||
    !Number.isSafeInteger(requestVersion) ||
    requestVersion < 1
  ) {
    throw new Error("Invalid record version");
  }

  // Reservation record
  const reservation = {
    PK: `RESERVATION#${reservationId}`,
    SK: "METADATA",
    entityType: "RESERVATION",
    reservationId,
    bundleId,
    requestId,
    quantity,
    status: "RESERVED",
    version: 1,
    idempotencyKey,
    createdAt,
    updatedAt: createdAt,
  };

  // Idempotency record
  const idempotencyRecord = {
    PK: `IDEMPOTENCY#${idempotencyKey}`,
    SK: "METADATA",
    entityType: "IDEMPOTENCY",
    reservationId,
    createdAt,
  };

  return {
    TransactItems: [
      // 1. Update bundle inventory
      {
        Update: {
          TableName: tableName,
          Key: {
            PK: `BUNDLE#${bundleId}`,
            SK: "METADATA",
          },
          UpdateExpression:
            "SET availableQuantity = availableQuantity - :qty, " +
            "reservedQuantity = reservedQuantity + :qty, " +
            "#version = #version + :one, updatedAt = :now",
          ConditionExpression:
            "availableQuantity >= :qty AND #version = :expectedVersion",
          ExpressionAttributeNames: {
            "#version": "version",
          },
          ExpressionAttributeValues: {
            ":qty": quantity,
            ":one": 1,
            ":expectedVersion": bundleVersion,
            ":now": createdAt,
          },
        },
      },

      // 2. Update shelter request
      {
        Update: {
          TableName: tableName,
          Key: {
            PK: `REQUEST#${requestId}`,
            SK: "METADATA",
          },
          UpdateExpression:
            "SET remainingQuantity = remainingQuantity - :qty, " +
            "allocatedQuantity = allocatedQuantity + :qty, " +
            "#version = #version + :one, updatedAt = :now",
          ConditionExpression:
            "remainingQuantity >= :qty " +
            "AND #version = :expectedVersion " +
            "AND verified = :verified " +
            "AND #status = :pending",
          ExpressionAttributeNames: {
            "#version": "version",
            "#status": "status",
          },
          ExpressionAttributeValues: {
            ":qty": quantity,
            ":one": 1,
            ":expectedVersion": requestVersion,
            ":now": createdAt,
            ":verified": true,
            ":pending": "PENDING",
          },
        },
      },

      // 3. Create reservation
      {
        Put: {
          TableName: tableName,
          Item: reservation,
          ConditionExpression:
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        },
      },

      // 4. Create idempotency record
      {
        Put: {
          TableName: tableName,
          Item: idempotencyRecord,
          ConditionExpression:
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        },
      },
    ],
  };
}

module.exports = {
  buildReservationTransaction,
};
