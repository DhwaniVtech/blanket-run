
import { describe, it, expect, vi } from "vitest";

const {
  verifyShelterRequest,
} = require("../src/repositories/shelterVerificationRepository");

const validInput = {
  requestId: "REQ-2026-ABCDEF12",
  verifiedAvailableStock: 5,
  averageDailyConsumption: 10,
  expectedVersion: 1,
  verifiedBy: "volunteer-001",
};

function createMockClient({
  existingRequest = {
    requestId: "REQ-2026-ABCDEF12",
    shelterName: "Hope Shelter",
    requestedQuantity: 30,
    status: "PENDING_VERIFICATION",
    verificationStatus: "PENDING",
    verified: false,
    version: 1,
  },
} = {}) {
  return {
    send: vi.fn()
      .mockResolvedValueOnce({ Item: existingRequest })
      .mockResolvedValueOnce({
        Attributes: {
          ...existingRequest,
          verifiedAvailableStock: 5,
          averageDailyConsumption: 10,
          daysOfCover: 0.5,
          urgency: "CRITICAL",
          verified: true,
          verificationStatus: "VERIFIED",
          status: "PENDING",
          verifiedBy: "volunteer-001",
          version: 2,
          verifiedAt: "2026-12-18T10:00:00.000Z",
        },
      }),
  };
}

describe("shelterVerificationRepository", () => {
  it("verifies a pending shelter request", async () => {
    const client = createMockClient();

    const result = await verifyShelterRequest({
      ...validInput,
      client,
    });

    expect(result.requestId).toBe("REQ-2026-ABCDEF12");
    expect(result.verified).toBe(true);
    expect(result.verificationStatus).toBe("VERIFIED");
    expect(result.status).toBe("PENDING");
    expect(result.version).toBe(2);
    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("recalculates urgency using verified figures", async () => {
    const client = createMockClient();

    const result = await verifyShelterRequest({
      ...validInput,
      client,
    });

    expect(result.verifiedAvailableStock).toBe(5);
    expect(result.averageDailyConsumption).toBe(10);
    expect(result.daysOfCover).toBe(0.5);
    expect(result.urgency).toBe("CRITICAL");
  });

  it("uses a strongly consistent read", async () => {
    const client = createMockClient();

    await verifyShelterRequest({
      ...validInput,
      client,
    });

    const getCommand = client.send.mock.calls[0][0];

    expect(getCommand.input.ConsistentRead).toBe(true);
  });

  it("uses a conditional update with the expected version", async () => {
    const client = createMockClient();

    await verifyShelterRequest({
      ...validInput,
      client,
    });

    const updateCommand = client.send.mock.calls[1][0];

    expect(updateCommand.input.ConditionExpression).toContain(
      "version = :expectedVersion"
    );
    expect(updateCommand.input.ExpressionAttributeValues[":expectedVersion"])
      .toBe(1);
  });

  it("rejects an invalid request ID", async () => {
    const client = createMockClient();

    await expect(
      verifyShelterRequest({
        ...validInput,
        requestId: "INVALID",
        client,
      })
    ).rejects.toThrow("Invalid request ID.");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects negative verified stock", async () => {
    const client = createMockClient();

    await expect(
      verifyShelterRequest({
        ...validInput,
        verifiedAvailableStock: -1,
        client,
      })
    ).rejects.toThrow(
      "Verified available stock must be a non-negative whole number."
    );

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects zero daily consumption", async () => {
    const client = createMockClient();

    await expect(
      verifyShelterRequest({
        ...validInput,
        averageDailyConsumption: 0,
        client,
      })
    ).rejects.toThrow(
      "Average daily consumption must be a positive number."
    );

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects an invalid expected version", async () => {
    const client = createMockClient();

    await expect(
      verifyShelterRequest({
        ...validInput,
        expectedVersion: 0,
        client,
      })
    ).rejects.toThrow(
      "Expected version must be a positive whole number."
    );

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects a missing verifier identity", async () => {
    const client = createMockClient();

    await expect(
      verifyShelterRequest({
        ...validInput,
        verifiedBy: "",
        client,
      })
    ).rejects.toThrow("Verifier identity is required.");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects a request that does not exist", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({}),
    };

    await expect(
      verifyShelterRequest({
        ...validInput,
        client,
      })
    ).rejects.toThrow("Shelter request not found.");

    expect(client.send).toHaveBeenCalledOnce();
  });

  it("rejects a stale request version", async () => {
    const client = createMockClient({
      existingRequest: {
        requestId: validInput.requestId,
        status: "PENDING_VERIFICATION",
        verificationStatus: "PENDING",
        verified: false,
        version: 2,
      },
    });

    await expect(
      verifyShelterRequest({
        ...validInput,
        expectedVersion: 1,
        client,
      })
    ).rejects.toThrow("Shelter request version conflict.");

    expect(client.send).toHaveBeenCalledOnce();
  });

  it("rejects a request that is already verified", async () => {
    const client = createMockClient({
      existingRequest: {
        requestId: validInput.requestId,
        status: "PENDING",
        verificationStatus: "VERIFIED",
        verified: true,
        version: 2,
      },
    });

    await expect(
      verifyShelterRequest({
        ...validInput,
        expectedVersion: 2,
        client,
      })
    ).rejects.toThrow(
      "Shelter request is not eligible for verification."
    );

    expect(client.send).toHaveBeenCalledOnce();
  });
});
