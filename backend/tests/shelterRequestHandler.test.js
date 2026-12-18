
import { describe, it, expect, vi } from "vitest";

const {
  createShelterRequestHandler,
} = require("../src/handlers/shelterRequestHandler");

const validBody = {
  shelterId: "SHELTER-001",
  shelterName: "Hope Shelter",
  requestedQuantity: 30,
  availableStock: 5,
  averageDailyConsumption: 10,
  additionalInformation: "Urgent winter blanket requirement.",
};

function createEvent(body = validBody) {
  return {
    body: JSON.stringify(body),
  };
}

describe("shelterRequestHandler", () => {
  it("submits a shelter request successfully", async () => {
    const createRequest = vi.fn().mockResolvedValue({
      requestId: "REQ-2026-ABCDEF12",
      shelterName: "Hope Shelter",
      requestedQuantity: 30,
      urgency: "CRITICAL",
      daysOfCover: 0.5,
      status: "PENDING_VERIFICATION",
      verificationStatus: "PENDING",
      submittedAt: "2026-12-18T10:00:00.000Z",
    });

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const result = await handler(createEvent());

    expect(result.statusCode).toBe(201);

    const body = JSON.parse(result.body);

    expect(body.message).toBe(
      "Shelter request submitted successfully."
    );
    expect(body.request.requestId).toBe("REQ-2026-ABCDEF12");
    expect(createRequest).toHaveBeenCalledOnce();
  });

  it("passes only permitted fields to the repository", async () => {
    const createRequest = vi.fn().mockResolvedValue({
      requestId: "REQ-2026-ABCDEF12",
    });

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const body = {
      ...validBody,
      urgency: "NORMAL",
      verified: true,
      status: "APPROVED",
      allocatedQuantity: 100,
      isTestData: true,
      version: 99,
    };

    await handler(createEvent(body));

    expect(createRequest).toHaveBeenCalledWith({
      shelterId: validBody.shelterId,
      shelterName: validBody.shelterName,
      requestedQuantity: validBody.requestedQuantity,
      availableStock: validBody.availableStock,
      averageDailyConsumption: validBody.averageDailyConsumption,
      additionalInformation: validBody.additionalInformation,
    });
  });

  it("rejects a missing request body", async () => {
    const createRequest = vi.fn();

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const result = await handler({});

    expect(result.statusCode).toBe(400);
    expect(createRequest).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON", async () => {
    const createRequest = vi.fn();

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const result = await handler({
      body: "{invalid-json",
    });

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body).message).toBe(
      "Request body must contain valid JSON."
    );
    expect(createRequest).not.toHaveBeenCalled();
  });

  it("rejects a JSON array instead of an object", async () => {
    const createRequest = vi.fn();

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const result = await handler({
      body: JSON.stringify([validBody]),
    });

    expect(result.statusCode).toBe(400);
    expect(createRequest).not.toHaveBeenCalled();
  });

  it("rejects invalid repository input with status 400", async () => {
    const createRequest = vi.fn().mockRejectedValue(
      new Error("Requested quantity must be a positive whole number.")
    );

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const result = await handler(
      createEvent({
        ...validBody,
        requestedQuantity: 0,
      })
    );

    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body).message).toContain(
      "Requested quantity"
    );
  });

  it("returns 409 for a conditional write conflict", async () => {
    const error = new Error("Conditional write failed.");
    error.name = "ConditionalCheckFailedException";

    const createRequest = vi.fn().mockRejectedValue(error);

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const result = await handler(createEvent());

    expect(result.statusCode).toBe(409);
  });

  it("returns a generic 500 for unexpected errors", async () => {
    const createRequest = vi.fn().mockRejectedValue(
      new Error("Unexpected database failure.")
    );

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const result = await handler(createEvent());

    expect(result.statusCode).toBe(500);
    expect(JSON.parse(result.body).message).toBe(
      "Unable to submit shelter request."
    );
  });

  it("handles base64-encoded request bodies", async () => {
    const createRequest = vi.fn().mockResolvedValue({
      requestId: "REQ-2026-ABCDEF12",
    });

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const encodedBody = Buffer.from(
      JSON.stringify(validBody)
    ).toString("base64");

    const result = await handler({
      body: encodedBody,
      isBase64Encoded: true,
    });

    expect(result.statusCode).toBe(201);
    expect(createRequest).toHaveBeenCalledOnce();
  });

  it("does not expose internal database errors", async () => {
    const createRequest = vi.fn().mockRejectedValue(
      new Error("Internal DynamoDB table details.")
    );

    const handler = createShelterRequestHandler({
      createShelterRequest: createRequest,
    });

    const result = await handler(createEvent());

    expect(result.body).not.toContain("Internal DynamoDB");
  });
});
