import { describe, it, expect, vi } from "vitest";

const {
  donationStatusHandler,
} = require("../src/handlers/donationStatusHandler");

describe("donationStatusHandler", () => {
  const validClaims = {
    sub: "admin-user-001",
    "custom:role": "ADMIN",
  };

  const baseEvent = {
    pathParameters: {
      donationId: "DON-2026-020BCA28",
    },
    body: JSON.stringify({
      newStatus: "CONTACTED",
      expectedVersion: 1,
    }),
    requestContext: {
      authorizer: {
        claims: validClaims,
      },
    },
  };

  it("updates donation status for an authorized administrator", async () => {
    const updateStatus = vi.fn().mockResolvedValue({
      donationId: "DON-2026-020BCA28",
      status: "CONTACTED",
      version: 2,
    });

    const response = await donationStatusHandler(baseEvent, {
      updateStatus,
    });

    expect(response.statusCode).toBe(200);
    expect(updateStatus).toHaveBeenCalledWith({
      donationId: "DON-2026-020BCA28",
      newStatus: "CONTACTED",
      expectedVersion: 1,
    });
  });

  it("rejects requests without authenticated claims", async () => {
    const updateStatus = vi.fn();

    const response = await donationStatusHandler(
      { ...baseEvent, requestContext: {} },
      { updateStatus }
    );

    expect(response.statusCode).toBe(403);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("rejects non-admin users", async () => {
    const updateStatus = vi.fn();

    const response = await donationStatusHandler(
      {
        ...baseEvent,
        requestContext: {
          authorizer: {
            claims: {
              sub: "normal-user",
              "custom:role": "VOLUNTEER",
            },
          },
        },
      },
      { updateStatus }
    );

    expect(response.statusCode).toBe(403);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON", async () => {
    const response = await donationStatusHandler(
      { ...baseEvent, body: "invalid-json" },
      { updateStatus: vi.fn() }
    );

    expect(response.statusCode).toBe(400);
  });

  it("returns 400 for an invalid status transition", async () => {
    const updateStatus = vi.fn().mockRejectedValue(
      new Error("Invalid status transition: SUBMITTED to COLLECTED.")
    );

    const response = await donationStatusHandler(baseEvent, {
      updateStatus,
    });

    expect(response.statusCode).toBe(400);
  });

  it("returns 409 when the donation version is stale", async () => {
    const updateStatus = vi.fn().mockRejectedValue(
      new Error("Donation was modified. Refresh and try again.")
    );

    const response = await donationStatusHandler(baseEvent, {
      updateStatus,
    });

    expect(response.statusCode).toBe(409);
  });

  it("returns 404 when the donation does not exist", async () => {
    const updateStatus = vi.fn().mockRejectedValue(
      new Error("Donation not found.")
    );

    const response = await donationStatusHandler(baseEvent, {
      updateStatus,
    });

    expect(response.statusCode).toBe(404);
  });

  it("does not expose internal errors", async () => {
    const updateStatus = vi.fn().mockRejectedValue(
      new Error("Internal database credentials failure")
    );

    const response = await donationStatusHandler(baseEvent, {
      updateStatus,
    });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("credentials");
  });
});