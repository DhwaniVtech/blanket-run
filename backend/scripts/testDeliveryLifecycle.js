
const {
  GetCommand,
} = require("@aws-sdk/lib-dynamodb");

const {
  documentClient,
} = require("../src/repositories/dynamoDBClient");

const {
  updateDeliveryStatus,
} = require("../src/repositories/deliveryRepository");

const TABLE_NAME = "BlanketRun";

const RESERVATION_ID = "RES-2026-AWS-ALLOC-001";
const BUNDLE_ID = "BLK-2026-47B03724";
const REQUEST_ID = "REQ-2026-F79F2226";

const VOLUNTEER_ID = "VOLUNTEER-AWS-TEST-001";

const DELIVERY_IDEMPOTENCY_KEY =
  "BLANKET-RUN-DELIVERY-COMPLETE-001";

const QUANTITY = 5;

function assert(condition, message) {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }

  console.log(`PASS: ${message}`);
}

async function getItem(PK, SK = "METADATA") {
  const result = await documentClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK, SK },
      ConsistentRead: true,
    })
  );

  return result.Item;
}

async function main() {
  console.log(
    "\nStarting AWS delivery completion integration test...\n"
  );

  // Read all records before making any changes.
  const reservation = await getItem(
    `RESERVATION#${RESERVATION_ID}`
  );

  const bundle = await getItem(
    `BUNDLE#${BUNDLE_ID}`
  );

  const request = await getItem(
    `REQUEST#${REQUEST_ID}`
  );

  assert(Boolean(reservation), "Reservation exists");
  assert(Boolean(bundle), "Inventory bundle exists");
  assert(Boolean(request), "Shelter request exists");

  // Confirm this is isolated test data.
  assert(
    bundle.isTestData === true,
    "Bundle is explicitly marked as test data"
  );

  assert(
    request.isTestData === true,
    "Shelter request is explicitly marked as test data"
  );

  assert(
    reservation.bundleId === BUNDLE_ID,
    "Reservation references the expected bundle"
  );

  assert(
    reservation.requestId === REQUEST_ID,
    "Reservation references the expected shelter request"
  );

  assert(
    reservation.quantity === QUANTITY,
    "Reservation quantity is five"
  );

  // Verify the two already-completed lifecycle transitions.
  assert(
    reservation.status === "IN_TRANSIT",
    "Reservation is currently IN_TRANSIT"
  );

  assert(
    reservation.version === 3,
    "Reservation is at version 3"
  );

  // Verify the bundle has not yet been delivered.
  assert(
    bundle.reservedQuantity === QUANTITY,
    "Bundle has exactly five reserved blankets"
  );

  assert(
    bundle.deliveredQuantity === 0,
    "Bundle has zero delivered blankets"
  );

  assert(
    Number.isSafeInteger(bundle.version) && bundle.version >= 1,
    "Bundle version is valid"
  );

  // Verify the shelter allocation snapshot.
  assert(
    request.allocatedQuantity === QUANTITY,
    "Shelter request has five allocated blankets"
  );

  assert(
    request.deliveredQuantity === 0,
    "Shelter request has zero delivered blankets"
  );

  assert(
    Number.isSafeInteger(request.version) && request.version >= 1,
    "Shelter request version is valid"
  );

  console.log(
    "\nPre-delivery state verified. Executing final transition only...\n"
  );

  // Execute ONLY IN_TRANSIT -> DELIVERED.
  const delivered = await updateDeliveryStatus({
    tableName: TABLE_NAME,
    reservationId: RESERVATION_ID,
    nextStatus: "DELIVERED",
    expectedVersion: 3,
    volunteerId: VOLUNTEER_ID,
    idempotencyKey: DELIVERY_IDEMPOTENCY_KEY,
  });

  assert(
    delivered.reservation.status === "DELIVERED",
    "Reservation transitioned to DELIVERED"
  );

  assert(
    delivered.reservation.version === 4,
    "Delivery incremented reservation version"
  );

  assert(
    typeof delivered.reservation.deliveryReference === "string" &&
      delivered.reservation.deliveryReference.startsWith("DEL-"),
    "Public delivery reference was generated"
  );

  console.log(
    "\nDelivery reference:",
    delivered.reservation.deliveryReference
  );

  // Verify persisted records using strongly consistent reads.
  const finalReservation = await getItem(
    `RESERVATION#${RESERVATION_ID}`
  );

  const finalBundle = await getItem(
    `BUNDLE#${BUNDLE_ID}`
  );

  const finalRequest = await getItem(
    `REQUEST#${REQUEST_ID}`
  );

  assert(
    finalReservation.status === "DELIVERED",
    "Persisted reservation is DELIVERED"
  );

  assert(
    finalReservation.version === 4,
    "Persisted reservation version is 4"
  );

  assert(
    finalReservation.deliveryReference ===
      delivered.reservation.deliveryReference,
    "Persisted delivery reference matches"
  );

  assert(
    finalBundle.reservedQuantity === 0,
    "Bundle reserved quantity decreased to zero"
  );

  assert(
    finalBundle.deliveredQuantity === QUANTITY,
    "Bundle delivered quantity increased by five"
  );

  assert(
    finalRequest.deliveredQuantity === QUANTITY,
    "Shelter delivered quantity increased by five"
  );

  // Verify the final audit record.
  const audit = await getItem(
    `DELIVERY_AUDIT#${RESERVATION_ID}`,
    "VERSION#4"
  );

  assert(
    Boolean(audit),
    "Delivery audit record VERSION#4 exists"
  );

  assert(
    audit.previousStatus === "IN_TRANSIT" &&
      audit.newStatus === "DELIVERED",
    "Audit record confirms IN_TRANSIT to DELIVERED"
  );

  assert(
    audit.deliveryReference ===
      finalReservation.deliveryReference,
    "Audit record contains the public delivery reference"
  );

  // Verify the completion idempotency record.
  const idempotency = await getItem(
    `DELIVERY_IDEMPOTENCY#${DELIVERY_IDEMPOTENCY_KEY}`
  );

  assert(
    Boolean(idempotency),
    "Delivery completion idempotency record exists"
  );

  assert(
    idempotency.reservationId === RESERVATION_ID &&
      idempotency.nextStatus === "DELIVERED",
    "Idempotency record references the correct completion"
  );

  console.log("\n======================================");
  console.log("SUCCESS: DELIVERY LIFECYCLE VERIFIED");
  console.log("======================================\n");

  console.log({
    reservationId: RESERVATION_ID,
    finalStatus: finalReservation.status,
    reservationVersion: finalReservation.version,
    deliveryReference: finalReservation.deliveryReference,
    bundleReservedQuantity: finalBundle.reservedQuantity,
    bundleDeliveredQuantity: finalBundle.deliveredQuantity,
    shelterDeliveredQuantity: finalRequest.deliveredQuantity,
  });
}

main().catch((error) => {
  console.error("\nDELIVERY LIFECYCLE TEST FAILED:");
  console.error(error);
  process.exitCode = 1;
});
