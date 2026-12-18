
import { describe, it, expect, vi } from "vitest";

import reservationRepository from "../src/repositories/reservationRepository.js";

const { createReservation } = reservationRepository;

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
