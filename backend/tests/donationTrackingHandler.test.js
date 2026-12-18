
import { describe, it, expect, vi } from "vitest";

import trackingHandlerModule from "../src/handlers/donationTrackingHandler.js";

const { createDonationTrackingHandler } = trackingHandlerModule;

describe("donationTrackingHandler", () => {
  const validDonationId = "DON-2026-A1B2C3D4";

  const safeDonation = {
    donationId: validDonationId,
    organizationName: "Green Valley Society",
    organizationType: "RESIDENTIAL_SOCIETY",
    estimatedQuantity: 25,
    verifiedQuantity: 0,
    blanketCondition: "GENTLY_USED",
    preferredPickupDate: null,
    status: "SUBMITTED",
    submittedAt: "2026-12-18T10:00:00.000Z",
    lastUpdatedAt: "2026-12-18T10:00:00.000Z",
  };

  it("returns 400 when donation ID is missing", async () => {
    const finder = vi.fn();

    const handler = createDonationTrackingHandler(finder);

    const result = await handler({
      pathParameters: {},
    });

    expect(result.statusCode).toBe(400);
    expect(finder).not.toHaveBeenCalled();
  });

  it("returns 400 when donation ID is invalid", async () => {
    const finder = vi.fn();

    const handler = createDonationTrackingHandler(finder);

    const result = await handler({
      pathParameters: {
        donationId: "INVALID-ID",
      },
    });

    expect(result.statusCode).toBe(400);
    expect(finder).not.toHaveBeenCalled();
  });

  it("returns 404 when donation does not exist", async () => {
    const finder = vi.fn().mockResolvedValue(null);

    const handler = createDonationTrackingHandler(finder);

    const result = await handler({
      pathParameters: {
        donationId: validDonationId,
      },
    });

    expect(result.statusCode).toBe(404);
    expect(JSON.parse(result.body).message).toBe(
      "Donation record not found."
    );
  });

  it("returns donation details when the record exists", async () => {
    const finder = vi.fn().mockResolvedValue(safeDonation);

    const handler = createDonationTrackingHandler(finder);

    const result = await handler({
      pathParameters: {
        donationId: validDonationId,
      },
    });

    const body = JSON.parse(result.body);

    expect(result.statusCode).toBe(200);
    expect(body.donation.donationId).toBe(validDonationId);
    expect(body.donation.organizationName).toBe(
      "Green Valley Society"
    );
    expect(body.donation.status).toBe("SUBMITTED");

    expect(finder).toHaveBeenCalledWith({
      donationId: validDonationId,
    });
  });

  it("never exposes private administrator or contact details", async () => {
    const finder = vi.fn().mockResolvedValue(safeDonation);

    const handler = createDonationTrackingHandler(finder);

    const result = await handler({
      pathParameters: {
        donationId: validDonationId,
      },
    });

    const responseBody = JSON.parse(result.body);

    const privateFields = [
      "administratorName",
      "designation",
      "contactNumber",
      "email",
      "address",
    ];

    for (const field of privateFields) {
      expect(responseBody.donation).not.toHaveProperty(field);
    }
  });

  it("returns 500 when the repository operation fails", async () => {
    const finder = vi.fn().mockRejectedValue(
      new Error("Database connection failed")
    );

    const handler = createDonationTrackingHandler(finder);

    const result = await handler({
      pathParameters: {
        donationId: validDonationId,
      },
    });

    expect(result.statusCode).toBe(500);
    expect(JSON.parse(result.body).message).toBe(
      "Unable to retrieve donation details."
    );
  });
});
