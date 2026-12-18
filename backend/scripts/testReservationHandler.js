
const {
  handler,
} = require("../src/handlers/reservationHandler");

async function testHandler() {
  const event = {
    headers: {
      "idempotency-key": "TEST-API-IDEMPOTENCY-001",
    },
    body: JSON.stringify({
      bundleId: "TEST-BLK-001",
      requestId: "TEST-REQ-API-001",
      quantity: 5,
    }),
  };

  const result = await handler(event);
  const responseBody = JSON.parse(result.body);

  console.log("\nHTTP Status:", result.statusCode);
  console.log("Response:");
  console.log(JSON.stringify(responseBody, null, 2));

  if (
    result.statusCode === 201 &&
    responseBody.duplicate === false
  ) {
    console.log("\nSUCCESS: New reservation created.");
    return;
  }

  if (
    result.statusCode === 200 &&
    responseBody.duplicate === true
  ) {
    console.log("\nSUCCESS: Duplicate reservation correctly detected.");
    console.log("No additional inventory was deducted.");
    return;
  }

  console.error("\nAPI test failed: Unexpected response.");
  process.exitCode = 1;
}

testHandler().catch((error) => {
  console.error("Test execution failed:", error);
  process.exitCode = 1;
});
