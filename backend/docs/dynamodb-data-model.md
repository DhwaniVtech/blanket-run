
# Blanket Run — DynamoDB Data Model

## 1. Database approach

- Database: Amazon DynamoDB
- Initial design: Single-table design
- Partition key: PK (String)
- Sort key: SK (String)

The combination of PK and SK uniquely identifies each item.

---

## 2. Bundle record

Represents a donated blanket inventory bundle.

PK: BUNDLE#BLK-1001  
SK: METADATA

```json
{
  "entityType": "BUNDLE",
  "bundleId": "BLK-1001",
  "collectionPointId": "CP-001",
  "blanketType": "WINTER",
  "totalQuantity": 100,
  "availableQuantity": 100,
  "reservedQuantity": 0,
  "inTransitQuantity": 0,
  "deliveredQuantity": 0,
  "version": 1,
  "status": "AVAILABLE",
  "createdAt": "ISO_TIMESTAMP",
  "updatedAt": "ISO_TIMESTAMP"
}
```

### Inventory invariant

totalQuantity =
availableQuantity +
reservedQuantity +
inTransitQuantity +
deliveredQuantity

---

## 3. Shelter record

PK: SHELTER#SH-001  
SK: PROFILE

```json
{
  "entityType": "SHELTER",
  "shelterId": "SH-001",
  "name": "Example Shelter",
  "location": "Private location",
  "verified": true,
  "createdAt": "ISO_TIMESTAMP"
}
```

Sensitive shelter location details must not be exposed through public APIs.

---

## 4. Request record

Represents a blanket request submitted by a shelter.

PK: REQUEST#REQ-001  
SK: METADATA

```json
{
  "entityType": "REQUEST",
  "requestId": "REQ-001",
  "shelterId": "SH-001",
  "requestedQuantity": 80,
  "allocatedQuantity": 0,
  "deliveredQuantity": 0,
  "remainingQuantity": 80,
  "dailyConsumption": 20,
  "availableStock": 10,
  "daysOfCover": 0.5,
  "urgency": "CRITICAL",
  "status": "PENDING",
  "verified": true,
  "version": 1,
  "submittedAt": "ISO_TIMESTAMP",
  "updatedAt": "ISO_TIMESTAMP"
}
```

### Remaining requirement calculation

remainingQuantity =
requestedQuantity - allocatedQuantity - deliveredQuantity

Initially:

- Requested: 80
- Allocated: 0
- Delivered: 0
- Remaining: 80

After reserving 65:

- Requested: 80
- Allocated: 65
- Delivered: 0
- Remaining: 15

After delivering 65:

- Requested: 80
- Allocated: 0
- Delivered: 65
- Remaining: 15

Note: When blankets are delivered, the delivered quantity increases and the allocated quantity decreases. This keeps the remaining requirement accurate.

The request remains partially fulfilled until completed, cancelled or manually closed by an authorized administrator.

---

## 5. Reservation record

PK: RESERVATION#RSV-001  
SK: METADATA

```json
{
  "entityType": "RESERVATION",
  "reservationId": "RSV-001",
  "bundleId": "BLK-1001",
  "requestId": "REQ-001",
  "shelterId": "SH-001",
  "quantity": 65,
  "status": "RESERVED",
  "idempotencyKey": "unique-client-operation-id",
  "createdAt": "ISO_TIMESTAMP",
  "updatedAt": "ISO_TIMESTAMP"
}
```

### Reservation status lifecycle

RESERVED → PICKED_UP → IN_TRANSIT → DELIVERED

A reservation may also become CANCELLED or RELEASED when the appropriate rules allow it.

---

## 6. Delivery record

PK: DELIVERY#DEL-2026-001  
SK: METADATA

```json
{
  "entityType": "DELIVERY",
  "deliveryId": "DEL-2026-001",
  "reservationId": "RSV-001",
  "requestId": "REQ-001",
  "shelterId": "SH-001",
  "quantity": 65,
  "status": "IN_TRANSIT",
  "publicReference": "DEL-2026-001",
  "createdAt": "ISO_TIMESTAMP",
  "deliveredAt": null
}
```

Only privacy-safe fields are exposed through public delivery lookup.

---

## 7. Transaction rules

A reservation transaction must:

1. Check bundle availableQuantity >= requested allocation.
2. Check bundle version matches the version read.
3. Check request remainingQuantity >= requested allocation.
4. Check request version matches the version read.
5. Decrease bundle availableQuantity.
6. Increase bundle reservedQuantity.
7. Increase request allocatedQuantity.
8. Decrease request remainingQuantity.
9. Create a unique reservation record.
10. Create an idempotency record.

All changes must succeed together or fail together.

Use a unique idempotency key to prevent duplicate reservations when a client retries an operation.

---

## 8. Important implementation rules

- Never trust quantities submitted by the frontend.
- Calculate allocation on the backend.
- Use conditional writes and DynamoDB transactions.
- Use version numbers to reject stale updates.
- Maintain an audit trail for important state changes.
- Do not expose personal information in public endpoints.
- Do not count allocated or in-transit blankets as delivered.
- Public dashboard totals must be derived from verified delivery records.