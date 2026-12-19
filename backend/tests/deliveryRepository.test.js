
import { describe, it, expect, vi, beforeEach } from "vitest";

import {
  updateDeliveryStatus,
} from "../src/repositories/deliveryRepository";

const reservation = {
  PK: "RESERVATION#RES-TEST-001",
  SK: "METADATA",
  reservationId: "RES-TEST-001",
  bundleId: "BLK-TEST-001",
  requestId: "REQ-TEST-001",
  quantity: 5,
  status: "RESERVED",
  version: 1,
  volunteerId: "VOL-TEST-001",
};

const bundle = {
  PK: "BUNDLE#BLK-TEST-001",
  SK: "METADATA",
  version: 2,
  reservedQuantity: 5,
  deliveredQuantity: 0,
};

const request = {
  PK: "REQUEST#REQ-TEST-001",
  SK: "METADATA",
  version: 3,
  allocatedQuantity: 5,
  deliveredQuantity: 0,
};

const baseInput = {
  reservationId: "RES-TEST-001",
  nextStatus: "PICKED_UP",
  expectedVersion: 1,
  volunteerId: "VOL-TEST-001",
  idempotencyKey: "DELIVERY-TEST-001",
  timestamp: "2026-12-18T12:00:00.000Z",
};

function createMockClient(records = {}) {
  const state = { ...records };

  const send = vi.fn(async (command) => {
    const input = command.input;
    const commandName = command.constructor.name;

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

      return {};
    }

    if (commandName === "TransactWriteCommand") {
      return {};
    }

    throw new Error(`Unexpected command: ${commandName}`);
  });

  return { send, state };
}

