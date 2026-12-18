
import { describe, it, expect, vi } from "vitest";

const {
  createShelterVerificationHandler,
} = require("../src/handlers/shelterVerificationHandler");

const validBody = {
  requestId: "REQ-2026-ABCDEF12",
  verifiedAvailableStock: 5,
  averageDailyConsumption: 10,
  expectedVersion: 1,
};

function createEvent({
  body = validBody,
  role = "ADMIN",
  claims = {},
} = {}) {
  return {
    body: JSON.stringify(body),
    requestContext: {
      authorizer: {
        claims: {
          sub: "user-123",
          "custom:role": role,
          ...claims,
        },
      },
    },
  };
}

describe("shelterVerificationHandler", () => {
  it("allows an authenticated administrator to verify a request", async () => {
    const verifyRequest = vi.fn().mockResolvedValue({
      requestId: validBody.requestId,
      verified: true,
      status: "PENDING",
      version: 2,
    });

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler(createEvent());

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).request.verified).toBe(true);
    expect(verifyRequest).toHaveBeenCalledOnce();
  });

  it("allows an authenticated volunteer to verify a request", async () => {
    const verifyRequest = vi.fn().mockResolvedValue({
      requestId: validBody.requestId,
      verified: true,
    });

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler(
      createEvent({ role: "VOLUNTEER" })
    );

    expect(result.statusCode).toBe(200);
    expect(verifyRequest).toHaveBeenCalledOnce();
  });

  it("rejects unauthenticated requests", async () => {
    const verifyRequest = vi.fn();

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler({
      body: JSON.stringify(validBody),
    });

    expect(result.statusCode).toBe(401);
    expect(verifyRequest).not.toHaveBeenCalled();
  });

  it("rejects unauthorized roles", async () => {
    const verifyRequest = vi.fn();

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler(
      createEvent({ role: "SHELTER" })
    );

    expect(result.statusCode).toBe(403);
    expect(verifyRequest).not.toHaveBeenCalled();
  });

  it("rejects an authenticated user without an identity", async () => {
    const verifyRequest = vi.fn();

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler({
      body: JSON.stringify(validBody),
      requestContext: {
        authorizer: {
          claims: {
            "custom:role": "ADMIN",
          },
        },
      },
    });

    expect(result.statusCode).toBe(401);
    expect(verifyRequest).not.toHaveBeenCalled();
  });

  it("uses verifier identity from trusted claims, not request body", async () => {
    const verifyRequest = vi.fn().mockResolvedValue({
      requestId: validBody.requestId,
      verified: true,
    });

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler(
      createEvent({
        body: {
          ...validBody,
          verifiedBy: "attacker-controlled-identity",
          role: "ADMIN",
        },
      })
    );

    expect(result.statusCode).toBe(200);
    expect(verifyRequest).toHaveBeenCalledWith({
      ...validBody,
      verifiedBy: "user-123",
    });
  });

  it("rejects invalid JSON", async () => {
    const verifyRequest = vi.fn();

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler({
      body: "{invalid",
      requestContext: {
        authorizer: {
          claims: {
            sub: "user-123",
            role: "ADMIN",
          },
        },
      },
    });

    expect(result.statusCode).toBe(400);
    expect(verifyRequest).not.toHaveBeenCalled();
  });

  it("rejects a missing request body", async () => {
    const verifyRequest = vi.fn();

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler({
      requestContext: {
        authorizer: {
          claims: {
            sub: "user-123",
            role: "ADMIN",
          },
        },
      },
    });

    expect(result.statusCode).toBe(400);
    expect(verifyRequest).not.toHaveBeenCalled();
  });

  it("maps a missing request to 404", async () => {
    const verifyRequest = vi.fn().mockRejectedValue(
      new Error("Shelter request not found.")
    );

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler(createEvent());

    expect(result.statusCode).toBe(404);
  });

  it("maps a version conflict to 409", async () => {
    const verifyRequest = vi.fn().mockRejectedValue(
      new Error("Shelter request version conflict.")
    );

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler(createEvent());

    expect(result.statusCode).toBe(409);
  });

  it("returns a generic 500 for unexpected errors", async () => {
    const verifyRequest = vi.fn().mockRejectedValue(
      new Error("Internal database failure.")
    );

    const handler = createShelterVerificationHandler({
      verifyRequest,
    });

    const result = await handler(createEvent());

    expect(result.statusCode).toBe(500);
    expect(result.body).not.toContain("Internal database failure");
  });
});
