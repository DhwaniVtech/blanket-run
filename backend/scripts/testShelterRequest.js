
const {
  createShelterRequest,
  getShelterRequest,
} = require("../src/repositories/shelterRequestRepository");

async function testShelterRequest() {
  console.log("Starting AWS shelter request integration test...\n");

  const submission = await createShelterRequest({
    shelterId: "TEST-SHELTER-002",
    shelterName: "Blanket Run Integration Test Shelter",
    requestedQuantity: 30,
    availableStock: 5,
    averageDailyConsumption: 10,
    additionalInformation: "Automated AWS integration test.",
    isTestData: true,
  });

  console.log("Request submission:");
  console.log(submission);

  if (!submission.requestId) {
    throw new Error("Request ID was not generated.");
  }

  console.log("\nReading request directly from DynamoDB...");

  const storedRequest = await getShelterRequest({
    requestId: submission.requestId,
  });

  if (!storedRequest) {
    throw new Error("Shelter request was not found in DynamoDB.");
  }

  const checks = [
    ["Request ID matches", storedRequest.requestId === submission.requestId],
    ["Shelter ID matches", storedRequest.shelterId === "TEST-SHELTER-002"],
    [
      "Shelter name matches",
      storedRequest.shelterName === "Blanket Run Integration Test Shelter",
    ],
    ["Requested quantity is correct", storedRequest.requestedQuantity === 30],
    ["Allocated quantity starts at zero", storedRequest.allocatedQuantity === 0],
    ["Remaining quantity is correct", storedRequest.remainingQuantity === 30],
    ["Delivered quantity starts at zero", storedRequest.deliveredQuantity === 0],
    ["Reported stock is correct", storedRequest.reportedAvailableStock === 5],
    [
      "Daily consumption is correct",
      storedRequest.averageDailyConsumption === 10,
    ],
    ["Days of cover calculated correctly", storedRequest.daysOfCover === 0.5],
    ["Urgency calculated correctly", storedRequest.urgency === "CRITICAL"],
    ["Request starts unverified", storedRequest.verified === false],
    [
      "Verification status is pending",
      storedRequest.verificationStatus === "PENDING",
    ],
    [
      "Initial request status is correct",
      storedRequest.status === "PENDING_VERIFICATION",
    ],
    ["Version starts at one", storedRequest.version === 1],
    ["Test data is correctly labelled", storedRequest.isTestData === true],
  ];

  console.log("\nDynamoDB verification:");

  for (const [description, passed] of checks) {
    if (!passed) {
      throw new Error(`FAIL: ${description}`);
    }

    console.log(`PASS: ${description}`);
  }

  console.log("\n======================================");
  console.log("AWS SHELTER REQUEST TEST SUCCESSFUL");
  console.log("======================================");
  console.log(`Request ID: ${submission.requestId}`);
  console.log("Test record retained in DynamoDB.");
}

testShelterRequest().catch((error) => {
  console.error("\nAWS shelter request test failed:");
  console.error(error.name, error.message);
  process.exitCode = 1;
});
