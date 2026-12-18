
const {
  getDonationById,
} = require("../src/repositories/donationRepository");

async function testDonationTracking() {
  const donationId = process.argv[2];

  if (!donationId) {
    throw new Error(
      "Please provide a donation ID. Example: node scripts/testDonationTracking.js DON-2026-XXXXXXXX"
    );
  }

  console.log("Retrieving donation from AWS DynamoDB...\n");

  const donation = await getDonationById({ donationId });

  if (!donation) {
    throw new Error("Donation was not found in DynamoDB.");
  }

  console.log("Retrieved donation:");
  console.log(donation);

  const checks = {
    "Donation ID matches": donation.donationId === donationId,
    "Organization name is present":
      typeof donation.organizationName === "string",
    "Estimated quantity is present":
      Number.isSafeInteger(donation.estimatedQuantity),
    "Verified quantity is present":
      Number.isSafeInteger(donation.verifiedQuantity),
    "Donation status is present":
      typeof donation.status === "string",
  };

  console.log("\nTracking verification:");

  for (const [name, passed] of Object.entries(checks)) {
    console.log(`${passed ? "PASS" : "FAIL"}: ${name}`);
  }

  const privateFields = [
    "administratorName",
    "designation",
    "contactNumber",
    "email",
    "address",
  ];

  const privacyPassed = privateFields.every(
    (field) => !(field in donation)
  );

  console.log("\nPrivacy verification:");
  console.log(
    `${privacyPassed ? "PASS" : "FAIL"}: Private details excluded`
  );

  if (
    !Object.values(checks).every(Boolean) ||
    !privacyPassed
  ) {
    throw new Error("Donation tracking integration test failed.");
  }

  console.log(
    "\nSUCCESS: Donation tracking verified against AWS DynamoDB."
  );
}

testDonationTracking().catch((error) => {
  console.error("\nTracking integration test failed:", error.message);
  process.exitCode = 1;
});
