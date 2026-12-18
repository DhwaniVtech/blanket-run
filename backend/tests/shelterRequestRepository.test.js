
import { describe, it, expect, vi } from "vitest";
import shelterRequestRepository from "../src/repositories/shelterRequestRepository";

const {
  createShelterRequest,
  getShelterRequest,
} = shelterRequestRepository;

const validInput = {
  shelterId: "SHELTER-001",
  shelterName: "Hope Shelter",
  requestedQuantity: 30,
  availableStock: 5,
  averageDailyConsumption: 10,
  additionalInformation: "Urgent winter blanket requirement.",
};

function createMockClient() {
  return {
    send: vi.fn().mockResolvedValue({}),
  };
}

describe("shelterRequestRepository", () => {
  it("creates a shelter request with calculated urgency", async () => {
    const client = createMockClient();

    const result = await createShelterRequest({
      ...validInput,
      client,
    });

    expect(result.requestId).toMatch(/^REQ-\d{4}-[A-F0-9]{8}$/);
    expect(result.shelterName).toBe("Hope Shelter");
    expect(result.requestedQuantity).toBe(30);
    expect(result.daysOfCover).toBe(0.5);
    expect(result.urgency).toBe("CRITICAL");
    expect(result.status).toBe("PENDING_VERIFICATION");
    expect(result.verificationStatus).toBe("PENDING");
    expect(client.send).toHaveBeenCalledOnce();
  });

  it("stores the request as unverified", async () => {
    const client = createMockClient();

    await createShelterRequest({
      ...validInput,
      client,
    });

    const command = client.send.mock.calls[0][0];
    const item = command.input.Item;

    expect(item.verified).toBe(false);
    expect(item.verificationStatus).toBe("PENDING");
    expect(item.status).toBe("PENDING_VERIFICATION");
    expect(item.version).toBe(1);
    expect(item.allocatedQuantity).toBe(0);
    expect(item.remainingQuantity).toBe(30);
    expect(item.deliveredQuantity).toBe(0);
  });

  it("stores shelter-reported stock separately", async () => {
    const client = createMockClient();

    await createShelterRequest({
      ...validInput,
      client,
    });

    const item = client.send.mock.calls[0][0].input.Item;

    expect(item.reportedAvailableStock).toBe(5);
    expect(item.averageDailyConsumption).toBe(10);
    expect(item.daysOfCover).toBe(0.5);
  });

  it("uses a conditional write", async () => {
    const client = createMockClient();

    await createShelterRequest({
      ...validInput,
      client,
    });

    const command = client.send.mock.calls[0][0];

    expect(command.input.ConditionExpression).toContain(
      "attribute_not_exists(PK)"
    );
  });

  it("rejects an empty shelter ID", async () => {
    const client = createMockClient();

    await expect(
      createShelterRequest({
        ...validInput,
        shelterId: "",
        client,
      })
    ).rejects.toThrow("shelterId is required");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects an invalid requested quantity", async () => {
    const client = createMockClient();

    await expect(
      createShelterRequest({
        ...validInput,
        requestedQuantity: 0,
        client,
      })
    ).rejects.toThrow(
      "Requested quantity must be a positive whole number."
    );

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects negative available stock", async () => {
    const client = createMockClient();

    await expect(
      createShelterRequest({
        ...validInput,
        availableStock: -1,
        client,
      })
    ).rejects.toThrow(
      "Available stock must be a non-negative whole number."
    );

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects zero daily consumption", async () => {
    const client = createMockClient();

    await expect(
      createShelterRequest({
        ...validInput,
        averageDailyConsumption: 0,
        client,
      })
    ).rejects.toThrow(
      "Average daily consumption must be a positive number."
    );

    expect(client.send).not.toHaveBeenCalled();
  });

  it("rejects invalid test-data flags", async () => {
    const client = createMockClient();

    await expect(
      createShelterRequest({
        ...validInput,
        isTestData: "true",
        client,
      })
    ).rejects.toThrow("isTestData must be a boolean.");

    expect(client.send).not.toHaveBeenCalled();
  });

  it("retrieves a request using a strongly consistent read", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({
        Item: {
          requestId: "REQ-2026-ABCDEF12",
          shelterName: "Hope Shelter",
        },
      }),
    };

    const result = await getShelterRequest({
      requestId: "REQ-2026-ABCDEF12",
      client,
    });

    expect(result.shelterName).toBe("Hope Shelter");

    const command = client.send.mock.calls[0][0];

    expect(command.input.ConsistentRead).toBe(true);
    expect(command.input.Key.PK).toBe(
      "REQUEST#REQ-2026-ABCDEF12"
    );
  });

  it("rejects an invalid request ID", async () => {
    const client = createMockClient();

    await expect(
      getShelterRequest({
        requestId: "INVALID-ID",
        client,
      })
    ).rejects.toThrow("Invalid request ID.");

    expect(client.send).not.toHaveBeenCalled();
  });
});
