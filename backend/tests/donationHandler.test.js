
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
} from "vitest";

import donationHandlerModule from "../src/handlers/donationHandler.js";

const { createDonationHandler } = donationHandlerModule;

describe("donationHandler", () => {
  let createDonation;
  let handler;

  const validDonation = {
    organizationName: "Green Valley Society",
    organizationType: "RESIDENTIAL_SOCIETY",
    administratorName: "Rahul Sharma",
    designation: "Secretary",
    contactNumber: "+919876543210",
    email: "rahul@example.com",
    address: "Jaipur, Rajasthan",
    estimatedQuantity: 50,
    blanketCondition: "NEW",
  };

  beforeEach(() => {
    createDonation = vi.fn().mockResolvedValue({
      donationId: "DON-2026-AB12CD34",
      organizationName: "Green Valley Society",
      estimatedQuantity: 50,
      status: "SUBMITTED",
      submittedAt: "2026-12-18T10:00:00.000Z",
    });

    handler = createDonationHandler(createDonation);
  });

  it("rejects invalid JSON", async () => {
    const result = await handler({ body: "invalid-json" });

    expect(result.statusCode).toBe(400);
    expect(createDonation).not.toHaveBeenCalled();
  });

  it("rejects a non-object request body", async () => {
    const result = await handler({ body: "null" });

    expect(result.statusCode).toBe(400);
    expect(createDonation).not.toHaveBeenCalled();
  });

  it("rejects missing required fields", async () => {
    const result = await handler({
      body: JSON.stringify({
        organizationName: "Green Valley Society",
      }),
    });

    expect(result.statusCode).toBe(400);
    expect(createDonation).not.toHaveBeenCalled();
  });

  it("rejects an invalid email", async () => {
    const result = await handler({
      body: JSON.stringify({
        ...validDonation,
        email: "invalid-email",
      }),
    });

    expect(result.statusCode).toBe(400);
    expect(createDonation).not.toHaveBeenCalled();
  });

  it("rejects invalid donation quantities", async () => {
    for (const quantity of [-5, 0, 2.5]) {
      const result = await handler({
        body: JSON.stringify({
          ...validDonation,
          estimatedQuantity: quantity,
        }),
      });

      expect(result.statusCode).toBe(400);
    }

    expect(createDonation).not.toHaveBeenCalled();
  });

  it("creates a valid donation successfully", async () => {
    const result = await handler({
      body: JSON.stringify(validDonation),
    });

    expect(result.statusCode).toBe(201);

    const responseBody = JSON.parse(result.body);

    expect(responseBody.donation.donationId)
      .toBe("DON-2026-AB12CD34");

    expect(responseBody.donation.status).toBe("SUBMITTED");
    expect(createDonation).toHaveBeenCalledTimes(1);
  });

  it("does not expose administrator contact details", async () => {
    const result = await handler({
      body: JSON.stringify(validDonation),
    });

    const responseBody = JSON.parse(result.body);

    expect(responseBody.donation).not.toHaveProperty("contactNumber");
    expect(responseBody.donation).not.toHaveProperty("email");
    expect(responseBody.donation).not.toHaveProperty("address");
    expect(responseBody.donation).not.toHaveProperty("administratorName");
  });

  it("rejects invalid blanket conditions", async () => {
    const result = await handler({
      body: JSON.stringify({
        ...validDonation,
        blanketCondition: "DAMAGED",
      }),
    });

    expect(result.statusCode).toBe(400);
    expect(createDonation).not.toHaveBeenCalled();
  });
});
