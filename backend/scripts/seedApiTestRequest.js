
const { PutCommand } = require("@aws-sdk/lib-dynamodb");
const { documentClient } = require("../src/repositories/dynamoDBClient");

const request = {
  PK: "REQUEST#TEST-REQ-API-001",
  SK: "METADATA",
  entityType: "REQUEST",
  requestId: "TEST-REQ-API-001",
  shelterId: "TEST-SHELTER-001",
  requestedQuantity: 5,
  allocatedQuantity: 0,
  remainingQuantity: 5,
  deliveredQuantity: 0,
  urgency: "HIGH",
  daysOfCover: 2,
  verified: true,
  status: "PENDING",
  version: 1,
  isTestData: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

async function seed() {
  try {
    await documentClient.send(
      new PutCommand({
        TableName: "BlanketRun",
        Item: request,
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      })
    );

    console.log("API test request created:", request.requestId);
    console.log("Requested quantity:", request.requestedQuantity);
  } catch (error) {
    console.error("Seeding failed:", error.name, error.message);
    process.exitCode = 1;
  }
}

seed();
