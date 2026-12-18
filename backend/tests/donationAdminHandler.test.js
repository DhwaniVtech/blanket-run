import { describe, it, expect, vi } from "vitest";

const {
  donationAdminHandler,
} = require("../src/handlers/donationAdminHandler");

describe("donationAdminHandler", () => {
  const donationId = "DON-2026-020BCA28";

  const event = {
    pathParameters: { donationId },
    requestContext: {
      authorizer: {
        claims: {
          sub: "admin-user-001",
          "custom:role": "ADMIN",
        },
      },
    },
  };

  it("returns complete donation details to an administrator", async () => {
    const getDonation = vi.fn().mockResolvedValue({
      donationId,
      organizationName: "Green Valley Society",
      administratorName: "Test Administrator",
      contactNumber: "9999999999",
      email: "admin@example.com",
      status: "SUBMITTED",
    });

    const response = await donationAdminHandler(event, {
      getDonation,
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).donation.contactNumber)
      .toBe("9999999999");
    expect(getDonation).toHaveBeenCalledWith({ donationId });
  });

  it("rejects requests without authentication claims", async () => {
    const getDonation = vi.fn();

    const response = await donationAdminHandler(
      {
        ...event,
        requestContext: {},
      },
      { getDonation }
    );

    expect(response.statusCode).toBe(403);
    expect(getDonation).not.toHaveBeenCalled();
  });

  it("rejects non-admin users", async () => {
    const getDonation = vi.fn();

    const response = await donationAdminHandler(
      {
        ...event,
        requestContext: {
          authorizer: {
            claims: {
              sub: "volunteer-001",
              "custom:role": "VOLUNTEER",
            },
          },
        },
      },
      { getDonation }
    );

    expect(response.statusCode).toBe(403);
    expect(getDonation).not.toHaveBeenCalled();
  });

  it("returns 404 when donation does not exist", async () => {
    const response = await donationAdminHandler(event, {
      getDonation: vi.fn().mockResolvedValue(null),
    });

    expect(response.statusCode).toBe(404);
  });

  it("returns 400 for invalid donation ID", async () => {
    const response = await donationAdminHandler(
      {
        ...event,
        pathParameters: { donationId: "INVALID-ID" },
      },
      {
        getDonation: vi.fn().mockRejectedValue(
          new Error("Invalid donation ID.")
        ),
      }
    );

    expect(response.statusCode).toBe(400);
  });

  it("does not expose internal database errors", async () => {
    const response = await donationAdminHandler(event, {
      getDonation: vi.fn().mockRejectedValue(
        new Error("Database credentials failure")
      ),
    });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("credentials");
  });
});