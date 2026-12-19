import { describe, it, expect } from "vitest";

import {
  buildReservationClaimTransaction,
} from "../src/repositories/reservationClaimTransaction.js";

describe("reservationClaimTransaction", () => {
  const input = {
    tableName: "BlanketRun",
    reservation: {
      reservationId: "RES-001",
      bundleId: "BLK-1001",
      requestId: "REQ-001",
      quantity: 10,
      status: "RESERVED",
      version: 1,
    },
    volunteerId: "VOL-001",
    expectedVersion: 1,
    claimedAt: "2026-12-19T10:00:00.000Z",
  };

  it("builds an atomic reservation claim transaction", () => {
    const transaction = buildReservationClaimTransaction(input);

    expect(transaction.TransactItems).toHaveLength(2);

    const update = transaction.TransactItems[0].Update;

    expect(update.Key.PK).toBe("RESERVATION#RES-001");
    expect(update.UpdateExpression).toContain("#volunteerId = :volunteerId");
    expect(update.ConditionExpression).toContain(
      "attribute_not_exists(#volunteerId)"
    );

    expect(update.ExpressionAttributeValues[":volunteerId"]).toBe("VOL-001");
    expect(update.ExpressionAttributeValues[":expectedVersion"]).toBe(1);
  });

  it("creates a claim audit record", () => {
    const transaction = buildReservationClaimTransaction(input);

    const audit = transaction.TransactItems[1].Put.Item;

    expect(audit.action).toBe("CLAIMED");
    expect(audit.reservationId).toBe("RES-001");
    expect(audit.volunteerId).toBe("VOL-001");
  });

  it("rejects reservations that are not RESERVED", () => {
    expect(() =>
      buildReservationClaimTransaction({
        ...input,
        reservation: {
          ...input.reservation,
          status: "PICKED_UP",
        },
      })
    ).toThrow("Only RESERVED reservations can be claimed");
  });

  it("rejects a missing volunteer ID", () => {
    expect(() =>
      buildReservationClaimTransaction({
        ...input,
        volunteerId: "",
      })
    ).toThrow("Volunteer ID is required");
  });

  it("rejects an invalid expected version", () => {
    expect(() =>
      buildReservationClaimTransaction({
        ...input,
        expectedVersion: 0,
      })
    ).toThrow("Valid expected version is required");
  });

  it("rejects a missing reservation ID", () => {
    expect(() =>
      buildReservationClaimTransaction({
        ...input,
        reservation: {},
      })
    ).toThrow("Reservation ID is required");
  });
});