const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("../src/repositories/dynamoDBClient");
const { createDonation } = require("../src/repositories/donationRepository");
const { updateDonationStatus } = require("../src/repositories/donationStatusRepository");
const { collectDonation } = require("../src/repositories/donationCollectionRepository");

const TABLE_NAME = "BlanketRun";
const VERIFIED_QUANTITY = 12;

async function testDonationCollection() {
  console.log("Starting AWS donation collection integration test...\n");

  // 1. Create a test donation.
  const donation = await createDonation({
    organizationName: "Blanket Run Integration Test Society",
    organizationType: "RESIDENTIAL_SOCIETY",
    administratorName: "Test Administrator",
    designation: "Society Secretary",
    contactNumber: "9999999999",
    email: "test@example.com",
    address: "Test Address, Jaipur",
    estimatedQuantity: 15,
    blanketCondition: "NEW",
    additionalInformation: "Automated AWS integration test",
    isTestData: true,
    tableName: TABLE_NAME,
  });

  const donationId = donation.donationId;

  console.log("PASS: Test donation created:", donationId);

  // 2. Move donation to CONTACTED.
  const contacted = await updateDonationStatus({
    donationId,
    newStatus: "CONTACTED",
    expectedVersion: 1,
    tableName: TABLE_NAME,
  });

  if (contacted.status !== "CONTACTED" || contacted.version !== 2) {
    throw new Error("Failed to move donation to CONTACTED.");
  }

  console.log("PASS: Donation moved to CONTACTED");

  // 3. Schedule pickup.
  const scheduled = await updateDonationStatus({
    donationId,
    newStatus: "PICKUP_SCHEDULED",
    expectedVersion: 2,
    tableName: TABLE_NAME,
  });

  if (scheduled.status !== "PICKUP_SCHEDULED" || scheduled.version !== 3) {
    throw new Error("Failed to schedule donation pickup.");
  }

  console.log("PASS: Donation moved to PICKUP_SCHEDULED");

  // 4. Collect and verify the physical quantity.
  const collection = await collectDonation({
    donationId,
    verifiedQuantity: VERIFIED_QUANTITY,
    tableName: TABLE_NAME,
  });

  if (
    collection.status !== "COLLECTED" ||
    collection.verifiedQuantity !== VERIFIED_QUANTITY
  ) {
    throw new Error("Donation collection verification failed.");
  }

  console.log("PASS: Donation physically collected and verified");
  console.log("Bundle ID:", collection.bundleId);

  // 5. Read the donation directly from DynamoDB.
  const donationResult = await documentClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `DONATION#${donationId}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  const storedDonation = donationResult.Item;

  if (!storedDonation) {
    throw new Error("Donation record missing from DynamoDB.");
  }

  if (
    storedDonation.status !== "COLLECTED" ||
    storedDonation.verifiedQuantity !== VERIFIED_QUANTITY ||
    storedDonation.inventoryBundleId !== collection.bundleId ||
    storedDonation.isTestData !== true
  ) {
    throw new Error("Stored donation verification failed.");
  }

  console.log("PASS: Donation record independently verified in AWS");

  // 6. Read the inventory bundle directly from DynamoDB.
  const bundleResult = await documentClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `BUNDLE#${collection.bundleId}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  const bundle = bundleResult.Item;

  if (!bundle) {
    throw new Error("Inventory bundle was not created.");
  }

  if (
    bundle.totalQuantity !== VERIFIED_QUANTITY ||
    bundle.availableQuantity !== VERIFIED_QUANTITY ||
    bundle.reservedQuantity !== 0 ||
    bundle.deliveredQuantity !== 0 ||
    bundle.donationId !== donationId ||
    bundle.isTestData !== true
  ) {
    throw new Error("Inventory bundle verification failed.");
  }

  console.log("PASS: Inventory bundle independently verified in AWS");

  // 7. Retry collection to verify idempotency.
  const duplicateCollection = await collectDonation({
    donationId,
    verifiedQuantity: VERIFIED_QUANTITY,
    tableName: TABLE_NAME,
  });

  if (
    duplicateCollection.duplicate !== true ||
    duplicateCollection.bundleId !== collection.bundleId
  ) {
    throw new Error("Collection idempotency verification failed.");
  }

  console.log("PASS: Duplicate collection did not create another bundle");

  // 8. Final report.
  console.log("\n========================================");
  console.log("AWS DONATION COLLECTION TEST SUCCESSFUL");
  console.log("========================================");
  console.log("Donation ID:", donationId);
  console.log("Inventory Bundle ID:", collection.bundleId);
  console.log("Estimated Quantity:", donation.estimatedQuantity);
  console.log("Verified Quantity:", VERIFIED_QUANTITY);
  console.log("Final Donation Status:", storedDonation.status);
  console.log("Available Inventory:", bundle.availableQuantity);
  console.log("Test Record:", bundle.isTestData);
}

testDonationCollection().catch((error) => {
  console.error("\nAWS integration test failed:");
  console.error(error.name, error.message);
  process.exitCode = 1;
});