
import { describe, it, expect } from "vitest";
import reservationService from "../src/repositories/reservationTransaction.js";

const { buildReservationTransaction } = reservationService;

const validInput = {
  tableName: "BlanketRun",
  bundleId: "BLK-1001",
  requestId: "REQ-001",
  reservationId: "RSV-001",
  idempotencyKey: "operation-001",
  quantity: 65,
  bundleVersion: 1,
  requestVersion: 1,
  createdAt: "2026-12-17T16:00:00.000Z",
};

describe("buildReservationTransaction", () => {
  it("creates four transactional operations", () => {
    const result = buildReservationTransaction(validInput);
    expect(result.TransactItems).toHaveLength(4);
  });

  it("checks available bundle inventory", () => {
    const result = buildReservationTransaction(validInput);
    const update = result.TransactItems[0].Update;

    expect(update.ConditionExpression).toContain(
      "availableQuantity >= :qty"
    );
  });

  it("checks remaining shelter requirement", () => {
    const result = buildReservationTransaction(validInput);
    const update = result.TransactItems[1].Update;

    expect(update.ConditionExpression).toContain(
      "remainingQuantity >= :qty"
    );
  });

  it("requires a verified pending request", () => {
    const result = buildReservationTransaction(validInput);
    const update = result.TransactItems[1].Update;

    expect(update.ConditionExpression).toContain("verified = :verified");
    expect(update.ExpressionAttributeValues[":verified"]).toBe(true);
    expect(update.ExpressionAttributeValues[":pending"]).toBe("PENDING");
  });

  it("creates reservation and idempotency records", () => {
    const result = buildReservationTransaction(validInput);

    expect(result.TransactItems[2].Put.Item.reservationId)
      .toBe("RSV-001");

    expect(result.TransactItems[3].Put.Item.PK)
      .toBe("IDEMPOTENCY#operation-001");
  });

  it("rejects invalid quantities", () => {
    expect(() =>
      buildReservationTransaction({ ...validInput, quantity: 0 })
    ).toThrow();

    expect(() =>
      buildReservationTransaction({ ...validInput, quantity: -5 })
    ).toThrow();
  });

  it("rejects invalid versions", () => {
    expect(() =>
      buildReservationTransaction({ ...validInput, bundleVersion: 0 })
    ).toThrow();
  });

  it("rejects missing required details", () => {
    expect(() =>
      buildReservationTransaction({ ...validInput, tableName: "" })
    ).toThrow();
  });
});
