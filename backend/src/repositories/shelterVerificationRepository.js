
const {
  GetCommand,
  UpdateCommand,
} = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");
const {
  calculateShelterPriority,
} = require("../services/priorityService");

async function verifyShelterRequest({
  requestId,
  verifiedAvailableStock,
  averageDailyConsumption,
  expectedVersion,
  verifiedBy,
  tableName = process.env.TABLE_NAME || "BlanketRun",
  client = documentClient,
}) {
  if (
    typeof requestId !== "string" ||
    !/^REQ-\d{4}-[A-F0-9]{8}$/i.test(requestId)
  ) {
    throw new Error("Invalid request ID.");
  }

  if (
    !Number.isSafeInteger(verifiedAvailableStock) ||
    verifiedAvailableStock < 0
  ) {
    throw new Error(
      "Verified available stock must be a non-negative whole number."
    );
  }

  if (
    typeof averageDailyConsumption !== "number" ||
    !Number.isFinite(averageDailyConsumption) ||
    averageDailyConsumption <= 0
  ) {
    throw new Error(
      "Average daily consumption must be a positive number."
    );
  }

  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new Error("Expected version must be a positive whole number.");
  }

  if (
    typeof verifiedBy !== "string" ||
    !verifiedBy.trim()
  ) {
    throw new Error("Verifier identity is required.");
  }

  const key = {
    PK: `REQUEST#${requestId}`,
    SK: "METADATA",
  };

  const existingResult = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: key,
      ConsistentRead: true,
    })
  );

  const existingRequest = existingResult.Item;

  if (!existingRequest) {
    throw new Error("Shelter request not found.");
  }

  if (existingRequest.version !== expectedVersion) {
    throw new Error("Shelter request version conflict.");
  }

  if (
    existingRequest.status !== "PENDING_VERIFICATION" ||
    existingRequest.verificationStatus !== "PENDING" ||
    existingRequest.verified !== false
  ) {
    throw new Error("Shelter request is not eligible for verification.");
  }

  // Recalculate priority using independently verified figures.
  const { daysOfCover, urgency } = calculateShelterPriority(
    verifiedAvailableStock,
    averageDailyConsumption
  );

  const now = new Date().toISOString();

  const result = await client.send(
    new UpdateCommand({
      TableName: tableName,
      Key: key,

      UpdateExpression:
        "SET verified = :verified, " +
        "verificationStatus = :verificationStatus, " +
        "#status = :status, " +
        "verifiedAvailableStock = :stock, " +
        "averageDailyConsumption = :consumption, " +
        "daysOfCover = :daysOfCover, " +
        "urgency = :urgency, " +
        "verifiedBy = :verifiedBy, " +
        "verifiedAt = :verifiedAt, " +
        "updatedAt = :updatedAt, " +
        "version = version + :one",

      ConditionExpression:
        "#status = :pendingVerification " +
        "AND verificationStatus = :pending " +
        "AND verified = :notVerified " +
        "AND version = :expectedVersion",

      ExpressionAttributeNames: {
        "#status": "status",
      },

      ExpressionAttributeValues: {
        ":verified": true,
        ":verificationStatus": "VERIFIED",
        ":status": "PENDING",
        ":stock": verifiedAvailableStock,
        ":consumption": averageDailyConsumption,
        ":daysOfCover": daysOfCover,
        ":urgency": urgency,
        ":verifiedBy": verifiedBy.trim(),
        ":verifiedAt": now,
        ":updatedAt": now,
        ":one": 1,
        ":pendingVerification": "PENDING_VERIFICATION",
        ":pending": "PENDING",
        ":notVerified": false,
        ":expectedVersion": expectedVersion,
      },

      ReturnValues: "ALL_NEW",
    })
  );

  const updatedRequest = result.Attributes;

  return {
    requestId: updatedRequest.requestId,
    shelterName: updatedRequest.shelterName,
    requestedQuantity: updatedRequest.requestedQuantity,
    verifiedAvailableStock: updatedRequest.verifiedAvailableStock,
    averageDailyConsumption: updatedRequest.averageDailyConsumption,
    daysOfCover: updatedRequest.daysOfCover,
    urgency: updatedRequest.urgency,
    verified: updatedRequest.verified,
    verificationStatus: updatedRequest.verificationStatus,
    status: updatedRequest.status,
    version: updatedRequest.version,
    verifiedAt: updatedRequest.verifiedAt,
  };
}

module.exports = {
  verifyShelterRequest,
};
