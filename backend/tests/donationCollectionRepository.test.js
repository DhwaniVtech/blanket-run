
import { describe, it, expect, vi } from "vitest";

import collectionModule from "../src/repositories/donationCollectionRepository.js";

const { collectDonation } = collectionModule;

const donationId = "DON-2026-020BCA28";

function createDonation(overrides = {}) {
  return {
    PK: `DONATION#${donationId}`,
    SK: "METADATA",
    entityType: "DONATION",
    donationId,
    organizationName: "Green Valley Society",
    estimatedQuantity: 50,
    verifiedQuantity: 0,
    status: "PICKUP_SCHEDULED",
    version: 2,
    isTestData: true,
    ...overrides,
  };
}

function createMockClient(donation) {
  return {
    send: vi.fn().mockImplementation(async (command) => {
      if (command.constructor.name === "GetCommand") {
        return { Item: donation };
      }

      if (command.constructor.name === "TransactWriteCommand") {
        return {};
      }

      throw new Error("Unexpected DynamoDB command");
    }),
  };
}

describe("donationCollectionRepository", () => {
  it("rejects an invalid donation ID", async () => {
    const client = createMockClient(createDonation());

    await expect(
      collectDonation({
        donationId: "INVALID-ID",
        verifiedQuantity: 25,
        client,
      })
    ).rejects.toThrow("Invalid donation ID.");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects zero or invalid verified quantities", async () => {
    const client = createMockClient(createDonation());

    await expect(
      collectDonation({
        donationId,
        verifiedQuantity: 0,
        client,
      })
    ).rejects.toThrow("Verified quantity must be a positive whole number.");

    await expect(
      collectDonation({
        donationId,
        verifiedQuantity: 2.5,
        client,
      })
    ).rejects.toThrow("Verified quantity must be a positive whole number.");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects a donation that does not exist", async () => {
    const client = createMockClient(undefined);

    await expect(
      collectDonation({
        donationId,
        verifiedQuantity: 25,
        client,
      })
    ).rejects.toThrow("Donation not found.");

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("rejects donations that are not scheduled for pickup", async () => {
    const client = createMockClient(
      createDonation({ status: "SUBMITTED" })
    );

    await expect(
      collectDonation({
        donationId,
        verifiedQuantity: 25,
        client,
      })
    ).rejects.toThrow(
      "Donation must have PICKUP_SCHEDULED status before collection."
    );

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("rejects an invalid donation version", async () => {
    const client = createMockClient(
      createDonation({ version: 0 })
    );

    await expect(
      collectDonation({
        donationId,
        verifiedQuantity: 25,
        client,
      })
    ).rejects.toThrow("Donation has an invalid version.");

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("creates inventory and updates donation in one transaction", async () => {
    const client = createMockClient(createDonation());

    const result = await collectDonation({
      donationId,
      verifiedQuantity: 30,
      client,
    });

    expect(result.donationId).toBe(donationId);
    expect(result.verifiedQuantity).toBe(30);
    expect(result.status).toBe("COLLECTED");
    expect(result.duplicate).toBe(false);
    expect(result.bundleId).toMatch(/^BLK-2026-[A-F0-9]{8}$/);

    expect(client.send).toHaveBeenCalledTimes(2);

    const transactionCommand = client.send.mock.calls[1][0];
    const transaction = transactionCommand.input;

    expect(transaction.TransactItems).toHaveLength(2);

    const donationUpdate = transaction.TransactItems[0].Update;
    const bundlePut = transaction.TransactItems[1].Put;

    expect(donationUpdate.Key.PK).toBe(`DONATION#${donationId}`);
    expect(donationUpdate.ConditionExpression).toContain(
      "#status = :scheduled"
    );

    expect(bundlePut.Item.bundleId).toBe(result.bundleId);
    expect(bundlePut.Item.donationId).toBe(donationId);
    expect(bundlePut.Item.totalQuantity).toBe(30);
    expect(bundlePut.Item.availableQuantity).toBe(30);
    expect(bundlePut.Item.reservedQuantity).toBe(0);
    expect(bundlePut.Item.deliveredQuantity).toBe(0);
    expect(bundlePut.Item.version).toBe(1);
    expect(bundlePut.Item.status).toBe("AVAILABLE");
    expect(bundlePut.Item.isTestData).toBe(true);
  });

  it("returns the existing bundle for a repeated collection with the same quantity", async () => {
    const client = createMockClient(
      createDonation({
        status: "COLLECTED",
        verifiedQuantity: 30,
        inventoryBundleId: "BLK-2026-1234ABCD",
      })
    );

    const result = await collectDonation({
      donationId,
      verifiedQuantity: 30,
      client,
    });

    expect(result).toEqual({
      donationId,
      bundleId: "BLK-2026-1234ABCD",
      verifiedQuantity: 30,
      status: "COLLECTED",
      duplicate: true,
    });

    // Only the read should happen. No second transaction.
    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("rejects a repeated collection with a different quantity", async () => {
    const client = createMockClient(
      createDonation({
        status: "COLLECTED",
        verifiedQuantity: 30,
        inventoryBundleId: "BLK-2026-1234ABCD",
      })
    );

    await expect(
      collectDonation({
        donationId,
        verifiedQuantity: 25,
        client,
      })
    ).rejects.toThrow(
      "Donation was already collected with a different verified quantity."
    );

    expect(client.send).toHaveBeenCalledTimes(1);
  });
});
