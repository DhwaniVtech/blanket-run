
import { describe, it, expect } from "vitest";

import rerouteTransactionModule from "../src/repositories/rerouteTransaction";

const { buildRerouteTransaction } = rerouteTransactionModule;

const baseReservation = {
  PK: "RESERVATION#RES-TEST-001",
  SK: "METADATA",
  entityType: "RESERVATION",
  reservationId: "RES-TEST-001",
  bundleId: "BLK-TEST-001",
  requestId: "REQ-SOURCE-001",
  quantity: 10,
  status: "IN_TRANSIT",
  version: 3,
  volunteerId: "VOL-TEST-001",
  pickedUpAt: "2026-12-18T10:00:00.000Z",
  inTransitAt: "2026-12-18T11:00:00.000Z",
};

const baseSourceRequest = {
  requestId: "REQ-SOURCE-001",
  requestedQuantity: 20,
  allocatedQuantity: 10,
  remainingQuantity: 10,
  deliveredQuantity: 0,
  verified: true,
  verificationStatus: "VERIFIED",
  status: "PENDING",
  version: 4,
};

const baseTargetRequest = {
  requestId: "REQ-TARGET-001",
  requestedQuantity: 20,
  allocatedQuantity: 2,
  remainingQuantity: 18,
  deliveredQuantity: 0,
  verified: true,
  verificationStatus: "VERIFIED",
  status: "PENDING",
  version: 2,
};

const baseInput = {
  tableName: "BlanketRun",
  reservation: baseReservation,
  sourceRequest: baseSourceRequest,
  targetRequest: baseTargetRequest,
  rerouteQuantity: 4,
  expectedVersion: 3,
  volunteerId: "VOL-TEST-001",
  idempotencyKey: "REROUTE-TEST-001",
  timestamp: "2026-12-19T12:00:00.000Z",
  rerouteId: "REROUTE-ID-001",
  newReservationId: "RES-CHILD-001",
};

