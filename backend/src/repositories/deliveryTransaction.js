
const ALLOWED_TRANSITIONS = {
  RESERVED: "PICKED_UP",
  PICKED_UP: "IN_TRANSIT",
  IN_TRANSIT: "DELIVERED",
};

function buildDeliveryTransaction({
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
}) {
  if (!tableName || !reservation || !reservation.reservationId) {
    throw new Error("Missing required delivery details");
  }

  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new Error("Invalid reservation version");
  }

  if (ALLOWED_TRANSITIONS[reservation.status] !== nextStatus) {
    throw new Error("Invalid delivery status transition");
  }

  if (typeof volunteerId !== "string" || !volunteerId.trim()) {
    throw new Error("Volunteer identity is required");
  }

  if (
    !reservation.volunteerId ||
    reservation.volunteerId !== volunteerId
  ) {
    throw new Error("Volunteer does not own this reservation");
  }

  if (
    typeof idempotencyKey !== "string" ||
    !idempotencyKey.trim()
  ) {
    throw new Error("Idempotency key is required");
  }

  if (!timestamp) {
    throw new Error("Timestamp is required");
  }

  if (
    nextStatus === "DELIVERED" &&
    (
      !deliveryReference ||
      !Number.isSafeInteger(bundleVersion) ||
      bundleVersion < 1 ||
      !Number.isSafeInteger(requestVersion) ||
      requestVersion < 1 ||
      !Number.isSafeInteger(requestAllocatedQuantity) ||
      requestAllocatedQuantity < 0 ||
      !Number.isSafeInteger(requestDeliveredQuantity) ||
      requestDeliveredQuantity < 0 ||
      requestDeliveredQuantity > requestAllocatedQuantity
    )
  ) {
    throw new Error("Invalid delivery completion details");
  }

  const reservationId = reservation.reservationId;
  const quantity = reservation.quantity;

  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("Invalid reservation quantity");
  }

  if (
    nextStatus === "DELIVERED" &&
    requestAllocatedQuantity - requestDeliveredQuantity < quantity
  ) {
    throw new Error("Insufficient outstanding allocated quantity");
  }

  if (publicDeliveryDetails !== undefined && nextStatus !== "DELIVERED") {
    throw new Error("Public delivery details require DELIVERED status");
  }

  if (publicDeliveryDetails !== undefined) {
    const {
      deliveryReference: publicReference,
      quantity: publicQuantity,
      deliveredAt,
    } = publicDeliveryDetails;

    if (
      publicReference !== deliveryReference ||
      publicQuantity !== quantity ||
      deliveredAt !== timestamp
    ) {
      throw new Error("Invalid public delivery details");
    }
  }

  const updatedReservation = {
    ...reservation,
    status: nextStatus,
    version: expectedVersion + 1,
    updatedAt: timestamp,
    lastUpdatedBy: volunteerId,
  };

  if (nextStatus === "PICKED_UP") {
    updatedReservation.pickedUpAt = timestamp;
  }

  if (nextStatus === "IN_TRANSIT") {
    updatedReservation.inTransitAt = timestamp;
  }

  if (nextStatus === "DELIVERED") {
    updatedReservation.deliveredAt = timestamp;
    updatedReservation.deliveryReference = deliveryReference;
  }

  const updateExpressionParts = [
    "#status = :nextStatus",
    "#version = #version + :one",
    "updatedAt = :timestamp",
    "lastUpdatedBy = :volunteerId",
  ];

  const expressionAttributeNames = {
    "#status": "status",
    "#version": "version",
    "#volunteerId": "volunteerId",
  };

  const expressionAttributeValues = {
    ":expectedStatus": reservation.status,
    ":nextStatus": nextStatus,
    ":expectedVersion": expectedVersion,
    ":one": 1,
    ":timestamp": timestamp,
    ":volunteerId": volunteerId,
  };

  if (nextStatus === "PICKED_UP") {
    updateExpressionParts.push("pickedUpAt = :timestamp");
  }

  if (nextStatus === "IN_TRANSIT") {
    updateExpressionParts.push("inTransitAt = :timestamp");
  }

  if (nextStatus === "DELIVERED") {
    updateExpressionParts.push(
      "deliveredAt = :timestamp",
      "deliveryReference = :deliveryReference"
    );

    expressionAttributeValues[":deliveryReference"] =
      deliveryReference;
  }

  const transactItems = [
    {
      Update: {
        TableName: tableName,
        Key: {
          PK: `RESERVATION#${reservationId}`,
          SK: "METADATA",
        },
        UpdateExpression: `SET ${updateExpressionParts.join(", ")}`,
        ConditionExpression:
          "#status = :expectedStatus " +
          "AND #version = :expectedVersion " +
          "AND #volunteerId = :volunteerId",
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
      },
    },
    {
      Put: {
        TableName: tableName,
        Item: {
          PK: `DELIVERY_AUDIT#${reservationId}`,
          SK: `VERSION#${expectedVersion + 1}`,
          entityType: "DELIVERY_AUDIT",
          reservationId,
          bundleId: reservation.bundleId,
          requestId: reservation.requestId,
          quantity,
          previousStatus: reservation.status,
          newStatus: nextStatus,
          volunteerId,
          timestamp,
          ...(nextStatus === "DELIVERED" && {
            deliveryReference,
          }),
        },
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      },
    },
    {
      Put: {
        TableName: tableName,
        Item: {
          PK: `DELIVERY_IDEMPOTENCY#${idempotencyKey}`,
          SK: "METADATA",
          entityType: "DELIVERY_IDEMPOTENCY",
          reservationId,
          nextStatus,
          volunteerId,
          createdAt: timestamp,
          transitionResult: {
            reservation: updatedReservation,
          },
        },
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      },
    },
  ];

  if (nextStatus === "DELIVERED") {
    transactItems.push({
      Update: {
        TableName: tableName,
        Key: {
          PK: `BUNDLE#${reservation.bundleId}`,
          SK: "METADATA",
        },
        UpdateExpression:
          "SET reservedQuantity = reservedQuantity - :qty, " +
          "deliveredQuantity = deliveredQuantity + :qty, " +
          "#version = #version + :one, updatedAt = :timestamp",
        ConditionExpression:
          "reservedQuantity >= :qty AND #version = :bundleVersion",
        ExpressionAttributeNames: {
          "#version": "version",
        },
        ExpressionAttributeValues: {
          ":qty": quantity,
          ":one": 1,
          ":bundleVersion": bundleVersion,
          ":timestamp": timestamp,
        },
      },
    });

    transactItems.push({
      Update: {
        TableName: tableName,
        Key: {
          PK: `REQUEST#${reservation.requestId}`,
          SK: "METADATA",
        },
        UpdateExpression:
          "SET deliveredQuantity = deliveredQuantity + :qty, " +
          "#version = #version + :one, updatedAt = :timestamp",
        ConditionExpression:
          "allocatedQuantity = :allocatedQuantity " +
          "AND deliveredQuantity = :deliveredQuantity " +
          "AND #version = :requestVersion",
        ExpressionAttributeNames: {
          "#version": "version",
        },
        ExpressionAttributeValues: {
          ":qty": quantity,
          ":one": 1,
          ":allocatedQuantity": requestAllocatedQuantity,
          ":deliveredQuantity": requestDeliveredQuantity,
          ":requestVersion": requestVersion,
          ":timestamp": timestamp,
        },
      },
    });

    if (publicDeliveryDetails) {
      transactItems.push({
        Put: {
          TableName: tableName,
          Item: {
            PK: `PUBLIC_DELIVERY#${deliveryReference}`,
            SK: "METADATA",
            entityType: "PUBLIC_DELIVERY",
            deliveryReference,
            status: "DELIVERED",
            quantity,
            deliveredAt: timestamp,
            createdAt: timestamp,
          },
          ConditionExpression:
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        },
      });
    }
  }

  return {
    TransactItems: transactItems,
  };
}

module.exports = {
  buildDeliveryTransaction,
  ALLOWED_TRANSITIONS,
};
