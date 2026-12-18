
const {
  getShelterRequest,
} = require("../src/repositories/shelterRequestRepository");

const {
  verifyShelterRequest,
} = require("../src/repositories/shelterVerificationRepository");

const REQUEST_ID = "REQ-2026-F79F2226";

async function testShelterVerification() {
  console.log("Starting AWS shelter verification test...\n");

  // Read the existing request before attempting verification.
  const before = await getShelterRequest({
    requestId: REQUEST_ID,
  });

  if (!before) {
    throw new Error("Test shelter request was not found.");
  }

  if (before.isTestData !== true) {
    throw new Error("Refusing to modify a non-test request.");
  }

  if (
    before.status !== "PENDING_VERIFICATION" ||
    before.verified !== false
  ) {
    throw new Error(
      "Request is not pending verification. It may already have been verified."
    );
  }

  console.log("Request before verification:");
  console.log({
    requestId: before.requestId,
    status: before.status,
    verified: before.verified,
    version: before.version,
  });

  const result = await verifyShelterRequest({
    requestId: REQUEST_ID,
    verifiedAvailableStock: 5,
    averageDailyConsumption: 10,
    expectedVersion: before.version,
    verifiedBy: "AWS-INTEGRATION-TEST-ADMIN",
  });

  console.log("\nVerification result:");
  console.log(result);

  // Read the updated record directly from DynamoDB.
  const storedRequest = await getShelterRequest({
    requestId: REQUEST_ID,
  });

  if (!storedRequest) {
    throw new Error("Verified request could not be retrieved.");
  }

  const checks = [
    ["Request ID matches", storedRequest.requestId === REQUEST_ID],
    ["Request is verified", storedRequest.verified === true],
    [
      "Verification status is VERIFIED",
      storedRequest.verificationStatus === "VERIFIED",
    ],
    ["Request status is PENDING", storedRequest.status === "PENDING"],
    [
      "Verified stock is correct",
      storedRequest.verifiedAvailableStock === 5,
    ],
    [
      "Daily consumption is correct",
      storedRequest.averageDailyConsumption === 10,
    ],
    ["Days of cover recalculated", storedRequest.daysOfCover === 0.5],
    ["Urgency recalculated", storedRequest.urgency === "CRITICAL"],
    [
      "Verifier identity recorded",
      storedRequest.verifiedBy === "AWS-INTEGRATION-TEST-ADMIN",
    ],
    ["Version incremented", storedRequest.version === 2],
    ["Test data flag preserved", storedRequest.isTestData === true],
  ];

  console.log("\nDynamoDB verification:");

  for (const [description, passed] of checks) {
    if (!passed) {
      throw new Error(`FAIL: ${description}`);
    }

    console.log(`PASS: ${description}`);
  }

  console.log("\n========================================");
  console.log("AWS SHELTER VERIFICATION TEST SUCCESSFUL");
  console.log("========================================");
  console.log(`Request ID: ${REQUEST_ID}`);
  console.log("Request is now eligible for allocation.");
}

testShelterVerification().catch((error) => {
  console.error("\nAWS shelter verification test failed:");
  console.error(error.name, error.message);
  process.exitCode = 1;
});
