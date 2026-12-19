
function buildRerouteTransaction({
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
}) {
  if (
    !tableName ||
    !reservation ||
    !sourceRequest ||
    !targetRequest ||
    !volunteerId ||
    !idempotencyKey ||
    !timestamp ||
    !rerouteId
  ) {
    throw new Error("Missing required reroute details");
  }

  const isValidPositiveInteger = (value) =>
    Number.isSafeInteger(value) && value > 0;

  if (
    !isValidPositiveInteger(rerouteQuantity) ||
    !isValidPositiveInteger(expectedVersion) ||
    !isValidPositiveInteger(reservation.quantity) ||
    rerouteQuantity > reservation.quantity
  ) {
    throw new Error("Invalid reroute quantity or reservation version");
  }

  if (
    !isValidPositiveInteger(reservation.version) ||
    reservation.version !== expectedVersion
  ) {
    throw new Error("Reservation version mismatch");
  }

  if (
    !isValidPositiveInteger(sourceRequest.version) ||
    !isValidPositiveInteger(targetRequest.version)
  ) {
    throw new Error("Invalid shelter request version");
  }

  if (
    !Number.isSafeInteger(sourceRequest.allocatedQuantity) ||
    sourceRequest.allocatedQuantity < 0
  ) {
    throw new Error("Invalid source allocation quantity");
  }

  if (
    !Number.isSafeInteger(sourceRequest.deliveredQuantity) ||
    sourceRequest.deliveredQuantity < 0 ||
    !Number.isSafeInteger(sourceRequest.remainingQuantity) ||
    sourceRequest.remainingQuantity < 0
  ) {
    throw new Error("Invalid source request quantities");
  }

  if (
    !isValidPositiveInteger(targetRequest.remainingQuantity) ||
    targetRequest.remainingQuantity < rerouteQuantity
  ) {
    throw new Error(
      "Destination shelter has insufficient remaining quantity"
    );
  }

  if (
    reservation.status !== "PICKED_UP" &&
    reservation.status !== "IN_TRANSIT"
  ) {
    throw new Error(
      "Only picked-up or in-transit reservations can be rerouted"
    );
  }

  if (reservation.volunteerId !== volunteerId) {
    throw new Error("Volunteer does not own this reservation");
  }

  if (
    !reservation.bundleId ||
    !reservation.requestId ||
    !reservation.reservationId ||
    !sourceRequest.requestId ||
    !targetRequest.requestId
  ) {
    throw new Error("Invalid reservation or shelter request details");
  }

  if (
    reservation.requestId !== sourceRequest.requestId ||
    sourceRequest.requestId === targetRequest.requestId
  ) {
    throw new Error("Invalid source or destination shelter request");
  }

  if (
    targetRequest.verified !== true ||
    targetRequest.verificationStatus !== "VERIFIED" ||
    targetRequest.status !== "PENDING"
  ) {
    throw new Error(
      "Destination shelter request is not verified and active"
    );
  }

  if (
    sourceRequest.verified !== true ||
    sourceRequest.verificationStatus !== "VERIFIED" ||
    sourceRequest.status !== "PENDING"
  ) {
    throw new Error("Source shelter request is not verified and active");
  }

  const outstandingSourceAllocation =
    sourceRequest.allocatedQuantity - sourceRequest.deliveredQuantity;

  if (outstandingSourceAllocation < rerouteQuantity) {
    throw new Error(
      "Source shelter has insufficient outstanding allocation"
    );
  }

  if (
    !Number.isSafeInteger(targetRequest.allocatedQuantity) ||
    targetRequest.allocatedQuantity < 0 ||
    !Number.isSafeInteger(targetRequest.deliveredQuantity) ||
    targetRequest.deliveredQuantity < 0
  ) {
    throw new Error("Invalid destination request quantities");
  }

  const isFullReroute = rerouteQuantity === reservation.quantity;

  if (!isFullReroute && !newReservationId) {
    throw new Error(
      "A new reservation ID is required for partial rerouting"
    );
  }

  if (
    newReservationId &&
    newReservationId === reservation.reservationId
  ) {
    throw new Error(
      "New reservation ID must differ from original reservation ID"
    );
  }

  const remainingQuantity = reservation.quantity - rerouteQuantity;
  const nextVersion = expectedVersion + 1;

  const updatedReservation = {
    ...reservation,
    quantity: isFullReroute ? reservation.quantity : remainingQuantity,
    requestId: isFullReroute
      ? targetRequest.requestId
      : reservation.requestId,
    version: nextVersion,
    updatedAt: timestamp,
    lastReroutedAt: timestamp,
    lastUpdatedBy: volunteerId,
  };

  const reroutedReservation = isFullReroute
    ? updatedReservation
    : {
        PK: `RESERVATION#${newReservationId}`,
        SK: "METADATA",
        entityType: "RESERVATION",
        isTestData: reservation.isTestData === true,
        reservationId: newReservationId,
        bundleId: reservation.bundleId,
        requestId: targetRequest.requestId,
        quantity: rerouteQuantity,
        status: reservation.status,
        version: 1,
        volunteerId,
        parentReservationId: reservation.reservationId,
        reroutedFromRequestId: sourceRequest.requestId,
        createdAt: timestamp,
        updatedAt: timestamp,
        lastReroutedAt: timestamp,
        pickedUpAt: reservation.pickedUpAt,
        inTransitAt: reservation.inTransitAt,
      };

  const updatedSourceRequest = {
    ...sourceRequest,
    allocatedQuantity: sourceRequest.allocatedQuantity - rerouteQuantity,
    remainingQuantity: sourceRequest.remainingQuantity + rerouteQuantity,
    version: sourceRequest.version + 1,
    updatedAt: timestamp,
  };

  const updatedTargetRequest = {
    ...targetRequest,
    allocatedQuantity: targetRequest.allocatedQuantity + rerouteQuantity,
    remainingQuantity: targetRequest.remainingQuantity - rerouteQuantity,
    version: targetRequest.version + 1,
    updatedAt: timestamp,
  };

  // Include only the expression values used by the selected update expression.
  const reservationExpressionValues = {
    ":nextVersion": nextVersion,
    ":timestamp": timestamp,
    ":volunteerId": volunteerId,
    ":status": reservation.status,
    ":expectedVersion": expectedVersion,
    ":sourceRequestId": sourceRequest.requestId,
    ":originalQuantity": reservation.quantity,
  };

  if (isFullReroute) {
    reservationExpressionValues[":targetRequestId"] =
      targetRequest.requestId;
  } else {
    reservationExpressionValues[":remainingQuantity"] =
      remainingQuantity;
  }

  const transactionItems = [
    {
      Update: {
        TableName: tableName,
        Key: {
          PK: `RESERVATION#${reservation.reservationId}`,
          SK: "METADATA",
        },
        UpdateExpression: isFullReroute
          ? "SET #requestId = :targetRequestId, #version = :nextVersion, #updatedAt = :timestamp, #lastReroutedAt = :timestamp, #lastUpdatedBy = :volunteerId"
          : "SET #quantity = :remainingQuantity, #version = :nextVersion, #updatedAt = :timestamp, #lastReroutedAt = :timestamp, #lastUpdatedBy = :volunteerId",
        ConditionExpression:
          "#status = :status AND #version = :expectedVersion AND #volunteerId = :volunteerId AND #requestId = :sourceRequestId AND #quantity = :originalQuantity",
        ExpressionAttributeNames: {
          "#requestId": "requestId",
          "#quantity": "quantity",
          "#version": "version",
          "#updatedAt": "updatedAt",
          "#lastReroutedAt": "lastReroutedAt",
          "#lastUpdatedBy": "lastUpdatedBy",
          "#status": "status",
          "#volunteerId": "volunteerId",
        },
        ExpressionAttributeValues: reservationExpressionValues,
      },
    },
    {
      Update: {
        TableName: tableName,
        Key: {
          PK: `REQUEST#${sourceRequest.requestId}`,
          SK: "METADATA",
        },
        UpdateExpression:
          "SET #allocatedQuantity = :nextAllocated, #remainingQuantity = :nextRemaining, #version = :nextVersion, #updatedAt = :timestamp",
        ConditionExpression:
          "#version = :expectedVersion AND #allocatedQuantity = :currentAllocated AND #remainingQuantity = :currentRemaining AND #deliveredQuantity = :currentDelivered AND #verified = :verified AND #verificationStatus = :verificationStatus AND #status = :status",
        ExpressionAttributeNames: {
          "#allocatedQuantity": "allocatedQuantity",
          "#remainingQuantity": "remainingQuantity",
          "#deliveredQuantity": "deliveredQuantity",
          "#version": "version",
          "#updatedAt": "updatedAt",
          "#verified": "verified",
          "#verificationStatus": "verificationStatus",
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":nextAllocated": updatedSourceRequest.allocatedQuantity,
          ":nextRemaining": updatedSourceRequest.remainingQuantity,
          ":nextVersion": updatedSourceRequest.version,
          ":timestamp": timestamp,
          ":expectedVersion": sourceRequest.version,
          ":currentAllocated": sourceRequest.allocatedQuantity,
          ":currentRemaining": sourceRequest.remainingQuantity,
          ":currentDelivered": sourceRequest.deliveredQuantity,
          ":verified": true,
          ":verificationStatus": "VERIFIED",
          ":status": "PENDING",
        },
      },
    },
    {
      Update: {
        TableName: tableName,
        Key: {
          PK: `REQUEST#${targetRequest.requestId}`,
          SK: "METADATA",
        },
        UpdateExpression:
          "SET #allocatedQuantity = :nextAllocated, #remainingQuantity = :nextRemaining, #version = :nextVersion, #updatedAt = :timestamp",
        ConditionExpression:
          "#version = :expectedVersion AND #allocatedQuantity = :currentAllocated AND #remainingQuantity = :currentRemaining AND #deliveredQuantity = :currentDelivered AND #verified = :verified AND #verificationStatus = :verificationStatus AND #status = :status AND #remainingQuantity >= :rerouteQuantity",
        ExpressionAttributeNames: {
          "#allocatedQuantity": "allocatedQuantity",
          "#remainingQuantity": "remainingQuantity",
          "#deliveredQuantity": "deliveredQuantity",
          "#version": "version",
          "#updatedAt": "updatedAt",
          "#verified": "verified",
          "#verificationStatus": "verificationStatus",
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":nextAllocated": updatedTargetRequest.allocatedQuantity,
          ":nextRemaining": updatedTargetRequest.remainingQuantity,
          ":nextVersion": updatedTargetRequest.version,
          ":timestamp": timestamp,
          ":expectedVersion": targetRequest.version,
          ":currentAllocated": targetRequest.allocatedQuantity,
          ":currentRemaining": targetRequest.remainingQuantity,
          ":currentDelivered": targetRequest.deliveredQuantity,
          ":verified": true,
          ":verificationStatus": "VERIFIED",
          ":status": "PENDING",
          ":rerouteQuantity": rerouteQuantity,
        },
      },
    },
  ];

  if (!isFullReroute) {
    transactionItems.push({
      Put: {
        TableName: tableName,
        Item: reroutedReservation,
        ConditionExpression: "attribute_not_exists(PK)",
      },
    });
  }

  const auditRecord = {
    PK: `REROUTE_AUDIT#${reservation.reservationId}`,
    SK: `REROUTE#${rerouteId}`,
    entityType: "REROUTE_AUDIT",
    rerouteId,
    originalReservationId: reservation.reservationId,
    newReservationId: isFullReroute
      ? reservation.reservationId
      : newReservationId,
    sourceRequestId: sourceRequest.requestId,
    targetRequestId: targetRequest.requestId,
    originalQuantity: reservation.quantity,
    rerouteQuantity,
    remainingQuantity,
    isFullReroute,
    previousStatus: reservation.status,
    volunteerId,
    previousReservationVersion: expectedVersion,
    newReservationVersion: nextVersion,
    sourceRequestVersion: sourceRequest.version + 1,
    targetRequestVersion: targetRequest.version + 1,
    timestamp,
  };

  transactionItems.push({
    Put: {
      TableName: tableName,
      Item: auditRecord,
      ConditionExpression: "attribute_not_exists(PK)",
    },
  });

  const transitionResult = {
    originalReservation: updatedReservation,
    reroutedReservation,
    sourceRequest: updatedSourceRequest,
    targetRequest: updatedTargetRequest,
    rerouteQuantity,
    isFullReroute,
    rerouteId,
  };

  transactionItems.push({
    Put: {
      TableName: tableName,
      Item: {
        PK: `REROUTE_IDEMPOTENCY#${idempotencyKey}`,
        SK: "METADATA",
        entityType: "REROUTE_IDEMPOTENCY",
        idempotencyKey,
        rerouteId,
        reservationId: reservation.reservationId,
        volunteerId,
        transitionResult,
        createdAt: timestamp,
      },
      ConditionExpression: "attribute_not_exists(PK)",
    },
  });

  return {
    TransactItems: transactionItems,
  };
}

module.exports = {
  buildRerouteTransaction,
};
