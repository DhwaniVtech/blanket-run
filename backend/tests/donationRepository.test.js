
import {
  describe,
  it,
  expect,
  vi,
} from "vitest";

import donationRepository from "../src/repositories/donationRepository.js";

const { createDonation } = donationRepository;

describe("donationRepository", () => {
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
    preferredPickupDate: null,
    additionalInformation: "Pickup available on weekends.",
  };

  it("creates a donation record in DynamoDB", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({}),
    };

    const result = await createDonation({
      ...validDonation,
      client,
      tableName: "BlanketRun",
    });

    expect(client.send).toHaveBeenCalledTimes(1);

    const command = client.send.mock.calls[0][0];
    const item = command.input.Item;

    expect(item.PK).toBe(`DONATION#${result.donationId}`);
    expect(item.SK).toBe("METADATA");
    expect(item.entityType).toBe("DONATION");
    expect(item.organizationName).toBe(validDonation.organizationName);
    expect(item.contactNumber).toBe(validDonation.contactNumber);
    expect(item.email).toBe(validDonation.email);
    expect(item.estimatedQuantity).toBe(50);
    expect(item.verifiedQuantity).toBe(0);
    expect(item.status).toBe("SUBMITTED");
    expect(item.version).toBe(1);
  });

  it("generates a correctly formatted unique donation ID", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({}),
    };

    const result = await createDonation({
      ...validDonation,
      client,
    });

    expect(result.donationId).toMatch(
      /^DON-\d{4}-[A-F0-9]{8}$/
    );
  });

  it("returns confirmation without private administrator details", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({}),
    };

    const result = await createDonation({
      ...validDonation,
      client,
    });

    expect(result).toHaveProperty("donationId");
    expect(result).toHaveProperty("organizationName");
    expect(result).toHaveProperty("estimatedQuantity");
    expect(result).toHaveProperty("status");
    expect(result).toHaveProperty("submittedAt");

    expect(result).not.toHaveProperty("administratorName");
    expect(result).not.toHaveProperty("designation");
    expect(result).not.toHaveProperty("contactNumber");
    expect(result).not.toHaveProperty("email");
    expect(result).not.toHaveProperty("address");
  });

  it("uses a conditional write to prevent overwriting an existing donation", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({}),
    };

    await createDonation({
      ...validDonation,
      client,
    });

    const command = client.send.mock.calls[0][0];

    expect(command.input.ConditionExpression).toBe(
      "attribute_not_exists(PK) AND attribute_not_exists(SK)"
    );
  });

  it("propagates DynamoDB errors", async () => {
    const client = {
      send: vi.fn().mockRejectedValue(
        new Error("DynamoDB unavailable")
      ),
    };

    await expect(
      createDonation({
        ...validDonation,
        client,
      })
    ).rejects.toThrow("DynamoDB unavailable");
  });
});
