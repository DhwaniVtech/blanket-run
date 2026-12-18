
const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("../src/repositories/dynamoDBClient");
const { createDonation } = require("../src/repositories/donationRepository");

async function testDonation() {
  console.log("Submitting test donation to AWS DynamoDB...\n");

  const result = await createDonation({
    organizationName: "Green Valley Test Society",
    organizationType: "RESIDENTIAL_SOCIETY",
    administratorName: "Test Administrator",
    designation: "Secretary",
    contactNumber: "+919876543210",
    email: "test@example.com",
    address: "Jaipur, Rajasthan, India",
    estimatedQuantity: 25,
    blanketCondition: "GENTLY_USED",
    preferredPickupDate: null,
    additionalInformation: "Automated integration test donation.",
    isTestData: true,
  });

  console.log("Donation submission result:");
  console.log(result);

  const verification = await documentClient.send(
    new GetCommand({
      TableName: process.env.TABLE_NAME || "BlanketRun",
      Key: {
        PK: `DONATION#${result.donationId}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  const savedDonation = verification.Item;

  if (!savedDonation) {
    throw new Error("Donation was not found in DynamoDB.");
  }

  const checks = {
    "Donation ID matches": savedDonation.donationId === result.donationId,
    "Organization name matches":
      savedDonation.organizationName === "Green Valley Test Society",
    "Administrator details stored":
      savedDonation.administratorName === "Test Administrator",
    "Contact information stored":
      savedDonation.contactNumber === "+919876543210",
    "Estimated quantity is correct":
      savedDonation.estimatedQuantity === 25,
    "Verified quantity starts at zero":
      savedDonation.verifiedQuantity === 0,
    "Initial status is SUBMITTED":
      savedDonation.status === "SUBMITTED",
    "Test record is labelled":
      savedDonation.isTestData === true,
  };

  console.log("\nDynamoDB verification:");

  for (const [check, passed] of Object.entries(checks)) {
    console.log(`${passed ? "PASS" : "FAIL"}: ${check}`);
  }

  const allPassed = Object.values(checks).every(Boolean);

  console.log("\nPublic confirmation privacy check:");

  const privateFields = [
    "administratorName",
    "designation",
    "contactNumber",
    "email",
    "address",
  ];

  const privacyPassed = privateFields.every(
    (field) => !(field in result)
  );

  console.log(
    `${privacyPassed ? "PASS" : "FAIL"}: Private details excluded from confirmation`
  );

  if (!allPassed || !privacyPassed) {
    throw new Error("Donation integration test failed.");
  }

  console.log("\nSUCCESS: Donation stored and independently verified in AWS.");
}

testDonation().catch((error) => {
  console.error("\nDonation integration test failed:", error);
  process.exitCode = 1;
});
