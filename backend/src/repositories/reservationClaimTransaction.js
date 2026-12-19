function buildReservationClaimTransaction({
  tableName,
  reservation,
  volunteerId,
  expectedVersion,
  claimedAt,
}) {
  if (!tableName) {
    throw new Error("Table name is required");
  }

  if (!reservation?.reservationId) {
    throw new Error("Reservation ID is required");
  }

  if (!volunteerId) {
    throw new Error("Volunteer ID is required");
  }

  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new Error("Valid expected version is required");
  }

  if (!claimedAt) {
    throw new Error("Claim timestamp is required");
  }

  if (reservation.status !== "RESERVED") {
    throw new Error("Only RESERVED reservations can be claimed");
  }

  const reservationPK = `RESERVATION#${reservation.reservationId}`;

  return {
    TransactItems: [
      {
        Update: {
          TableName: tableName,
          Key: {
            PK: reservationPK,
            SK: "METADATA",
          },
          UpdateExpression:
            "SET #volunteerId = :volunteerId, #claimedAt = :claimedAt, #updatedAt = :claimedAt, #version = #version + :one",
          ConditionExpression:
            "#status = :reserved AND #version = :expectedVersion AND attribute_not_exists(#volunteerId)",
          ExpressionAttributeNames: {
            "#volunteerId": "volunteerId",
            "#claimedAt": "claimedAt",
            "#updatedAt": "updatedAt",
            "#version": "version",
            "#status": "status",
          },
          ExpressionAttributeValues: {
            ":volunteerId": volunteerId,
            ":claimedAt": claimedAt,
            ":one": 1,
            ":reserved": "RESERVED",
            ":expectedVersion": expectedVersion,
          },
        },
      },
      {
        Put: {
          TableName: tableName,
          Item: {
            PK: reservationPK,
            SK: `AUDIT#CLAIM#${claimedAt}`,
            entityType: "RESERVATION_AUDIT",
            reservationId: reservation.reservationId,
            action: "CLAIMED",
            volunteerId,
            timestamp: claimedAt,
          },
          ConditionExpression:
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        },
      },
    ],
  };
}

module.exports = {
  buildReservationClaimTransaction,
};