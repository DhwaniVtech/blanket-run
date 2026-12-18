const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("../src/repositories/dynamoDBClient");
const {
  getAvailableInventory,
} = require("../src/repositories/inventoryRepository");

const TABLE_NAME = "BlanketRun";
const TEST_BUNDLE_ID = "BLK-2026-47B03724";

async function testInventory() {
  console.log("Starting AWS inventory integration test...\n");

  // 1. Retrieve inventory using the repository.
  const inventory = await getAvailableInventory({
    tableName: TABLE_NAME,
  });

  console.log("Inventory summary:");
  console.log({
    bundleCount: inventory.bundleCount,
    totalAvailable: inventory.totalAvailable,
    totalReserved: inventory.totalReserved,
    totalDelivered: inventory.totalDelivered,
  });

  // 2. Independently retrieve our known test bundle.
  const result = await documentClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `BUNDLE#${TEST_BUNDLE_ID}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  const testBundle = result.Item;

  if (!testBundle) {
    throw new Error("Previously created test bundle was not found.");
  }

  if (testBundle.isTestData !== true) {
    throw new Error("Test bundle is not correctly labelled.");
  }

  console.log("\nPASS: Test bundle exists in DynamoDB");
  console.log("PASS: Test bundle is labelled isTestData=true");

  // 3. Verify the test bundle is excluded from inventory.
  const exposedTestBundle = inventory.bundles.some(
    (bundle) => bundle.bundleId === TEST_BUNDLE_ID
  );

  if (exposedTestBundle) {
    throw new Error("Test bundle incorrectly appeared in public inventory.");
  }

  console.log("PASS: Test bundle excluded from inventory response");

  // 4. Verify returned inventory records are not test records.
  const allRecordsAreReal = inventory.bundles.every(
    (bundle) => bundle.isTestData !== true
  );

  if (!allRecordsAreReal) {
    throw new Error("Test data leaked into inventory response.");
  }

  console.log("PASS: No test records exposed");

  // 5. Verify quantity totals.
  const calculatedAvailable = inventory.bundles.reduce(
    (sum, bundle) => sum + bundle.availableQuantity,
    0
  );

  if (calculatedAvailable !== inventory.totalAvailable) {
    throw new Error("Available inventory total is incorrect.");
  }

  console.log("PASS: Available inventory total independently verified");

  console.log("\n==================================");
  console.log("AWS INVENTORY TEST SUCCESSFUL");
  console.log("==================================");
}

testInventory().catch((error) => {
  console.error("\nAWS inventory integration test failed:");
  console.error(error.name, error.message);
  process.exitCode = 1;
});