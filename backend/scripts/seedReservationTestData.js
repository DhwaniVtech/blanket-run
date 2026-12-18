
const {
  TransactWriteCommand,
} = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("../src/repositories/dynamoDBClient");

const TABLE_NAME = "BlanketRun";

const timestamp = new Date().toISOString();

const bundle = {
  PK: "BUNDLE#TEST-BLK-001",
  SK: "METADATA",
  entityType: "BUNDLE",
  bundleId: "TEST-BLK-001",
  totalQuantity: 20,
  availableQuantity: 20,
  reservedQuantity: 0,
  deliveredQuantity: 0,
  version: 1,
  status: "AVAILABLE",
  isTestData: true,
  createdAt: timestamp,
  updatedAt: timestamp,
};

const request = {
  PK: "REQUEST#TEST-REQ-001",
  SK: "METADATA",
  entityType: "REQUEST",
  requestId: "TEST-REQ-001",
  shelterId: "TEST-SHELTER-001",
  requestedQuantity: 10,
  allocatedQuantity: 0,
  remainingQuantity: 10,
  deliveredQuantity: 0,
  urgency: "HIGH",
  daysOfCover: 2,
  verified: true,
  status: "PENDING",
  version: 1,
  isTestData: true,
  createdAt: timestamp,
  updatedAt: timestamp,
};

async function seedTestData() {
  try {
    await documentClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: TABLE_NAME,
              Item: bundle,
              ConditionExpression:
                "attribute_not_exists(PK) AND attribute_not_exists(SK)",
            },
          },
          {
            Put: {
              TableName: TABLE_NAME,
              Item: request,
              ConditionExpression:
                "attribute_not_exists(PK) AND attribute_not_exists(SK)",
            },
          },
        ],
      })
    );

    console.log("Test data inserted successfully!");
    console.log("Bundle:", bundle.bundleId);
    console.log("Available quantity:", bundle.availableQuantity);
    console.log("Request:", request.requestId);
    console.log("Requested quantity:", request.requestedQuantity);
  } catch (error) {
    console.error("Could not insert test data:", error.name);
    console.error(error.message);
    process.exitCode = 1;
  }
}

seedTestData();
