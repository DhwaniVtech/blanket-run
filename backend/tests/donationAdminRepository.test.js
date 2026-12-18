import { describe, it, expect, vi, beforeEach } from "vitest";

const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const {
  getDonationForAdmin,
} = require("../src/repositories/donationAdminRepository");

describe("donationAdminRepository", () => {
  let client;

  const donationId = "DON-2026-020BCA28";

  const donationRecord = {
    PK: `DONATION#${donationId}`,
    SK: "METADATA",
    entityType: "DONATION",
    donationId,
    organizationName: "Green Valley Society",
    organizationType: "RESIDENTIAL_SOCIETY",
    administratorName: "Test Administrator",
    designation: "Society Secretary",
    contactNumber: "9999999999",
    email: "admin@example.com",
    address: "Test Society, Jaipur",
    estimatedQuantity: 50,
    verifiedQuantity: 0,
    blanketCondition: "NEW",
    preferredPickupDate: null,
    additionalInformation: "Test donation",
    status: "SUBMITTED",
    version: 1,
    isTestData: true,
    createdAt: "2026-12-18T09:48:09.721Z",
    updatedAt: "2026-12-18T09:48:09.721Z",
  };

  beforeEach(() => {
    client = {
      send: vi.fn(),
    };
  });

  it("retrieves a donation using its ID", async () => {
    client.send.mockResolvedValueOnce({
      Item: donationRecord,
    });

    const result = await getDonationForAdmin({
      donationId,
      client,
    });

    expect(result.donationId).toBe(donationId);
    expect(result.organizationName).toBe("Green Valley Society");
  });

  it("includes private administrator contact information", async () => {
    client.send.mockResolvedValueOnce({
      Item: donationRecord,
    });

    const result = await getDonationForAdmin({
      donationId,
      client,
    });

    expect(result.administratorName).toBe("Test Administrator");
    expect(result.contactNumber).toBe("9999999999");
    expect(result.email).toBe("admin@example.com");
    expect(result.address).toBe("Test Society, Jaipur");
  });

  it("returns donation quantity and verification details", async () => {
    client.send.mockResolvedValueOnce({
      Item: donationRecord,
    });

    const result = await getDonationForAdmin({
      donationId,
      client,
    });

    expect(result.estimatedQuantity).toBe(50);
    expect(result.verifiedQuantity).toBe(0);
    expect(result.blanketCondition).toBe("NEW");
  });

  it("returns donation status and version", async () => {
    client.send.mockResolvedValueOnce({
      Item: donationRecord,
    });

    const result = await getDonationForAdmin({
      donationId,
      client,
    });

    expect(result.status).toBe("SUBMITTED");
    expect(result.version).toBe(1);
  });

  it("returns null when donation does not exist", async () => {
    client.send.mockResolvedValueOnce({});

    const result = await getDonationForAdmin({
      donationId,
      client,
    });

    expect(result).toBeNull();
  });

  it("rejects an invalid donation ID", async () => {
    await expect(
      getDonationForAdmin({
        donationId: "INVALID-ID",
        client,
      })
    ).rejects.toThrow("Invalid donation ID.");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("uses strongly consistent reads", async () => {
    client.send.mockResolvedValueOnce({
      Item: donationRecord,
    });

    await getDonationForAdmin({
      donationId,
      client,
    });

    const command = client.send.mock.calls[0][0];

    expect(command).toBeInstanceOf(GetCommand);
    expect(command.input.ConsistentRead).toBe(true);
  });

  it("does not return internal database fields", async () => {
    client.send.mockResolvedValueOnce({
      Item: donationRecord,
    });

    const result = await getDonationForAdmin({
      donationId,
      client,
    });

    expect(result.PK).toBeUndefined();
    expect(result.SK).toBeUndefined();
    expect(result.entityType).toBeUndefined();
    expect(result.isTestData).toBeUndefined();
  });
});