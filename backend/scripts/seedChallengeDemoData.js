
const { TransactWriteCommand } = require("@aws-sdk/lib-dynamodb");
const { documentClient } = require("../src/repositories/dynamoDBClient");

const TABLE_NAME = "BlanketRun";
const timestamp = new Date().toISOString();

const records = [
  {
    PK: "BUNDLE#TEST-CLAIM-BUNDLE",
    SK: "METADATA",
    entityType: "BUNDLE",
    bundleId: "TEST-CLAIM-BUNDLE",
    totalQuantity: 20,
    availableQuantity: 15,
    reservedQuantity: 5,
    deliveredQuantity: 0,
    version: 2,
    status: "AVAILABLE",
    isTestData: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  {
    PK: "BUNDLE#TEST-REROUTE-BUNDLE",
    SK: "METADATA",
    entityType: "BUNDLE",
    bundleId: "TEST-REROUTE-BUNDLE",
    totalQuantity: 20,
    availableQuantity: 10,
    reservedQuantity: 10,
    deliveredQuantity: 0,
    version: 2,
    status: "AVAILABLE",
    isTestData: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  {
    PK: "REQUEST#TEST-CLAIM-REQUEST",
    SK: "METADATA",
    entityType: "REQUEST",
    requestId: "TEST-CLAIM-REQUEST",
    shelterId: "TEST-SHELTER-CLAIM",
    requestedQuantity: 10,
    allocatedQuantity: 5,
    remainingQuantity: 5,
    deliveredQuantity: 0,
    verified: true,
    verificationStatus: "VERIFIED",
    status: "PENDING",
    version: 2,
    isTestData: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  {
    PK: "REQUEST#TEST-REROUTE-SOURCE",
    SK: "METADATA",
    entityType: "REQUEST",
    requestId: "TEST-REROUTE-SOURCE",
    shelterId: "TEST-SHELTER-SOURCE",
    requestedQuantity: 10,
    allocatedQuantity: 10,
    remainingQuantity: 0,
    deliveredQuantity: 0,
    verified: true,
    verificationStatus: "VERIFIED",
    status: "PENDING",
    version: 1,
    isTestData: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  {
    PK: "REQUEST#TEST-REROUTE-TARGET",
    SK: "METADATA",
    entityType: "REQUEST",
    requestId: "TEST-REROUTE-TARGET",
    shelterId: "TEST-SHELTER-TARGET",
    requestedQuantity: 10,
    allocatedQuantity: 0,
    remainingQuantity: 10,
    deliveredQuantity: 0,
    verified: true,
    verificationStatus: "VERIFIED",
    status: "PENDING",
    version: 1,
    isTestData: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  {
    PK: "RESERVATION#TEST-CLAIM-RES",
    SK: "METADATA",
    entityType: "RESERVATION",
    reservationId: "TEST-CLAIM-RES",
    bundleId: "TEST-CLAIM-BUNDLE",
    requestId: "TEST-CLAIM-REQUEST",
    quantity: 5,
    status: "RESERVED",
    version: 1,
    isTestData: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  {
    PK: "RESERVATION#TEST-REROUTE-RES",
    SK: "METADATA",
    entityType: "RESERVATION",
    reservationId: "TEST-REROUTE-RES",
    bundleId: "TEST-REROUTE-BUNDLE",
    requestId: "TEST-REROUTE-SOURCE",
    quantity: 10,
    status: "IN_TRANSIT",
    version: 1,
    volunteerId: "TEST-VOLUNTEER-A",
    pickedUpAt: timestamp,
    inTransitAt: timestamp,
    isTestData: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
];

async function seed() {
  try {
    await documentClient.send(
      new TransactWriteCommand({
        TransactItems: records.map((Item) => ({
          Put: {
            TableName: TABLE_NAME,
            Item,
            ConditionExpression:
              "attribute_not_exists(PK) AND attribute_not_exists(SK)",
          },
        })),
      })
    );

    console.log("Challenge demo data seeded successfully.");
    console.log("Records created:", records.length);
    console.log("Claim reservation: TEST-CLAIM-RES");
    console.log("Reroute reservation: TEST-REROUTE-RES");
    console.log("Source request: TEST-REROUTE-SOURCE");
    console.log("Target request: TEST-REROUTE-TARGET");
  } catch (error) {
    console.error("Challenge seed failed:", error.name);
    console.error(error.message);
    process.exitCode = 1;
  }
}

seed();
