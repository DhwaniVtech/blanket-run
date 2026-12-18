import { describe, it, expect, vi, beforeEach } from "vitest";

const { ScanCommand } = require("@aws-sdk/lib-dynamodb");

const {
  getAvailableInventory,
} = require("../src/repositories/inventoryRepository");

describe("inventoryRepository", () => {
  let client;

  beforeEach(() => {
    client = {
      send: vi.fn(),
    };
  });

  it("retrieves available inventory bundles", async () => {
    client.send.mockResolvedValueOnce({
      Items: [
        {
          bundleId: "BLK-2026-001",
          totalQuantity: 20,
          availableQuantity: 12,
          reservedQuantity: 8,
          deliveredQuantity: 0,
        },
      ],
    });

    const result = await getAvailableInventory({ client });

    expect(result.bundleCount).toBe(1);
    expect(result.totalAvailable).toBe(12);
    expect(result.totalReserved).toBe(8);
  });

  it("calculates inventory totals across multiple bundles", async () => {
    client.send.mockResolvedValueOnce({
      Items: [
        {
          bundleId: "BLK-001",
          availableQuantity: 10,
          reservedQuantity: 5,
          deliveredQuantity: 2,
        },
        {
          bundleId: "BLK-002",
          availableQuantity: 15,
          reservedQuantity: 3,
          deliveredQuantity: 4,
        },
      ],
    });

    const result = await getAvailableInventory({ client });

    expect(result.bundleCount).toBe(2);
    expect(result.totalAvailable).toBe(25);
    expect(result.totalReserved).toBe(8);
    expect(result.totalDelivered).toBe(6);
  });

  it("returns zero totals when no inventory is available", async () => {
    client.send.mockResolvedValueOnce({
      Items: [],
    });

    const result = await getAvailableInventory({ client });

    expect(result).toEqual({
      bundleCount: 0,
      totalAvailable: 0,
      totalReserved: 0,
      totalDelivered: 0,
      bundles: [],
    });
  });

  it("retrieves subsequent pages of inventory", async () => {
    const nextKey = {
      PK: "BUNDLE#NEXT",
      SK: "METADATA",
    };

    client.send
      .mockResolvedValueOnce({
        Items: [
          {
            bundleId: "BLK-001",
            availableQuantity: 10,
            reservedQuantity: 0,
            deliveredQuantity: 0,
          },
        ],
        LastEvaluatedKey: nextKey,
      })
      .mockResolvedValueOnce({
        Items: [
          {
            bundleId: "BLK-002",
            availableQuantity: 20,
            reservedQuantity: 0,
            deliveredQuantity: 0,
          },
        ],
      });

    const result = await getAvailableInventory({ client });

    expect(client.send).toHaveBeenCalledTimes(2);
    expect(result.bundleCount).toBe(2);
    expect(result.totalAvailable).toBe(30);

    const secondCommand = client.send.mock.calls[1][0];

    expect(secondCommand.input.ExclusiveStartKey).toEqual(nextKey);
  });

  it("uses a scan filter to exclude test records", async () => {
    client.send.mockResolvedValueOnce({
      Items: [],
    });

    await getAvailableInventory({ client });

    const command = client.send.mock.calls[0][0];

    expect(command).toBeInstanceOf(ScanCommand);
    expect(command.input.FilterExpression).toContain(
      "isTestData = :false"
    );
  });

  it("does not expose private donation details", async () => {
    client.send.mockResolvedValueOnce({
      Items: [
        {
          bundleId: "BLK-001",
          availableQuantity: 10,
          reservedQuantity: 0,
          deliveredQuantity: 0,
        },
      ],
    });

    const result = await getAvailableInventory({ client });

    expect(result.bundles[0].contactNumber).toBeUndefined();
    expect(result.bundles[0].email).toBeUndefined();
    expect(result.bundles[0].address).toBeUndefined();
  });
});