import { describe, it, expect, vi } from "vitest";

const {
  inventoryHandler,
} = require("../src/handlers/inventoryHandler");

describe("inventoryHandler", () => {
  it("returns inventory successfully", async () => {
    const getInventory = vi.fn().mockResolvedValue({
      bundleCount: 2,
      totalAvailable: 30,
      totalReserved: 5,
      totalDelivered: 10,
      bundles: [],
    });

    const response = await inventoryHandler({}, { getInventory });

    expect(response.statusCode).toBe(200);

    const body = JSON.parse(response.body);

    expect(body.inventory.totalAvailable).toBe(30);
    expect(body.inventory.bundleCount).toBe(2);
  });

  it("returns an empty inventory summary", async () => {
    const getInventory = vi.fn().mockResolvedValue({
      bundleCount: 0,
      totalAvailable: 0,
      totalReserved: 0,
      totalDelivered: 0,
      bundles: [],
    });

    const response = await inventoryHandler({}, { getInventory });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).inventory.totalAvailable).toBe(0);
  });

  it("returns a generic error when inventory retrieval fails", async () => {
    const getInventory = vi.fn().mockRejectedValue(
      new Error("Database credentials failure")
    );

    const response = await inventoryHandler({}, { getInventory });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("credentials");
  });

  it("sets the JSON response content type", async () => {
    const getInventory = vi.fn().mockResolvedValue({
      bundleCount: 0,
      totalAvailable: 0,
      totalReserved: 0,
      totalDelivered: 0,
      bundles: [],
    });

    const response = await inventoryHandler({}, { getInventory });

    expect(response.headers["Content-Type"]).toBe("application/json");
  });
});