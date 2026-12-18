import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  GetCommand,
  UpdateCommand,
} = require("@aws-sdk/lib-dynamodb");

const {
  updateDonationStatus,
} = require("../src/repositories/donationStatusRepository");

describe("donationStatusRepository", () => {
  let client;

  const donationId = "DON-2026-020BCA28";

  const existingDonation = {
    PK: `DONATION#${donationId}`,
    SK: "METADATA",
    donationId,
    status: "SUBMITTED",
    version: 1,
  };

  beforeEach(() => {
    client = {
      send: vi.fn(),
    };
  });

  it("moves SUBMITTED to CONTACTED", async () => {
    client.send
      .mockResolvedValueOnce({ Item: existingDonation })
      .mockResolvedValueOnce({
        Attributes: {
          status: "CONTACTED",
          version: 2,
          updatedAt: "2026-12-18T10:00:00.000Z",
        },
      });

    const result = await updateDonationStatus({
      donationId,
      newStatus: "CONTACTED",
      expectedVersion: 1,
      client,
    });

    expect(result.status).toBe("CONTACTED");
    expect(result.version).toBe(2);
    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("moves CONTACTED to PICKUP_SCHEDULED", async () => {
    client.send
      .mockResolvedValueOnce({
        Item: { ...existingDonation, status: "CONTACTED", version: 2 },
      })
      .mockResolvedValueOnce({
        Attributes: {
          status: "PICKUP_SCHEDULED",
          version: 3,
          updatedAt: "2026-12-18T10:00:00.000Z",
        },
      });

    const result = await updateDonationStatus({
      donationId,
      newStatus: "PICKUP_SCHEDULED",
      expectedVersion: 2,
      client,
    });

    expect(result.status).toBe("PICKUP_SCHEDULED");
    expect(result.version).toBe(3);
  });

  it("rejects an invalid donation ID", async () => {
    await expect(
      updateDonationStatus({
        donationId: "INVALID-ID",
        newStatus: "CONTACTED",
        expectedVersion: 1,
        client,
      })
    ).rejects.toThrow("Invalid donation ID.");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects an invalid expected version", async () => {
    await expect(
      updateDonationStatus({
        donationId,
        newStatus: "CONTACTED",
        expectedVersion: 0,
        client,
      })
    ).rejects.toThrow("Invalid expected version.");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects a missing donation", async () => {
    client.send.mockResolvedValueOnce({});

    await expect(
      updateDonationStatus({
        donationId,
        newStatus: "CONTACTED",
        expectedVersion: 1,
        client,
      })
    ).rejects.toThrow("Donation not found.");
  });

  it("rejects a stale version", async () => {
    client.send.mockResolvedValueOnce({
      Item: { ...existingDonation, version: 2 },
    });

    await expect(
      updateDonationStatus({
        donationId,
        newStatus: "CONTACTED",
        expectedVersion: 1,
        client,
      })
    ).rejects.toThrow("Donation was modified. Refresh and try again.");
  });

  it("rejects skipping a workflow stage", async () => {
    client.send.mockResolvedValueOnce({ Item: existingDonation });

    await expect(
      updateDonationStatus({
        donationId,
        newStatus: "PICKUP_SCHEDULED",
        expectedVersion: 1,
        client,
      })
    ).rejects.toThrow(
      "Invalid status transition: SUBMITTED to PICKUP_SCHEDULED."
    );

    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("does not allow changing a COLLECTED donation", async () => {
    client.send.mockResolvedValueOnce({
      Item: { ...existingDonation, status: "COLLECTED", version: 3 },
    });

    await expect(
      updateDonationStatus({
        donationId,
        newStatus: "CONTACTED",
        expectedVersion: 3,
        client,
      })
    ).rejects.toThrow(
      "Invalid status transition: COLLECTED to CONTACTED."
    );
  });

  it("uses conditional updates for concurrency protection", async () => {
    client.send
      .mockResolvedValueOnce({ Item: existingDonation })
      .mockResolvedValueOnce({
        Attributes: {
          status: "CONTACTED",
          version: 2,
          updatedAt: "2026-12-18T10:00:00.000Z",
        },
      });

    await updateDonationStatus({
      donationId,
      newStatus: "CONTACTED",
      expectedVersion: 1,
      client,
    });

    const updateCommand = client.send.mock.calls[1][0];

    expect(updateCommand).toBeInstanceOf(UpdateCommand);
    expect(updateCommand.input.ConditionExpression).toContain(
      "#status = :currentStatus"
    );
    expect(updateCommand.input.ConditionExpression).toContain(
      "#version = :expectedVersion"
    );
  });

  it("uses strongly consistent reads", async () => {
    client.send
      .mockResolvedValueOnce({ Item: existingDonation })
      .mockResolvedValueOnce({
        Attributes: {
          status: "CONTACTED",
          version: 2,
          updatedAt: "2026-12-18T10:00:00.000Z",
        },
      });

    await updateDonationStatus({
      donationId,
      newStatus: "CONTACTED",
      expectedVersion: 1,
      client,
    });

    const getCommand = client.send.mock.calls[0][0];

    expect(getCommand).toBeInstanceOf(GetCommand);
    expect(getCommand.input.ConsistentRead).toBe(true);
  });
});