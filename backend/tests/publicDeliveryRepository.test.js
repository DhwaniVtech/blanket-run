
import { describe, it, expect, vi } from "vitest";

import {
  getPublicDelivery,
} from "../src/repositories/publicDeliveryRepository";

describe("publicDeliveryRepository", () => {
  it("returns an allowlisted public delivery record", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({
        Item: {
          PK: "PUBLIC_DELIVERY#DEL-2026-ABC12345",
          SK: "METADATA",
          entityType: "PUBLIC_DELIVERY",
          deliveryReference: "DEL-2026-ABC12345",
          status: "DELIVERED",
          quantity: 5,
          deliveredAt: "2026-12-18T12:00:00.000Z",
          volunteerId: "PRIVATE-VOLUNTEER",
          reservationId: "PRIVATE-RESERVATION",
        },
      }),
    };

    const result = await getPublicDelivery({
      deliveryReference: "DEL-2026-ABC12345",
      client,
    });

    expect(result).toEqual({
      deliveryReference: "DEL-2026-ABC12345",
      status: "DELIVERED",
      quantity: 5,
      deliveredAt: "2026-12-18T12:00:00.000Z",
    });

    expect(result).not.toHaveProperty("volunteerId");
    expect(result).not.toHaveProperty("reservationId");

    expect(client.send.mock.calls[0][0].input.Key).toEqual({
      PK: "PUBLIC_DELIVERY#DEL-2026-ABC12345",
      SK: "METADATA",
    });
  });

  it("returns null when no public record exists", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({}),
    };

    const result = await getPublicDelivery({
      deliveryReference: "DEL-2026-ABC12345",
      client,
    });

    expect(result).toBeNull();
  });

  it("rejects an invalid delivery reference", async () => {
    const client = {
      send: vi.fn(),
    };

    await expect(
      getPublicDelivery({
        deliveryReference: "NOT-A-VALID-REFERENCE",
        client,
      })
    ).rejects.toThrow("Invalid delivery reference");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("does not return malformed public records", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({
        Item: {
          entityType: "PUBLIC_DELIVERY",
          deliveryReference: "DEL-2026-ABC12345",
          status: "IN_TRANSIT",
          quantity: 5,
          deliveredAt: "2026-12-18T12:00:00.000Z",
        },
      }),
    };

    const result = await getPublicDelivery({
      deliveryReference: "DEL-2026-ABC12345",
      client,
    });

    expect(result).toBeNull();
  });
});
