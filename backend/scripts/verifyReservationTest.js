
const { GetCommand } = require("@aws-sdk/lib-dynamodb");
const { documentClient } = require("../src/repositories/dynamoDBClient");

const TABLE_NAME = "BlanketRun";

async function getRecord(PK, SK = "METADATA") {
  const result = await documentClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK, SK },
      ConsistentRead: true,
    })
  );

  return result.Item;
}

async function verifyReservation() {
  try {
    const bundle = await getRecord("BUNDLE#TEST-BLK-001");
    const request = await getRecord("REQUEST#TEST-REQ-001");
    const reservation = await getRecord("RESERVATION#TEST-RES-001");
    const idempotency = await getRecord(
      "IDEMPOTENCY#TEST-IDEMPOTENCY-001"
    );

    console.log("\n--- BUNDLE ---");
    console.log(bundle);

    console.log("\n--- REQUEST ---");
    console.log(request);

    console.log("\n--- RESERVATION ---");
    console.log(reservation);

    console.log("\n--- IDEMPOTENCY ---");
    console.log(idempotency);

    const checks = {
      bundleAvailable: bundle?.availableQuantity === 10,
      bundleReserved: bundle?.reservedQuantity === 10,
      requestRemaining: request?.remainingQuantity === 0,
      requestAllocated: request?.allocatedQuantity === 10,
      reservationExists: reservation?.status === "RESERVED",
      idempotencyExists:
        idempotency?.reservationId === "TEST-RES-001",
    };

    console.log("\n--- VERIFICATION RESULTS ---");

    for (const [name, passed] of Object.entries(checks)) {
      console.log(`${passed ? "PASS" : "FAIL"}: ${name}`);
    }

    const allPassed = Object.values(checks).every(Boolean);

    console.log(
      allPassed
        ? "\nSUCCESS: All DynamoDB reservation checks passed!"
        : "\nWARNING: Some verification checks failed."
    );

    if (!allPassed) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error("Verification failed:", error.name);
    console.error(error.message);
    process.exitCode = 1;
  }
}

verifyReservation();
