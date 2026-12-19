
import { describe, it, expect, vi } from "vitest";

import rerouteRepository from "../src/repositories/rerouteRepository.js";

const { rerouteReservation } = rerouteRepository;

const reservation = {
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
};

const sourceRequest = {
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

const targetRequest = {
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

const transitionResult = {
  rerouteQuantity: 4,
  isFullReroute: false,
  originalReservation: {
    reservationId: "RES-TEST-001",
    quantity: 6,
    requestId: "REQ-SOURCE-001",
  },
  reroutedReservation: {
    reservationId: "RES-CHILD-001",
    quantity: 4,
    requestId: "REQ-TARGET-001",
  },
};

const existingRerouteRecord = {
  reservationId: "RES-TEST-001",
  volunteerId: "VOL-TEST-001",
  transitionResult,
};

const input = {
  tableName: "BlanketRun",
  reservationId: "RES-TEST-001",
  targetRequestId: "REQ-TARGET-001",
  rerouteQuantity: 4,
  volunteerId: "VOL-TEST-001",
  expectedVersion: 3,
  idempotencyKey: "REROUTE-TEST-001",
  timestamp: "2026-12-19T12:00:00.000Z",
};

function createClient({
  idempotencyRecord,
  reservationRecord = reservation,
  sourceRecord = sourceRequest,
  targetRecord = targetRequest,
  transactionError,
} = {}) {
  return {
    send: vi.fn()
      .mockResolvedValueOnce({ Item: idempotencyRecord })
      .mockResolvedValueOnce({ Item: reservationRecord })
      .mockResolvedValueOnce({ Item: sourceRecord })
      .mockResolvedValueOnce({ Item: targetRecord })
      .mockImplementationOnce(() => {
        if (transactionError) {
          return Promise.reject(transactionError);
        }

        return Promise.resolve({});
      }),
  };
}

describe("rerouteReservation", () => {
  it("successfully performs a partial reroute", async () => {
    const client = createClient();

    const result = await rerouteReservation({
      ...input,
      client,
    });

    expect(result.duplicate).toBe(false);
    expect(result.rerouteQuantity).toBe(4);
    expect(result.isFullReroute).toBe(false);

    expect(result.originalReservation.quantity).toBe(6);
    expect(result.reroutedReservation.quantity).toBe(4);

    expect(client.send).toHaveBeenCalledTimes(5);

    const transaction = client.send.mock.calls[4][0].input;

    expect(transaction.TransactItems).toHaveLength(6);
  });

  it("returns the existing result for a duplicate idempotency key", async () => {
    const client = {
      send: vi.fn().mockResolvedValueOnce({
        Item: existingRerouteRecord,
      }),
    };

    const result = await rerouteReservation({
      ...input,
      client,
    });

    expect(result.duplicate).toBe(true);
    expect(result.rerouteQuantity).toBe(4);
    expect(result.originalReservation.quantity).toBe(6);

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("rejects an idempotency key used by another reservation", async () => {
    const client = {
      send: vi.fn().mockResolvedValueOnce({
        Item: {
          ...existingRerouteRecord,
          reservationId: "RES-OTHER-001",
        },
      }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toMatchObject({
      message: "Idempotency key has already been used for another reroute",
      statusCode: 409,
    });

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("rejects an idempotency key used by another volunteer", async () => {
    const client = {
      send: vi.fn().mockResolvedValueOnce({
        Item: {
          ...existingRerouteRecord,
          volunteerId: "VOL-OTHER-001",
        },
      }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toMatchObject({
      message: "Idempotency key has already been used for another reroute",
      statusCode: 409,
    });

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("rejects a missing reservation", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({ Item: undefined }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toMatchObject({
      message: "Reservation not found",
      statusCode: 404,
    });

    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("rejects a volunteer who does not own the reservation", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({
          Item: {
            ...reservation,
            volunteerId: "VOL-OTHER-001",
          },
        }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toMatchObject({
      message: "Volunteer does not own this reservation",
      statusCode: 403,
    });

    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("rejects a reservation version mismatch", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({
          Item: {
            ...reservation,
            version: 4,
          },
        }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toMatchObject({
      message: "Reservation version mismatch",
      statusCode: 409,
    });

    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("rejects rerouting to the current shelter", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({ Item: reservation }),
    };

    await expect(
      rerouteReservation({
        ...input,
        targetRequestId: "REQ-SOURCE-001",
        client,
      })
    ).rejects.toMatchObject({
      message: "Destination must differ from the current shelter",
      statusCode: 400,
    });

    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("rejects a missing source request", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({ Item: reservation })
        .mockResolvedValueOnce({ Item: undefined }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toMatchObject({
      message: "Source shelter request not found",
      statusCode: 404,
    });

    expect(client.send).toHaveBeenCalledTimes(3);
  });

  it("rejects a missing destination request", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({ Item: reservation })
        .mockResolvedValueOnce({ Item: sourceRequest })
        .mockResolvedValueOnce({ Item: undefined }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toMatchObject({
      message: "Destination shelter request not found",
      statusCode: 404,
    });

    expect(client.send).toHaveBeenCalledTimes(4);
  });

  it("rejects a missing reservation ID without database calls", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      rerouteReservation({
        ...input,
        reservationId: "",
        client,
      })
    ).rejects.toThrow("Reservation ID is required");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects a missing destination request ID", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      rerouteReservation({
        ...input,
        targetRequestId: "",
        client,
      })
    ).rejects.toThrow("Destination shelter request ID is required");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects a missing volunteer ID", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      rerouteReservation({
        ...input,
        volunteerId: "",
        client,
      })
    ).rejects.toThrow("Volunteer ID is required");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects a missing idempotency key", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      rerouteReservation({
        ...input,
        idempotencyKey: "",
        client,
      })
    ).rejects.toThrow("Idempotency key is required");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects an invalid reroute quantity", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      rerouteReservation({
        ...input,
        rerouteQuantity: 0,
        client,
      })
    ).rejects.toThrow("Invalid reroute quantity");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects an invalid expected version", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      rerouteReservation({
        ...input,
        expectedVersion: 0,
        client,
      })
    ).rejects.toThrow("Invalid reservation version");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("returns a conflict if another reroute changes the reservation", async () => {
    const transactionError = new Error("Transaction cancelled");

    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({ Item: reservation })
        .mockResolvedValueOnce({ Item: sourceRequest })
        .mockResolvedValueOnce({ Item: targetRequest })
        .mockRejectedValueOnce(transactionError)
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({
          Item: {
            ...reservation,
            version: 4,
          },
        }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toMatchObject({
      message: "Reservation was modified by another operation. Refresh and retry.",
      statusCode: 409,
    });

    expect(client.send).toHaveBeenCalledTimes(7);
  });

  it("returns the original transaction error when no concurrent update occurred", async () => {
    const transactionError = new Error("Transaction failed");

    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({ Item: reservation })
        .mockResolvedValueOnce({ Item: sourceRequest })
        .mockResolvedValueOnce({ Item: targetRequest })
        .mockRejectedValueOnce(transactionError)
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({ Item: reservation }),
    };

    await expect(
      rerouteReservation({
        ...input,
        client,
      })
    ).rejects.toThrow("Transaction failed");

    expect(client.send).toHaveBeenCalledTimes(7);
  });
});
