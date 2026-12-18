
const { randomUUID } = require("node:crypto");
const { PutCommand, GetCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");
const {
  calculateShelterPriority,
} = require("../services/priorityService");

async function createShelterRequest({
  shelterId,
  shelterName,
  requestedQuantity,
  availableStock,
  averageDailyConsumption,
  additionalInformation = "",
  isTestData = false,
  tableName = process.env.TABLE_NAME || "BlanketRun",
  client = documentClient,
}) {
  const requiredStrings = {
    shelterId,
    shelterName,
  };

  for (const [field, value] of Object.entries(requiredStrings)) {
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`${field} is required and must be a non-empty string.`);
    }
  }

  if (!Number.isSafeInteger(requestedQuantity) || requestedQuantity <= 0) {
    throw new Error("Requested quantity must be a positive whole number.");
  }

  if (
    !Number.isSafeInteger(availableStock) ||
    availableStock < 0
  ) {
    throw new Error("Available stock must be a non-negative whole number.");
  }

  if (
    typeof averageDailyConsumption !== "number" ||
    !Number.isFinite(averageDailyConsumption) ||
    averageDailyConsumption <= 0
  ) {
    throw new Error("Average daily consumption must be a positive number.");
  }

  if (typeof additionalInformation !== "string") {
    throw new Error("Additional information must be a string.");
  }

  if (typeof isTestData !== "boolean") {
    throw new Error("isTestData must be a boolean.");
  }

  // Calculate initial priority from shelter-reported figures.
  // This is provisional until an authorized person verifies the request.
  const { daysOfCover, urgency } = calculateShelterPriority(
    availableStock,
    averageDailyConsumption
  );

  const now = new Date().toISOString();
  const requestId = `REQ-${now.slice(0, 4)}-${randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase()}`;

  const request = {
    PK: `REQUEST#${requestId}`,
    SK: "METADATA",
    entityType: "REQUEST",

    requestId,
    shelterId: shelterId.trim(),
    shelterName: shelterName.trim(),

    requestedQuantity,
    allocatedQuantity: 0,
    remainingQuantity: requestedQuantity,
    deliveredQuantity: 0,

    // Reported values, not yet independently verified.
    reportedAvailableStock: availableStock,
    averageDailyConsumption,
    daysOfCover,
    urgency,
    unmetRequirementPercentage: 100,

    verified: false,
    verificationStatus: "PENDING",
    status: "PENDING_VERIFICATION",

    version: 1,
    isTestData,

    additionalInformation: additionalInformation.trim(),

    submittedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  await client.send(
    new PutCommand({
      TableName: tableName,
      Item: request,
      ConditionExpression:
        "attribute_not_exists(PK) AND attribute_not_exists(SK)",
    })
  );

  // Return a safe submission confirmation, not the full database record.
  return {
    requestId,
    shelterName: request.shelterName,
    requestedQuantity,
    urgency,
    daysOfCover,
    status: request.status,
    verificationStatus: request.verificationStatus,
    submittedAt: now,
  };
}

async function getShelterRequest({
  requestId,
  tableName = process.env.TABLE_NAME || "BlanketRun",
  client = documentClient,
}) {
  if (
    typeof requestId !== "string" ||
    !/^REQ-\d{4}-[A-F0-9]{8}$/i.test(requestId)
  ) {
    throw new Error("Invalid request ID.");
  }

  const result = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: `REQUEST#${requestId}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  if (!result.Item) return null;

  return result.Item;
}

module.exports = {
  createShelterRequest,
  getShelterRequest,
};
