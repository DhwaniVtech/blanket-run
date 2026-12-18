
import { describe, it, expect, vi } from "vitest";
import { createDeliveryHandler } from "../src/handlers/deliveryHandler";

const validClaims = {
  sub: "VOLUNTEER-001",
  "custom:role": "VOLUNTEER",
};

const validBody = {
  nextStatus: "PICKED_UP",
  expectedVersion: 1,
  idempotencyKey: "DELIVERY-IDEM-001",
};

function createEvent({
  body = validBody,
  claims = validClaims,
  reservationId = "RES-TEST-001",
} = {}) {
  return {
    body: JSON.stringify(body),
    pathParameters: { reservationId },
    requestContext: claims
      ? { authorizer: { claims } }
      : {},
  };
}

function createMockUpdate(result = {}) {
  return vi.fn().mockResolvedValue({
    duplicate: false,
    reservation: {
      reservationId: "RES-TEST-001",
      status: "PICKED_UP",
      version: 2,
      quantity: 5,
      pickedUpAt: "2026-12-18T12:00:00.000Z",
      ...result,
    },
  });
}

function parseResponse(response) {
  return JSON.parse(response.body);
}

describe("deliveryHandler", () => {
  it("updates delivery status successfully", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(createEvent());

    expect(response.statusCode).toBe(200);
    expect(parseResponse(response).message).toBe(
      "Delivery status updated successfully"
    );
    expect(parseResponse(response).reservation.status).toBe(
      "PICKED_UP"
    );

    expect(updateStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        reservationId: "RES-TEST-001",
        nextStatus: "PICKED_UP",
        expectedVersion: 1,
        volunteerId: "VOLUNTEER-001",
        idempotencyKey: "DELIVERY-IDEM-001",
      })
    );
  });

  it("rejects unauthenticated requests", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(createEvent({ claims: null }));

    expect(response.statusCode).toBe(401);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("rejects users without an authorized role", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(
      createEvent({
        claims: {
          sub: "USER-001",
          "custom:role": "RESIDENT",
        },
      })
    );

    expect(response.statusCode).toBe(403);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("accepts ADMIN role", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(
      createEvent({
        claims: {
          sub: "ADMIN-001",
          "custom:role": "ADMIN",
        },
      })
    );

    expect(response.statusCode).toBe(200);
    expect(updateStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        volunteerId: "ADMIN-001",
      })
    );
  });

  it("rejects missing volunteer identity", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(
      createEvent({
        claims: { "custom:role": "VOLUNTEER" },
      })
    );

    expect(response.statusCode).toBe(401);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("rejects missing reservation ID", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const event = createEvent();
    event.pathParameters = {};

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const event = createEvent();
    event.body = "{invalid-json";

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(parseResponse(response).message).toBe(
      "Request body must be valid JSON"
    );
  });

  it("rejects unsupported request fields", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(
      createEvent({
        body: {
          ...validBody,
          volunteerId: "ATTACKER-001",
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("rejects invalid delivery statuses", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(
      createEvent({
        body: {
          ...validBody,
          nextStatus: "CANCELLED",
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("rejects invalid expected versions", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(
      createEvent({
        body: {
          ...validBody,
          expectedVersion: 0,
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("rejects missing idempotency keys", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(
      createEvent({
        body: {
          nextStatus: "PICKED_UP",
          expectedVersion: 1,
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("returns duplicate confirmation for an idempotent retry", async () => {
    const updateStatus = vi.fn().mockResolvedValue({
      duplicate: true,
      reservation: {
        reservationId: "RES-TEST-001",
        status: "PICKED_UP",
        version: 2,
        quantity: 5,
      },
    });

    const handler = createDeliveryHandler({ updateStatus });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(200);
    expect(parseResponse(response).duplicate).toBe(true);
    expect(parseResponse(response).message).toBe(
      "Delivery update already processed"
    );
  });

  it("does not expose volunteer identity in the response", async () => {
    const updateStatus = createMockUpdate();
    const handler = createDeliveryHandler({ updateStatus });

    const response = await handler(createEvent());
    const responseBody = parseResponse(response);

    expect(responseBody.volunteerId).toBeUndefined();
    expect(responseBody.reservation.volunteerId).toBeUndefined();
    expect(response.body).not.toContain("VOLUNTEER-001");
  });

  it("maps missing reservations to 404", async () => {
    const updateStatus = vi.fn().mockRejectedValue(
      new Error("Reservation not found")
    );

    const handler = createDeliveryHandler({ updateStatus });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(404);
  });

  it("maps version conflicts to 409", async () => {
    const updateStatus = vi.fn().mockRejectedValue(
      new Error("Reservation version conflict")
    );

    const handler = createDeliveryHandler({ updateStatus });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(409);
  });

  it("does not expose internal errors", async () => {
    const updateStatus = vi.fn().mockRejectedValue(
      new Error("Internal DynamoDB failure")
    );

    const handler = createDeliveryHandler({ updateStatus });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(500);
    expect(parseResponse(response).message).toBe(
      "Internal server error"
    );
    expect(response.body).not.toContain("DynamoDB");
  });
});
