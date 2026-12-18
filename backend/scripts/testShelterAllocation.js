
const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("../src/repositories/dynamoDBClient");
const { createReservation } = require("../src/repositories/reservationRepository");

const TABLE_NAME = "BlanketRun";

const REQUEST_ID = "REQ-2026-F79F2226";
const BUNDLE_ID = "BLK-2026-47B03724";

const RESERVATION_ID = "RES-2026-AWS-ALLOC-001";
const IDEMPOTENCY_KEY = "AWS-ALLOC-REQ-F79F2226-BLK-47B03724";

const ALLOCATION_QUANTITY = 5;

function check(condition, message) {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }

  console.log(`PASS: ${message}`);
}

async function getRecord(PK) {
  const result = await documentClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  return result.Item || null;
}

async function runTest() {
  console.log("Starting AWS shelter allocation test...\n");

  const request = await getRecord(`REQUEST#${REQUEST_ID}`);
  const bundle = await getRecord(`BUNDLE#${BUNDLE_ID}`);

  check(Boolean(request), "Shelter request exists");
  check(Boolean(bundle), "Inventory bundle exists");

  check(request.isTestData === true, "Request is test data");
  check(bundle.isTestData === true, "Bundle is test data");

  check(request.verified === true, "Shelter request is verified");
  check(request.status === "PENDING", "Request is pending");
  check(request.remainingQuantity >= ALLOCATION_QUANTITY, "Request has sufficient outstanding need");

  check(bundle.availableQuantity >= ALLOCATION_QUANTITY, "Bundle has sufficient available inventory");
  check(bundle.status === "AVAILABLE", "Bundle is available");

  console.log("\nCreating reservation...\n");

  const result = await createReservation({
    tableName: TABLE_NAME,
    bundleId: BUNDLE_ID,
    requestId: REQUEST_ID,
    reservationId: RESERVATION_ID,
    idempotencyKey: IDEMPOTENCY_KEY,
    quantity: ALLOCATION_QUANTITY,
    bundleVersion: bundle.version,
    requestVersion: request.version,
  });

  console.log("Reservation result:");
  console.log(result);

  const updatedBundle = await getRecord(`BUNDLE#${BUNDLE_ID}`);
  const updatedRequest = await getRecord(`REQUEST#${REQUEST_ID}`);

  const savedReservation = await getRecord(
    `RESERVATION#${RESERVATION_ID}`
  );

  console.log("\nDynamoDB allocation verification:");

  check(
    savedReservation?.reservationId === RESERVATION_ID,
    "Reservation record exists"
  );

  check(
    savedReservation?.quantity === ALLOCATION_QUANTITY,
    "Reserved quantity is correct"
  );

  check(
    savedReservation?.status === "RESERVED",
    "Reservation status is RESERVED"
  );

  check(
    updatedBundle.availableQuantity === 7,
    "Bundle available quantity decreased to 7"
  );

  check(
    updatedBundle.reservedQuantity === 5,
    "Bundle reserved quantity increased to 5"
  );

  check(
    updatedBundle.version === 2,
    "Bundle version incremented"
  );

  check(
    updatedRequest.allocatedQuantity === 5,
    "Request allocated quantity increased to 5"
  );

  check(
    updatedRequest.remainingQuantity === 25,
    "Request remaining quantity decreased to 25"
  );

  check(
    updatedRequest.version === 3,
    "Request version incremented"
  );

  check(
    updatedRequest.verified === true,
    "Request verification remains intact"
  );

  check(
    updatedRequest.isTestData === true &&
    updatedBundle.isTestData === true,
    "Test data flags preserved"
  );

  console.log("\n========================================");
  console.log("AWS SHELTER ALLOCATION TEST SUCCESSFUL");
  console.log("========================================");
  console.log(`Request: ${REQUEST_ID}`);
  console.log(`Bundle: ${BUNDLE_ID}`);
  console.log(`Allocated: ${ALLOCATION_QUANTITY}`);
  console.log("Remaining shelter requirement: 25");
  console.log("Remaining available inventory: 7");
  console.log(`Duplicate reservation: ${result.duplicate}`);
}

runTest().catch((error) => {
  console.error("\nAWS SHELTER ALLOCATION TEST FAILED");
  console.error(error);
  process.exitCode = 1;
});
