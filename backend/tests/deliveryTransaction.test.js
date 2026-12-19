
import { describe, it, expect } from "vitest";

import deliveryTransactionModule from "../src/repositories/deliveryTransaction";

const {
  buildDeliveryTransaction,
  ALLOWED_TRANSITIONS,
} = deliveryTransactionModule;

const baseReservation = {
  reservationId: "RES-TEST-001",
  bundleId: "BLK-TEST-001",
  requestId: "REQ-TEST-001",
  quantity: 5,
  status: "RESERVED",
  volunteerId: "VOL-TEST-001",
};

const baseInput = {
  tableName: "BlanketRun",
  reservation: baseReservation,
  expectedVersion: 1,
  nextStatus: "PICKED_UP",
  volunteerId: "VOL-TEST-001",
  idempotencyKey: "DELIVERY-TEST-001",
  timestamp: "2026-12-18T12:00:00.000Z",
};

const deliveredInput = {
  ...baseInput,
  reservation: {
    ...baseReservation,
    status: "IN_TRANSIT",
  },
  expectedVersion: 3,
  nextStatus: "DELIVERED",
  deliveryReference: "DEL-2026-ABC12345",
  bundleVersion: 2,
  requestVersion: 3,
  requestAllocatedQuantity: 10,
  requestDeliveredQuantity: 2,
};

