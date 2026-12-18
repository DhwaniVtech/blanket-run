
import { describe, it, expect, vi } from "vitest";

import {
  createPublicDeliveryHandler,
} from "../src/handlers/publicDeliveryHandler";

describe("publicDeliveryHandler", () => {
  it("returns a public delivery record", async () => {
    const getDelivery = vi.fn().mockResolvedValue({
      deliveryReference: "DEL-2026-ABC12345",
      status: "DELIVERED",
      quantity: 5,
      deliveredAt: "2026-12-18T12:00:00.000Z",
    });

    const handler = createPublicDeliveryHandler({
      getDelivery,
    });

    const response = await handler({
      httpMethod: "GET",
      pathParameters: {
        deliveryReference: "DEL-2026-ABC12345",
      },
    });

    expect(response.statusCode).toBe(200);

    expect(JSON.parse(response.body)).toEqual({
      delivery: {
        deliveryReference: "DEL-2026-ABC12345",
        status: "DELIVERED",
        quantity: 5,
        deliveredAt: "2026-12-18T12:00:00.000Z",
      },
    });
  });

  it("returns 404 for an unknown delivery reference", async () => {
    const handler = createPublicDeliveryHandler({
      getDelivery: vi.fn().mockResolvedValue(null),
    });

    const response = await handler({
      httpMethod: "GET",
      pathParameters: {
        deliveryReference: "DEL-2026-ABC12345",
      },
    });

    expect(response.statusCode).toBe(404);
  });

  it("returns 400 when the reference is missing", async () => {
    const getDelivery = vi.fn();

    const handler = createPublicDeliveryHandler({
      getDelivery,
    });

    const response = await handler({
      httpMethod: "GET",
      pathParameters: {},
    });

    expect(response.statusCode).toBe(400);
    expect(getDelivery).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid reference", async () => {
    const handler = createPublicDeliveryHandler({
      getDelivery: vi.fn().mockRejectedValue(
        new Error("Invalid delivery reference")
      ),
    });

    const response = await handler({
      httpMethod: "GET",
      pathParameters: {
        deliveryReference: "INVALID",
      },
    });

    expect(response.statusCode).toBe(400);
  });

  it("rejects non-GET requests", async () => {
    const getDelivery = vi.fn();

    const handler = createPublicDeliveryHandler({
      getDelivery,
    });

    const response = await handler({
      httpMethod: "POST",
      pathParameters: {
        deliveryReference: "DEL-2026-ABC12345",
      },
    });

    expect(response.statusCode).toBe(405);
    expect(getDelivery).not.toHaveBeenCalled();
  });
});
