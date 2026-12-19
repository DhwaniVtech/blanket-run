
import { describe, it, expect, vi } from "vitest";

import {
  createReservationClaimHandler,
} from "../src/handlers/reservationClaimHandler.js";

describe("reservationClaimHandler", () => {
  const reservation = {
    reservationId: "RES-001",
    status: "RESERVED",
    quantity: 10,
    version: 2,
    claimedAt: "2026-12-19T10:00:00.000Z",
  };

  const authenticatedEvent = {
    pathParameters: {
      reservationId: "RES-001",
    },
    requestContext: {
      authorizer: {
        jwt: {
          claims: {
            sub: "VOL-001",
            "custom:role": "VOLUNTEER",
          },
        },
      },
    },
  };

  function parseResponse(result) {
    return JSON.parse(result.body);
  }

  it("allows an authenticated volunteer to claim a reservation", async () => {
    const claim = vi.fn().mockResolvedValue({
      reservation: {
        ...reservation,
        volunteerId: "VOL-001",
      },
      duplicate: false,
    });

    const handler = createReservationClaimHandler({ claim });

    const result = await handler(authenticatedEvent);

    expect(result.statusCode).toBe(200);
    expect(parseResponse(result).message).toBe(
      "Reservation claimed successfully"
    );

    expect(claim).toHaveBeenCalledWith(
      expect.objectContaining({
        reservationId: "RES-001",
        volunteerId: "VOL-001",
      })
    );

    expect(parseResponse(result).reservation).not.toHaveProperty(
      "volunteerId"
    );
  });

  it("allows an authenticated admin to claim a reservation", async () => {
    const claim = vi.fn().mockResolvedValue({
      reservation,
      duplicate: false,
    });

    const handler = createReservationClaimHandler({ claim });

    const event = {
      ...authenticatedEvent,
      requestContext: {
        authorizer: {
          claims: {
            sub: "ADMIN-001",
            "custom:role": "ADMIN",
          },
        },
      },
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    expect(claim).toHaveBeenCalledWith(
      expect.objectContaining({
        volunteerId: "ADMIN-001",
      })
    );
  });

  it("rejects requests without authentication claims", async () => {
    const claim = vi.fn();
    const handler = createReservationClaimHandler({ claim });

    const result = await handler({
      pathParameters: {
        reservationId: "RES-001",
      },
      requestContext: {},
    });

    expect(result.statusCode).toBe(401);
    expect(parseResponse(result).message).toBe(
      "Authentication required"
    );
    expect(claim).not.toHaveBeenCalled();
  });

  it("rejects users without volunteer or admin permissions", async () => {
    const claim = vi.fn();
    const handler = createReservationClaimHandler({ claim });

    const event = {
      ...authenticatedEvent,
      requestContext: {
        authorizer: {
          jwt: {
            claims: {
              sub: "SHELTER-001",
              "custom:role": "SHELTER_MANAGER",
            },
          },
        },
      },
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(403);
    expect(parseResponse(result).message).toBe(
      "Insufficient permissions"
    );
    expect(claim).not.toHaveBeenCalled();
  });

  it("rejects authenticated users without an identity", async () => {
    const claim = vi.fn();
    const handler = createReservationClaimHandler({ claim });

    const event = {
      ...authenticatedEvent,
      requestContext: {
        authorizer: {
          jwt: {
            claims: {
              "custom:role": "VOLUNTEER",
            },
          },
        },
      },
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(401);
    expect(parseResponse(result).message).toBe(
      "Volunteer identity is missing"
    );
    expect(claim).not.toHaveBeenCalled();
  });

  it("rejects a missing reservation ID", async () => {
    const claim = vi.fn();
    const handler = createReservationClaimHandler({ claim });

    const event = {
      ...authenticatedEvent,
      pathParameters: {},
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    expect(parseResponse(result).message).toBe(
      "Reservation ID is required"
    );
    expect(claim).not.toHaveBeenCalled();
  });

  it("returns 409 when another volunteer has already claimed the reservation", async () => {
    const claim = vi.fn().mockRejectedValue(
      Object.assign(
        new Error("Reservation has already been claimed"),
        { statusCode: 409 }
      )
    );

    const handler = createReservationClaimHandler({ claim });

    const result = await handler(authenticatedEvent);

    expect(result.statusCode).toBe(409);
    expect(parseResponse(result).message).toBe(
      "Reservation has already been claimed"
    );
  });

  it("returns 404 when the reservation does not exist", async () => {
    const claim = vi.fn().mockRejectedValue(
      Object.assign(
        new Error("Reservation not found"),
        { statusCode: 404 }
      )
    );

    const handler = createReservationClaimHandler({ claim });

    const result = await handler(authenticatedEvent);

    expect(result.statusCode).toBe(404);
  });

  it("does not accept a client-supplied volunteer identity", async () => {
    const claim = vi.fn().mockResolvedValue({
      reservation,
      duplicate: false,
    });

    const handler = createReservationClaimHandler({ claim });

    const event = {
      ...authenticatedEvent,
      body: JSON.stringify({
        volunteerId: "VOL-999",
      }),
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    expect(claim).toHaveBeenCalledWith(
      expect.objectContaining({
        volunteerId: "VOL-001",
      })
    );
  });

  it("does not expose internal errors to clients", async () => {
    const claim = vi.fn().mockRejectedValue(
      new Error("Database connection credentials leaked")
    );

    const handler = createReservationClaimHandler({ claim });

    const result = await handler(authenticatedEvent);

    expect(result.statusCode).toBe(500);
    expect(parseResponse(result).message).toBe(
      "Internal server error"
    );
  });
});
