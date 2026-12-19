
import { describe, it, expect, vi } from "vitest";

import {
  createRerouteHandler,
} from "../src/handlers/rerouteHandler";

const validClaims = {
  sub: "VOLUNTEER-001",
  "custom:role": "VOLUNTEER",
};

const validBody = {
  targetRequestId: "REQ-TARGET-001",
  quantity: 4,
  expectedVersion: 3,
};

function createEvent({
  body = validBody,
  claims = validClaims,
  reservationId = "RES-TEST-001",
  headers = {
    "idempotency-key": "REROUTE-IDEM-001",
  },
} = {}) {
  return {
    body: JSON.stringify(body),
    headers,
    pathParameters: { reservationId },
    requestContext: claims
      ? { authorizer: { claims } }
      : {},
  };
}

function createMockReroute(result = {}) {
  return vi.fn().mockResolvedValue({
    duplicate: false,
    rerouteQuantity: 4,
    isFullReroute: false,
    originalReservation: {
      reservationId: "RES-TEST-001",
      quantity: 6,
      requestId: "REQ-SOURCE-001",
    },
    reroutedReservation: {
      reservationId: "RES-CHILD-001",
      quantity: 4,
      requestId: "REQ-TARGET-001",
    },
    ...result,
  });
}

function parseResponse(response) {
  return JSON.parse(response.body);
}

describe("rerouteHandler", () => {
  it("reroutes a reservation successfully", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(createEvent());

    expect(response.statusCode).toBe(201);

    expect(parseResponse(response).message).toBe(
      "Reservation rerouted successfully"
    );

    expect(parseResponse(response).rerouteQuantity).toBe(4);
    expect(parseResponse(response).isFullReroute).toBe(false);

    expect(reroute).toHaveBeenCalledWith(
      expect.objectContaining({
        reservationId: "RES-TEST-001",
        targetRequestId: "REQ-TARGET-001",
        rerouteQuantity: 4,
        expectedVersion: 3,
        volunteerId: "VOLUNTEER-001",
        idempotencyKey: "REROUTE-IDEM-001",
      })
    );
  });

  it("rejects unauthenticated requests", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(
      createEvent({ claims: null })
    );

    expect(response.statusCode).toBe(401);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("rejects users without an authorized role", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(
      createEvent({
        claims: {
          sub: "USER-001",
          "custom:role": "RESIDENT",
        },
      })
    );

    expect(response.statusCode).toBe(403);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("accepts ADMIN role", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(
      createEvent({
        claims: {
          sub: "ADMIN-001",
          "custom:role": "ADMIN",
        },
      })
    );

    expect(response.statusCode).toBe(201);

    expect(reroute).toHaveBeenCalledWith(
      expect.objectContaining({
        volunteerId: "ADMIN-001",
      })
    );
  });

  it("rejects missing volunteer identity", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(
      createEvent({
        claims: {
          "custom:role": "VOLUNTEER",
        },
      })
    );

    expect(response.statusCode).toBe(401);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("rejects missing reservation ID", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const event = createEvent();
    event.pathParameters = {};

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const event = createEvent();
    event.body = "{invalid-json";

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(parseResponse(response).message).toBe(
      "Request body must be valid JSON"
    );
  });

  it("rejects unsupported request fields", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(
      createEvent({
        body: {
          ...validBody,
          volunteerId: "ATTACKER-001",
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("rejects missing destination request ID", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(
      createEvent({
        body: {
          ...validBody,
          targetRequestId: "",
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("rejects invalid reroute quantities", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    for (const quantity of [0, -1, 1.5, "4", null]) {
      const response = await handler(
        createEvent({
          body: {
            ...validBody,
            quantity,
          },
        })
      );

      expect(response.statusCode).toBe(400);
    }

    expect(reroute).not.toHaveBeenCalled();
  });

  it("rejects invalid reservation versions", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    for (const expectedVersion of [0, -1, 1.5, "3", null]) {
      const response = await handler(
        createEvent({
          body: {
            ...validBody,
            expectedVersion,
          },
        })
      );

      expect(response.statusCode).toBe(400);
    }

    expect(reroute).not.toHaveBeenCalled();
  });

  it("rejects missing idempotency keys", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(
      createEvent({ headers: {} })
    );

    expect(response.statusCode).toBe(400);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("rejects unsupported client-supplied volunteer identity", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(
      createEvent({
        body: {
          ...validBody,
          volunteerId: "ATTACKER-001",
        },
      })
    );

    expect(response.statusCode).toBe(400);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("returns duplicate confirmation for an idempotent retry", async () => {
    const reroute = createMockReroute({
      duplicate: true,
    });

    const handler = createRerouteHandler({ reroute });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(200);
    expect(parseResponse(response).duplicate).toBe(true);

    expect(parseResponse(response).message).toBe(
      "Reroute already processed"
    );
  });

  it("maps missing reservations to 404", async () => {
    const reroute = vi.fn().mockRejectedValue(
      Object.assign(new Error("Reservation not found"), {
        statusCode: 404,
      })
    );

    const handler = createRerouteHandler({ reroute });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(404);
  });

  it("maps ownership errors to 403", async () => {
    const reroute = vi.fn().mockRejectedValue(
      Object.assign(
        new Error("Volunteer does not own this reservation"),
        { statusCode: 403 }
      )
    );

    const handler = createRerouteHandler({ reroute });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(403);
  });

  it("maps concurrency conflicts to 409", async () => {
    const reroute = vi.fn().mockRejectedValue(
      Object.assign(
        new Error("Reservation version conflict"),
        { statusCode: 409 }
      )
    );

    const handler = createRerouteHandler({ reroute });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(409);
  });

  it("does not expose internal errors", async () => {
    const reroute = vi.fn().mockRejectedValue(
      new Error("Internal DynamoDB failure")
    );

    const handler = createRerouteHandler({ reroute });
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(500);

    expect(parseResponse(response).message).toBe(
      "Internal server error"
    );

    expect(response.body).not.toContain("DynamoDB");
  });

  it("does not expose volunteer identity in the response", async () => {
    const reroute = createMockReroute();
    const handler = createRerouteHandler({ reroute });

    const response = await handler(createEvent());

    expect(parseResponse(response).volunteerId).toBeUndefined();

    expect(
      parseResponse(response).originalReservation.volunteerId
    ).toBeUndefined();

    expect(response.body).not.toContain("VOLUNTEER-001");
  });
});