describe("deliveryRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates RESERVED to PICKED_UP", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": reservation,
    });

    const result = await updateDeliveryStatus({
      ...baseInput,
      client,
    });

    expect(result.duplicate).toBe(false);
    expect(result.reservation.status).toBe("PICKED_UP");
    expect(result.reservation.version).toBe(2);

    const transactionCall = client.send.mock.calls.find(
      ([command]) => command.constructor.name === "TransactWriteCommand"
    );

    expect(transactionCall).toBeDefined();
  });

  it("updates PICKED_UP to IN_TRANSIT", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": {
        ...reservation,
        status: "PICKED_UP",
        version: 2,
      },
    });

    const result = await updateDeliveryStatus({
      ...baseInput,
      nextStatus: "IN_TRANSIT",
      expectedVersion: 2,
      client,
    });

    expect(result.reservation.status).toBe("IN_TRANSIT");
    expect(result.reservation.version).toBe(3);
  });

  it("updates IN_TRANSIT to DELIVERED without publishing test records", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": {
        ...reservation,
        status: "IN_TRANSIT",
        version: 3,
      },
      "BUNDLE#BLK-TEST-001": bundle,
      "REQUEST#REQ-TEST-001": request,
    });

    const result = await updateDeliveryStatus({
      ...baseInput,
      nextStatus: "DELIVERED",
      expectedVersion: 3,
      client,
    });

    expect(result.reservation.status).toBe("DELIVERED");
    expect(result.reservation.version).toBe(4);

    expect(result.reservation.deliveryReference).toMatch(
      /^DEL-2026-[A-F0-9]{8}$/
    );

    const transactionCall = client.send.mock.calls.find(
      ([command]) => command.constructor.name === "TransactWriteCommand"
    );

    expect(transactionCall[0].input.TransactItems).toHaveLength(5);
  });

  it("creates a public lookup record for a real delivery", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": {
        ...reservation,
        status: "IN_TRANSIT",
        version: 3,
        isTestData: false,
      },
      "BUNDLE#BLK-TEST-001": {
        ...bundle,
        isTestData: false,
      },
      "REQUEST#REQ-TEST-001": {
        ...request,
        isTestData: false,
      },
    });

    const result = await updateDeliveryStatus({
      ...baseInput,
      nextStatus: "DELIVERED",
      expectedVersion: 3,
      client,
    });

    expect(result.reservation.status).toBe("DELIVERED");

    const transactionCall = client.send.mock.calls.find(
      ([command]) => command.constructor.name === "TransactWriteCommand"
    );

    const items = transactionCall[0].input.TransactItems;

    expect(items).toHaveLength(6);

    const publicRecord = items[5].Put.Item;

    expect(publicRecord).toMatchObject({
      entityType: "PUBLIC_DELIVERY",
      status: "DELIVERED",
      quantity: 5,
    });

    expect(publicRecord.deliveryReference).toBe(
      result.reservation.deliveryReference
    );

    expect(publicRecord).not.toHaveProperty("volunteerId");
    expect(publicRecord).not.toHaveProperty("reservationId");
    expect(publicRecord).not.toHaveProperty("requestId");
    expect(publicRecord).not.toHaveProperty("bundleId");
  });

  it("rejects a volunteer who does not own the reservation", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": reservation,
    });

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        volunteerId: "VOL-OTHER-001",
        client,
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      message: "Volunteer does not own this reservation",
    });

    expect(
      client.send.mock.calls.some(
        ([command]) => command.constructor.name === "TransactWriteCommand"
      )
    ).toBe(false);
  });

  it("rejects a reservation without an assigned volunteer", async () => {
    const unassignedReservation = { ...reservation };
    delete unassignedReservation.volunteerId;

    const client = createMockClient({
      "RESERVATION#RES-TEST-001": unassignedReservation,
    });

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        client,
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      message: "Volunteer does not own this reservation",
    });

    expect(
      client.send.mock.calls.some(
        ([command]) => command.constructor.name === "TransactWriteCommand"
      )
    ).toBe(false);
  });

  it("rejects another volunteer replaying an existing idempotency key", async () => {
    const previousReservation = {
      ...reservation,
      status: "PICKED_UP",
      version: 2,
    };

    const client = createMockClient({
      "DELIVERY_IDEMPOTENCY#DELIVERY-TEST-001": {
        PK: "DELIVERY_IDEMPOTENCY#DELIVERY-TEST-001",
        SK: "METADATA",
        reservationId: "RES-TEST-001",
        nextStatus: "PICKED_UP",
        volunteerId: "VOL-TEST-001",
        transitionResult: {
          reservation: previousReservation,
        },
      },
    });

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        volunteerId: "VOL-OTHER-001",
        client,
      })
    ).rejects.toMatchObject({
      statusCode: 403,
    });

    expect(
      client.send.mock.calls.some(
        ([command]) => command.constructor.name === "TransactWriteCommand"
      )
    ).toBe(false);
  });

  it("allows the owning volunteer to replay their own idempotency key", async () => {
    const previousReservation = {
      ...reservation,
      status: "PICKED_UP",
      version: 2,
    };

    const client = createMockClient({
      "DELIVERY_IDEMPOTENCY#DELIVERY-TEST-001": {
        PK: "DELIVERY_IDEMPOTENCY#DELIVERY-TEST-001",
        SK: "METADATA",
        reservationId: "RES-TEST-001",
        nextStatus: "PICKED_UP",
        volunteerId: "VOL-TEST-001",
        transitionResult: {
          reservation: previousReservation,
        },
      },
    });

    const result = await updateDeliveryStatus({
      ...baseInput,
      client,
    });

    expect(result.duplicate).toBe(true);
    expect(result.reservation.status).toBe("PICKED_UP");

    expect(
      client.send.mock.calls.some(
        ([command]) => command.constructor.name === "TransactWriteCommand"
      )
    ).toBe(false);
  });

  it("rejects a missing reservation", async () => {
    const client = createMockClient();

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        client,
      })
    ).rejects.toThrow("Reservation not found");
  });

  it("rejects an invalid status transition", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": reservation,
    });

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        nextStatus: "DELIVERED",
        client,
      })
    ).rejects.toThrow("Invalid delivery status transition");
  });

  it("rejects a stale reservation version", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": reservation,
    });

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        expectedVersion: 5,
        client,
      })
    ).rejects.toThrow("Reservation version conflict");
  });

  it("rejects a missing volunteer identity", async () => {
    const client = createMockClient();

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        volunteerId: "",
        client,
      })
    ).rejects.toThrow("Volunteer identity is required");
  });

  it("rejects a missing idempotency key", async () => {
    const client = createMockClient();

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        idempotencyKey: "",
        client,
      })
    ).rejects.toThrow("Idempotency key is required");
  });

  it("rejects delivery when the bundle is missing", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": {
        ...reservation,
        status: "IN_TRANSIT",
        version: 3,
      },
      "REQUEST#REQ-TEST-001": request,
    });

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        nextStatus: "DELIVERED",
        expectedVersion: 3,
        client,
      })
    ).rejects.toThrow("Bundle or shelter request not found");
  });

  it("rejects delivery when the request is missing", async () => {
    const client = createMockClient({
      "RESERVATION#RES-TEST-001": {
        ...reservation,
        status: "IN_TRANSIT",
        version: 3,
      },
      "BUNDLE#BLK-TEST-001": bundle,
    });

    await expect(
      updateDeliveryStatus({
        ...baseInput,
        nextStatus: "DELIVERED",
        expectedVersion: 3,
        client,
      })
    ).rejects.toThrow("Bundle or shelter request not found");
  });

  it("initializes an older reservation without a version", async () => {
    const oldReservation = { ...reservation };
    delete oldReservation.version;

    const client = createMockClient({
      "RESERVATION#RES-TEST-001": oldReservation,
    });

    const result = await updateDeliveryStatus({
      ...baseInput,
      client,
    });

    expect(result.reservation.status).toBe("PICKED_UP");

    expect(
      client.send.mock.calls.some(
        ([command]) =>
          command.constructor.name === "UpdateCommand" &&
          command.input.UpdateExpression === "SET #version = :initialVersion"
      )
    ).toBe(true);
  });
});