describe("rerouteTransaction", () => {
  it("builds a partial reroute transaction", () => {
    const result = buildRerouteTransaction(baseInput);

    expect(result.TransactItems).toHaveLength(6);

    const originalUpdate = result.TransactItems[0].Update;

    expect(originalUpdate.Key.PK).toBe(
      "RESERVATION#RES-TEST-001"
    );

    expect(originalUpdate.ExpressionAttributeValues).toMatchObject({
      ":remainingQuantity": 6,
      ":expectedVersion": 3,
      ":sourceRequestId": "REQ-SOURCE-001",
      ":volunteerId": "VOL-TEST-001",
    });

    const childPut = result.TransactItems[3].Put;

    expect(childPut.Item).toMatchObject({
      PK: "RESERVATION#RES-CHILD-001",
      SK: "METADATA",
      reservationId: "RES-CHILD-001",
      bundleId: "BLK-TEST-001",
      requestId: "REQ-TARGET-001",
      quantity: 4,
      status: "IN_TRANSIT",
      version: 1,
      volunteerId: "VOL-TEST-001",
      parentReservationId: "RES-TEST-001",
      reroutedFromRequestId: "REQ-SOURCE-001",
    });
  });

  it("preserves the original reservation quantity and status during partial rerouting", () => {
    const result = buildRerouteTransaction(baseInput);

    const originalUpdate = result.TransactItems[0].Update;

    expect(originalUpdate.UpdateExpression).toContain(
      "#quantity = :remainingQuantity"
    );

    expect(originalUpdate.ExpressionAttributeValues[":remainingQuantity"]).toBe(6);

    expect(originalUpdate.ExpressionAttributeValues[":status"]).toBe(
      "IN_TRANSIT"
    );
  });

  it("updates source and destination shelter quantities atomically", () => {
    const result = buildRerouteTransaction(baseInput);

    const sourceUpdate = result.TransactItems[1].Update;
    const targetUpdate = result.TransactItems[2].Update;

    expect(sourceUpdate.Key.PK).toBe("REQUEST#REQ-SOURCE-001");

    expect(sourceUpdate.ExpressionAttributeValues).toMatchObject({
      ":nextAllocated": 6,
      ":nextRemaining": 14,
      ":nextVersion": 5,
    });

    expect(targetUpdate.Key.PK).toBe("REQUEST#REQ-TARGET-001");

    expect(targetUpdate.ExpressionAttributeValues).toMatchObject({
      ":nextAllocated": 6,
      ":nextRemaining": 14,
      ":nextVersion": 3,
    });
  });

  it("does not modify bundle inventory during rerouting", () => {
    const result = buildRerouteTransaction(baseInput);

    const bundleOperations = result.TransactItems.filter((item) => {
      const operation = item.Update || item.Put;

      return operation?.Key?.PK?.startsWith("BUNDLE#");
    });

    expect(bundleOperations).toHaveLength(0);
  });

  it("builds a full reroute without creating a child reservation", () => {
    const result = buildRerouteTransaction({
      ...baseInput,
      rerouteQuantity: 10,
      newReservationId: undefined,
    });

    expect(result.TransactItems).toHaveLength(5);

    const originalUpdate = result.TransactItems[0].Update;

    expect(originalUpdate.UpdateExpression).toContain(
      "#requestId = :targetRequestId"
    );

    expect(originalUpdate.ExpressionAttributeValues).toMatchObject({
      ":targetRequestId": "REQ-TARGET-001",
      ":nextVersion": 4,
    });

    expect(result.TransactItems.some((item) => item.Put?.Item?.entityType === "RESERVATION")).toBe(false);
  });

  it("records a reroute audit entry", () => {
    const result = buildRerouteTransaction(baseInput);

    const auditPut = result.TransactItems[4].Put;

    expect(auditPut.Item).toMatchObject({
      PK: "REROUTE_AUDIT#RES-TEST-001",
      SK: "REROUTE#REROUTE-ID-001",
      entityType: "REROUTE_AUDIT",
      originalReservationId: "RES-TEST-001",
      newReservationId: "RES-CHILD-001",
      sourceRequestId: "REQ-SOURCE-001",
      targetRequestId: "REQ-TARGET-001",
      originalQuantity: 10,
      rerouteQuantity: 4,
      remainingQuantity: 6,
      isFullReroute: false,
      volunteerId: "VOL-TEST-001",
      previousReservationVersion: 3,
      newReservationVersion: 4,
    });
  });

  it("records idempotency data with the transaction result", () => {
    const result = buildRerouteTransaction(baseInput);

    const idempotencyPut = result.TransactItems[5].Put;

    expect(idempotencyPut.Item).toMatchObject({
      PK: "REROUTE_IDEMPOTENCY#REROUTE-TEST-001",
      SK: "METADATA",
      entityType: "REROUTE_IDEMPOTENCY",
      reservationId: "RES-TEST-001",
      volunteerId: "VOL-TEST-001",
      rerouteId: "REROUTE-ID-001",
    });

    expect(idempotencyPut.Item.transitionResult).toMatchObject({
      rerouteQuantity: 4,
      isFullReroute: false,
      originalReservation: {
        quantity: 6,
        requestId: "REQ-SOURCE-001",
      },
      reroutedReservation: {
        quantity: 4,
        requestId: "REQ-TARGET-001",
      },
    });
  });

  it("requires conditional reservation version and ownership checks", () => {
    const result = buildRerouteTransaction(baseInput);

    const update = result.TransactItems[0].Update;

    expect(update.ConditionExpression).toContain(
      "#version = :expectedVersion"
    );

    expect(update.ConditionExpression).toContain(
      "#volunteerId = :volunteerId"
    );

    expect(update.ConditionExpression).toContain(
      "#quantity = :originalQuantity"
    );
  });

  it("requires destination request verification and sufficient stock", () => {
    const result = buildRerouteTransaction(baseInput);

    const update = result.TransactItems[2].Update;

    expect(update.ConditionExpression).toContain(
      "#verified = :verified"
    );

    expect(update.ConditionExpression).toContain(
      "#verificationStatus = :verificationStatus"
    );

    expect(update.ConditionExpression).toContain(
      "#remainingQuantity >= :rerouteQuantity"
    );
  });

  it("rejects missing reroute details", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        reservation: null,
      })
    ).toThrow("Missing required reroute details");
  });

  it("rejects zero or invalid reroute quantities", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        rerouteQuantity: 0,
      })
    ).toThrow("Invalid reroute quantity or reservation version");
  });

  it("rejects rerouting more blankets than the reservation contains", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        rerouteQuantity: 11,
      })
    ).toThrow("Invalid reroute quantity or reservation version");
  });

  it("rejects reservation version mismatches", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        expectedVersion: 2,
      })
    ).toThrow("Reservation version mismatch");
  });

  it("rejects a volunteer who does not own the reservation", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        volunteerId: "VOL-OTHER-001",
      })
    ).toThrow("Volunteer does not own this reservation");
  });

  it("rejects reservations that have not been picked up", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        reservation: {
          ...baseReservation,
          status: "RESERVED",
        },
      })
    ).toThrow(
      "Only picked-up or in-transit reservations can be rerouted"
    );
  });

  it("rejects unverified destination shelters", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        targetRequest: {
          ...baseTargetRequest,
          verified: false,
        },
      })
    ).toThrow(
      "Destination shelter request is not verified and active"
    );
  });

  it("rejects insufficient destination stock", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        targetRequest: {
          ...baseTargetRequest,
          remainingQuantity: 2,
        },
      })
    ).toThrow(
      "Destination shelter has insufficient remaining quantity"
    );
  });

  it("rejects insufficient outstanding source allocation", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        sourceRequest: {
          ...baseSourceRequest,
          allocatedQuantity: 5,
          deliveredQuantity: 3,
        },
      })
    ).toThrow(
      "Source shelter has insufficient outstanding allocation"
    );
  });

  it("rejects invalid source remaining quantity", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        sourceRequest: {
          ...baseSourceRequest,
          remainingQuantity: -1,
        },
      })
    ).toThrow("Invalid source request quantities");
  });

  it("rejects identical source and destination requests", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        targetRequest: {
          ...baseTargetRequest,
          requestId: "REQ-SOURCE-001",
        },
      })
    ).toThrow("Invalid source or destination shelter request");
  });

  it("requires a new reservation ID for partial rerouting", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        newReservationId: undefined,
      })
    ).toThrow(
      "A new reservation ID is required for partial rerouting"
    );
  });

  it("rejects a child reservation ID identical to the original", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        newReservationId: "RES-TEST-001",
      })
    ).toThrow(
      "New reservation ID must differ from original reservation ID"
    );
  });

  it("rejects unverified source requests", () => {
    expect(() =>
      buildRerouteTransaction({
        ...baseInput,
        sourceRequest: {
          ...baseSourceRequest,
          verified: false,
        },
      })
    ).toThrow("Source shelter request is not verified and active");
  });
});
