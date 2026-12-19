
import { describe, it, expect, vi } from "vitest";
import { updateDeliveryStatus } from "../src/repositories/deliveryRepository";

const reservation = {
  PK: "RESERVATION#RES-TEST-001",
  SK: "METADATA",
  reservationId: "RES-TEST-001",
  bundleId: "BLK-TEST-001",
  requestId: "REQ-TEST-001",
  quantity: 5,
  status: "RESERVED",
  version: 1,
  volunteerId: "VOLUNTEER-001",
};

const pickupResult = {
  ...reservation,
  status: "PICKED_UP",
  version: 2,
  pickedUpAt: "2026-12-18T12:00:00.000Z",
  updatedAt: "2026-12-18T12:00:00.000Z",
  lastUpdatedBy: "VOLUNTEER-001",
};

const baseInput = {
  reservationId: "RES-TEST-001",
  nextStatus: "PICKED_UP",
  expectedVersion: 1,
  volunteerId: "VOLUNTEER-001",
  idempotencyKey: "IDEM-TEST-001",
  timestamp: "2026-12-18T12:00:00.000Z",
};

function createMockClient(initialRecords = {}, options = {}) {
  const state = { ...initialRecords };

  const send = vi.fn(async (command) => {
    const commandName = command.constructor.name;
    const input = command.input;

    if (commandName === "GetCommand") {
      return {
        Item: state[input.Key.PK] || undefined,
      };
    }

    if (commandName === "UpdateCommand") {
      const key = input.Key.PK;

      if (input.ConditionExpression === "attribute_not_exists(#version)") {
        if (state[key]?.version !== undefined) {
          const error = new Error("Conditional check failed");
          error.name = "ConditionalCheckFailedException";
          throw error;
        }

        state[key] = {
          ...state[key],
          version: 1,
        };

        return {};
      }
    }

    if (commandName === "TransactWriteCommand") {
      const idempotencyItem =
        input.TransactItems[2].Put.Item;

      if (options.simulateConcurrentCommit) {
        // Simulate another request committing this operation first.
        state[idempotencyItem.PK] = idempotencyItem;

        const error = new Error("Transaction cancelled");
        error.name = "TransactionCanceledException";
        throw error;
      }

      return {};
    }

    throw new Error(`Unexpected command: ${commandName}`);
  });

  return { send, state };
}

describe("delivery idempotency", () => {
  it("returns the original transition result after a later transition", async () => {
    const idempotencyKey = "IDEM-ORIGINAL-PICKUP";

    const client = createMockClient({
      // The reservation has already advanced.
      "RESERVATION#RES-TEST-001": {
        ...pickupResult,
        status: "IN_TRANSIT",
        version: 3,
        inTransitAt: "2026-12-18T13:00:00.000Z",
      },

      // The original pickup result must remain unchanged.
      [`DELIVERY_IDEMPOTENCY#${idempotencyKey}`]: {
        PK: `DELIVERY_IDEMPOTENCY#${idempotencyKey}`,
        SK: "METADATA",
        entityType: "DELIVERY_IDEMPOTENCY",
        reservationId: "RES-TEST-001",
        volunteerId: "VOLUNTEER-001",
        nextStatus: "PICKED_UP",
        createdAt: "2026-12-18T12:00:00.000Z",
        transitionResult: {
          reservation: pickupResult,
        },
      },
    });

    const result = await updateDeliveryStatus({
      ...baseInput,
      idempotencyKey,
      client,
    });

    expect(result.duplicate).toBe(true);
    expect(result.reservation.status).toBe("PICKED_UP");
    expect(result.reservation.version).toBe(2);
    expect(result.reservation.pickedUpAt).toBe(
      "2026-12-18T12:00:00.000Z"
    );

    // No new transaction should be executed.
    expect(
      client.send.mock.calls.some(
        ([command]) =>
          command.constructor.name === "TransactWriteCommand"
      )
    ).toBe(false);
  });

  it("rejects reuse of an idempotency key for a different transition", async () => {
    const idempotencyKey = "IDEM-REUSED-KEY";

    const client = createMockClient({
      [`DELIVERY_IDEMPOTENCY#${idempotencyKey}`]: {
        PK: `DELIVERY_IDEMPOTENCY#${idempotencyKey}`,
        SK: "METADATA",
        entityType: "DELIVERY_IDEMPOTENCY",
        reservationId: "RES-TEST-001",
        volunteerId: "VOLUNTEER-001",
        nextStatus: "PICKED_UP",
        transitionResult: {
          reservation: pickupResult,
        },
      },
    });

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        nextStatus: "IN_TRANSIT",
        expectedVersion: 2,
        idempotencyKey,
        client,
      })
    ).rejects.toThrow(
      "Idempotency key already used for a different delivery transition"
    );

    expect(
      client.send.mock.calls.some(
        ([command]) =>
          command.constructor.name === "TransactWriteCommand"
      )
    ).toBe(false);
  });

  it("returns the committed result when a concurrent request wins", async () => {
    const idempotencyKey = "IDEM-CONCURRENT-001";

    const client = createMockClient(
      {
        "RESERVATION#RES-TEST-001": reservation,
      },
      {
        simulateConcurrentCommit: true,
      }
    );

    const result = await updateDeliveryStatus({
      ...baseInput,
      idempotencyKey,
      client,
    });

    expect(result.duplicate).toBe(true);
    expect(result.reservation.status).toBe("PICKED_UP");
    expect(result.reservation.version).toBe(2);

    const transactionCalls = client.send.mock.calls.filter(
      ([command]) =>
        command.constructor.name === "TransactWriteCommand"
    );

    expect(transactionCalls).toHaveLength(1);

    expect(
      client.state[`DELIVERY_IDEMPOTENCY#${idempotencyKey}`]
        .transitionResult.reservation.status
    ).toBe("PICKED_UP");
  });
});
