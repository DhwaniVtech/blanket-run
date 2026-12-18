
const {
  createReservation,
} = require("../src/repositories/reservationRepository");

async function runTest() {
  try {
    const result = await createReservation({
      tableName: "BlanketRun",
      bundleId: "TEST-BLK-001",
      requestId: "TEST-REQ-001",
      reservationId: "TEST-RES-001",
      idempotencyKey: "TEST-IDEMPOTENCY-001",
      quantity: 10,
      bundleVersion: 1,
      requestVersion: 1,
    });

    console.log("\nReservation result:");
    console.log(JSON.stringify(result, null, 2));

    if (!result.duplicate) {
      console.log("\nSUCCESS: Real DynamoDB reservation created.");
    } else {
      console.log("\nReservation already existed. No duplicate created.");
    }
  } catch (error) {
    console.error("\nReservation failed:", error.name);
    console.error(error.message);
    process.exitCode = 1;
  }
}

runTest();
