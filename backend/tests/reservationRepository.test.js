
import { describe, it, expect, vi } from "vitest";

import reservationRepository from "../src/repositories/reservationRepository.js";

const { createReservation, claimReservation } = reservationRepository;

describe("reservationRepository", () => {
  const input = {
    tableName: "BlanketRun",
    bundleId: "BLK-1001",
    requestId: "REQ-001",
    reservationId: "RES-001",
    idempotencyKey: "VOL-001-REQUEST-001",
    quantity: 10,
    bundleVersion: 1,
    requestVersion: 1,
    createdAt: "2026-12-18T10:00:00.000Z",
  };

  it("creates a reservation when the key is new", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockResolvedValueOnce({}),
    };

    const result = await createReservation({ ...input, client });

    expect(result.duplicate).toBe(false);
    expect(result.reservation.reservationId).toBe("RES-001");
    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("returns the existing reservation for a duplicate key", async () => {
    const existingReservation = {
      reservationId: "RES-001",
      quantity: 10,
      status: "RESERVED",
    };

    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({
          Item: { reservationId: "RES-001" },
        })
        .mockResolvedValueOnce({
          Item: existingReservation,
        }),
    };

    const result = await createReservation({ ...input, client });

    expect(result.duplicate).toBe(true);
    expect(result.reservation).toEqual(existingReservation);
    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("throws when the transaction fails and no duplicate exists", async () => {
    const transactionError = new Error("Transaction failed");

    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: undefined })
        .mockRejectedValueOnce(transactionError)
        .mockResolvedValueOnce({ Item: undefined }),
    };

    await expect(
      createReservation({ ...input, client })
    ).rejects.toThrow("Transaction failed");

    expect(client.send).toHaveBeenCalledTimes(3);
  });

  it("rejects a missing idempotency key", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      createReservation({
        ...input,
        idempotencyKey: "",
        client,
      })
    ).rejects.toThrow("Idempotency key is required");

    expect(client.send).not.toHaveBeenCalled();
  });
});

describe("claimReservation", () => {
  const reservation = {
    reservationId: "RES-001",
    bundleId: "BLK-1001",
    requestId: "REQ-001",
    quantity: 10,
    status: "RESERVED",
    version: 1,
  };

  const input = {
    tableName: "BlanketRun",
    reservationId: "RES-001",
    volunteerId: "VOL-001",
    claimedAt: "2026-12-19T10:00:00.000Z",
  };

  it("claims an available reservation", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: reservation })
        .mockResolvedValueOnce({}),
    };

    const result = await claimReservation({ ...input, client });

    expect(result.duplicate).toBe(false);
    expect(result.reservation.volunteerId).toBe("VOL-001");
    expect(result.reservation.version).toBe(2);
    expect(result.reservation.claimedAt).toBe(input.claimedAt);
    expect(client.send).toHaveBeenCalledTimes(2);

    const transaction = client.send.mock.calls[1][0].input;

    expect(transaction.TransactItems).toHaveLength(2);
    expect(
      transaction.TransactItems[0].Update.ConditionExpression
    ).toContain("attribute_not_exists(#volunteerId)");
  });

  it("rejects a reservation that does not exist", async () => {
    const client = {
      send: vi.fn().mockResolvedValueOnce({ Item: undefined }),
    };

    await expect(
      claimReservation({ ...input, client })
    ).rejects.toMatchObject({
      message: "Reservation not found",
      statusCode: 404,
    });

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("rejects an already claimed reservation", async () => {
    const client = {
      send: vi.fn().mockResolvedValueOnce({
        Item: {
          ...reservation,
          volunteerId: "VOL-002",
        },
      }),
    };

    await expect(
      claimReservation({ ...input, client })
    ).rejects.toMatchObject({
      message: "Reservation has already been claimed",
      statusCode: 409,
    });

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("rejects a reservation that is no longer RESERVED", async () => {
    const client = {
      send: vi.fn().mockResolvedValueOnce({
        Item: {
          ...reservation,
          status: "PICKED_UP",
        },
      }),
    };

    await expect(
      claimReservation({ ...input, client })
    ).rejects.toMatchObject({
      message: "Reservation is not available to claim",
      statusCode: 409,
    });

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("returns a conflict when another volunteer wins a concurrent claim", async () => {
    const client = {
      send: vi.fn()
        .mockResolvedValueOnce({ Item: reservation })
        .mockRejectedValueOnce(new Error("Transaction cancelled"))
        .mockResolvedValueOnce({
          Item: {
            ...reservation,
            volunteerId: "VOL-002",
          },
        }),
    };

    await expect(
      claimReservation({ ...input, client })
    ).rejects.toMatchObject({
      message: "Reservation has already been claimed",
      statusCode: 409,
    });

    expect(client.send).toHaveBeenCalledTimes(3);
  });

  it("rejects a missing volunteer ID", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      claimReservation({
        ...input,
        volunteerId: "",
        client,
      })
    ).rejects.toThrow("Volunteer ID is required");

    expect(client.send).not.toHaveBeenCalled();
  });
});