describe("deliveryTransaction", () => {
  it("defines the correct delivery lifecycle", () => {
    expect(ALLOWED_TRANSITIONS).toEqual({
      RESERVED: "PICKED_UP",
      PICKED_UP: "IN_TRANSIT",
      IN_TRANSIT: "DELIVERED",
    });
  });

  it("builds a PICKED_UP transaction", () => {
    const result = buildDeliveryTransaction(baseInput);

    expect(result.TransactItems).toHaveLength(3);

    const reservationUpdate = result.TransactItems[0].Update;

    expect(reservationUpdate.Key.PK).toBe(
      "RESERVATION#RES-TEST-001"
    );

    expect(reservationUpdate.ExpressionAttributeValues).toMatchObject({
      ":expectedStatus": "RESERVED",
      ":nextStatus": "PICKED_UP",
      ":expectedVersion": 1,
      ":volunteerId": "VOL-TEST-001",
    });

    expect(reservationUpdate.ConditionExpression).toContain(
      "#volunteerId = :volunteerId"
    );

    expect(reservationUpdate.UpdateExpression).toContain(
      "pickedUpAt = :timestamp"
    );
  });

  it("builds an IN_TRANSIT transaction", () => {
    const result = buildDeliveryTransaction({
      ...baseInput,
      reservation: {
        ...baseReservation,
        status: "PICKED_UP",
      },
      expectedVersion: 2,
      nextStatus: "IN_TRANSIT",
    });

    const reservationUpdate = result.TransactItems[0].Update;

    expect(reservationUpdate.ExpressionAttributeValues).toMatchObject({
      ":expectedStatus": "PICKED_UP",
      ":nextStatus": "IN_TRANSIT",
      ":expectedVersion": 2,
    });

    expect(reservationUpdate.UpdateExpression).toContain(
      "inTransitAt = :timestamp"
    );
  });

  it("builds a DELIVERED transaction with five operations by default", () => {
    const result = buildDeliveryTransaction(deliveredInput);

    expect(result.TransactItems).toHaveLength(5);

    const reservationUpdate = result.TransactItems[0].Update;
    const bundleUpdate = result.TransactItems[3].Update;
    const requestUpdate = result.TransactItems[4].Update;

    expect(reservationUpdate.ExpressionAttributeValues).toMatchObject({
      ":expectedStatus": "IN_TRANSIT",
      ":nextStatus": "DELIVERED",
      ":expectedVersion": 3,
      ":deliveryReference": "DEL-2026-ABC12345",
    });

    expect(bundleUpdate.Key.PK).toBe("BUNDLE#BLK-TEST-001");

    expect(bundleUpdate.ExpressionAttributeValues).toMatchObject({
      ":qty": 5,
      ":bundleVersion": 2,
    });

    expect(bundleUpdate.UpdateExpression).toContain(
      "reservedQuantity = reservedQuantity - :qty"
    );

    expect(bundleUpdate.UpdateExpression).toContain(
      "deliveredQuantity = deliveredQuantity + :qty"
    );

    expect(requestUpdate.Key.PK).toBe("REQUEST#REQ-TEST-001");

    expect(requestUpdate.ExpressionAttributeValues).toMatchObject({
      ":qty": 5,
      ":requestVersion": 3,
      ":allocatedQuantity": 10,
      ":deliveredQuantity": 2,
    });

    expect(requestUpdate.UpdateExpression).toContain(
      "deliveredQuantity = deliveredQuantity + :qty"
    );

    expect(requestUpdate.ConditionExpression).toContain(
      "allocatedQuantity = :allocatedQuantity"
    );

    expect(requestUpdate.ConditionExpression).toContain(
      "deliveredQuantity = :deliveredQuantity"
    );

    expect(requestUpdate.ConditionExpression).toContain(
      "#version = :requestVersion"
    );

    expect(requestUpdate.ConditionExpression).not.toContain("-");
  });

  it("creates a public lookup record atomically when public details are supplied", () => {
    const result = buildDeliveryTransaction({
      ...deliveredInput,
      publicDeliveryDetails: {
        deliveryReference: "DEL-2026-ABC12345",
        quantity: 5,
        deliveredAt: deliveredInput.timestamp,
      },
    });

    expect(result.TransactItems).toHaveLength(6);

    const publicPut = result.TransactItems[5].Put;

    expect(publicPut.Item).toEqual({
      PK: "PUBLIC_DELIVERY#DEL-2026-ABC12345",
      SK: "METADATA",
      entityType: "PUBLIC_DELIVERY",
      deliveryReference: "DEL-2026-ABC12345",
      status: "DELIVERED",
      quantity: 5,
      deliveredAt: deliveredInput.timestamp,
      createdAt: deliveredInput.timestamp,
    });

    expect(publicPut.ConditionExpression).toContain(
      "attribute_not_exists(PK)"
    );

    expect(publicPut.ConditionExpression).toContain(
      "attribute_not_exists(SK)"
    );

    expect(publicPut.Item).not.toHaveProperty("volunteerId");
    expect(publicPut.Item).not.toHaveProperty("reservationId");
    expect(publicPut.Item).not.toHaveProperty("requestId");
    expect(publicPut.Item).not.toHaveProperty("bundleId");
  });

  it("rejects public delivery details on a non-delivered transition", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...baseInput,
        publicDeliveryDetails: {
          deliveryReference: "DEL-2026-ABC12345",
          quantity: 5,
          deliveredAt: baseInput.timestamp,
        },
      })
    ).toThrow("Public delivery details require DELIVERED status");
  });

  it("rejects mismatched public delivery details", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...deliveredInput,
        publicDeliveryDetails: {
          deliveryReference: "DEL-2026-DIFFERENT",
          quantity: 5,
          deliveredAt: deliveredInput.timestamp,
        },
      })
    ).toThrow("Invalid public delivery details");
  });

  it("creates an audit record for every transition", () => {
    const result = buildDeliveryTransaction(baseInput);

    const auditPut = result.TransactItems[1].Put;

    expect(auditPut.Item).toMatchObject({
      PK: "DELIVERY_AUDIT#RES-TEST-001",
      SK: "VERSION#2",
      entityType: "DELIVERY_AUDIT",
      reservationId: "RES-TEST-001",
      previousStatus: "RESERVED",
      newStatus: "PICKED_UP",
      volunteerId: "VOL-TEST-001",
    });

    expect(auditPut.ConditionExpression).toContain(
      "attribute_not_exists(PK)"
    );
  });

  it("creates an idempotency record with an immutable result", () => {
    const result = buildDeliveryTransaction(baseInput);

    const idempotencyPut = result.TransactItems[2].Put;

    expect(idempotencyPut.Item).toMatchObject({
      PK: "DELIVERY_IDEMPOTENCY#DELIVERY-TEST-001",
      SK: "METADATA",
      entityType: "DELIVERY_IDEMPOTENCY",
      reservationId: "RES-TEST-001",
      nextStatus: "PICKED_UP",
      volunteerId: "VOL-TEST-001",
      transitionResult: {
        reservation: {
          status: "PICKED_UP",
          version: 2,
          pickedUpAt: baseInput.timestamp,
        },
      },
    });
  });

  it("uses the expected reservation version in its condition", () => {
    const result = buildDeliveryTransaction({
      ...baseInput,
      expectedVersion: 7,
    });

    const update = result.TransactItems[0].Update;

    expect(update.ConditionExpression).toContain(
      "#version = :expectedVersion"
    );

    expect(update.ExpressionAttributeValues[":expectedVersion"]).toBe(7);
  });

  it("rejects skipped delivery stages", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...baseInput,
        nextStatus: "DELIVERED",
      })
    ).toThrow("Invalid delivery status transition");
  });

  it("rejects transitions after delivery is completed", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...baseInput,
        reservation: {
          ...baseReservation,
          status: "DELIVERED",
        },
        nextStatus: "PICKED_UP",
      })
    ).toThrow("Invalid delivery status transition");
  });

  it("rejects missing reservation details", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...baseInput,
        reservation: null,
      })
    ).toThrow("Missing required delivery details");
  });

  it("rejects invalid reservation versions", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...baseInput,
        expectedVersion: 0,
      })
    ).toThrow("Invalid reservation version");
  });

  it("rejects missing volunteer identity", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...baseInput,
        volunteerId: "",
      })
    ).toThrow("Volunteer identity is required");
  });

  it("rejects a volunteer who does not own the reservation", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...baseInput,
        volunteerId: "VOL-OTHER-001",
      })
    ).toThrow("Volunteer does not own this reservation");
  });

  it("rejects missing idempotency keys", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...baseInput,
        idempotencyKey: "",
      })
    ).toThrow("Idempotency key is required");
  });

  it("rejects delivery completion without a reference", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...deliveredInput,
        deliveryReference: undefined,
      })
    ).toThrow("Invalid delivery completion details");
  });

  it("rejects delivery completion with invalid bundle version", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...deliveredInput,
        bundleVersion: 0,
      })
    ).toThrow("Invalid delivery completion details");
  });

  it("rejects delivery completion with missing request quantities", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...deliveredInput,
        requestAllocatedQuantity: undefined,
      })
    ).toThrow("Invalid delivery completion details");
  });

  it("rejects delivery when outstanding allocated quantity is insufficient", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...deliveredInput,
        requestAllocatedQuantity: 10,
        requestDeliveredQuantity: 6,
      })
    ).toThrow("Insufficient outstanding allocated quantity");
  });

  it("rejects delivery when delivered quantity exceeds allocated quantity", () => {
    expect(() =>
      buildDeliveryTransaction({
        ...deliveredInput,
        requestAllocatedQuantity: 5,
        requestDeliveredQuantity: 6,
      })
    ).toThrow("Invalid delivery completion details");
  });
});
