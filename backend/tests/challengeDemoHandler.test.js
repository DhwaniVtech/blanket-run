
import { describe, it, expect, beforeEach, vi } from "vitest";

const {
  createChallengeDemoHandler,
} = require("../src/handlers/challengeDemoHandler");

const TEST_RECORDS = {
  "RESERVATION#TEST-CLAIM-RES": {
    reservationId: "TEST-CLAIM-RES",
    bundleId: "TEST-CLAIM-BUNDLE",
    requestId: "TEST-CLAIM-REQUEST",
    status: "RESERVED",
    version: 1,
    isTestData: true,
  },
  "BUNDLE#TEST-CLAIM-BUNDLE": {
    bundleId: "TEST-CLAIM-BUNDLE",
    isTestData: true,
  },
  "REQUEST#TEST-CLAIM-REQUEST": {
    requestId: "TEST-CLAIM-REQUEST",
    isTestData: true,
  },
  "RESERVATION#TEST-REROUTE-RES": {
    reservationId: "TEST-REROUTE-RES",
    bundleId: "TEST-REROUTE-BUNDLE",
    requestId: "TEST-REROUTE-SOURCE",
    volunteerId: "TEST-VOLUNTEER-A",
    status: "IN_TRANSIT",
    version: 1,
    isTestData: true,
  },
  "BUNDLE#TEST-REROUTE-BUNDLE": {
    bundleId: "TEST-REROUTE-BUNDLE",
    isTestData: true,
  },
  "REQUEST#TEST-REROUTE-SOURCE": {
    requestId: "TEST-REROUTE-SOURCE",
    isTestData: true,
  },
  "REQUEST#TEST-REROUTE-TARGET": {
    requestId: "TEST-REROUTE-TARGET",
    isTestData: true,
  },
};

function makeEvent(method, path, body, headers = {}) {
  return {
    requestContext: {
      http: { method },
    },
    rawPath: path,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers,
  };
}

function parseResponse(result) {
  return JSON.parse(result.body);
}

describe("challengeDemoHandler", () => {
  let records;
  let send;
  let claim;
  let reroute;
  let handler;

  beforeEach(() => {
    records = structuredClone(TEST_RECORDS);

    send = vi.fn(async (command) => {
      const PK = command.input.Key.PK;

      return {
        Item: records[PK] || undefined,
      };
    });

    claim = vi.fn().mockResolvedValue({
      duplicate: false,
      reservation: {
        reservationId: "TEST-CLAIM-RES",
        volunteerId: "TEST-VOLUNTEER-A",
        status: "CLAIMED",
      },
    });

    reroute = vi.fn().mockResolvedValue({
      duplicate: false,
      reservation: {
        reservationId: "TEST-REROUTE-RES",
        requestId: "TEST-REROUTE-TARGET",
        quantity: 5,
      },
    });

    handler = createChallengeDemoHandler({
      client: { send },
      claim,
      reroute,
      Get: class GetCommand {
        constructor(input) {
          this.input = input;
        }
      },
      tableName: "BlanketRun",
    });
  });

  describe("GET /challenge/state", () => {
    it("returns challenge state using test records", async () => {
      const result = await handler(
        makeEvent("GET", "/challenge/state")
      );

      expect(result.statusCode).toBe(200);

      const body = parseResponse(result);

      expect(body.claim.reservation.reservationId).toBe(
        "TEST-CLAIM-RES"
      );

      expect(body.reroute.reservation.reservationId).toBe(
        "TEST-REROUTE-RES"
      );

      expect(send).toHaveBeenCalledTimes(7);
    });

    it("rejects records not marked as test data", async () => {
      records["RESERVATION#TEST-CLAIM-RES"].isTestData = false;

      const result = await handler(
        makeEvent("GET", "/challenge/state")
      );

      expect(result.statusCode).toBe(404);
    });
  });

  describe("POST /challenge/claim", () => {
    it("rejects an arbitrary reservation ID", async () => {
      const result = await handler(
        makeEvent("POST", "/challenge/claim", {
          reservationId: "REAL-RESERVATION-123",
          volunteerId: "TEST-VOLUNTEER-A",
        })
      );

      expect(result.statusCode).toBe(400);
      expect(claim).not.toHaveBeenCalled();
    });

    it("rejects an arbitrary volunteer ID", async () => {
      const result = await handler(
        makeEvent("POST", "/challenge/claim", {
          reservationId: "TEST-CLAIM-RES",
          volunteerId: "UNAUTHORIZED-VOLUNTEER",
        })
      );

      expect(result.statusCode).toBe(400);
      expect(claim).not.toHaveBeenCalled();
    });

    it("rejects a reservation that is not test data", async () => {
      records["RESERVATION#TEST-CLAIM-RES"].isTestData = false;

      const result = await handler(
        makeEvent("POST", "/challenge/claim", {
          reservationId: "TEST-CLAIM-RES",
          volunteerId: "TEST-VOLUNTEER-A",
        })
      );

      expect(result.statusCode).toBe(404);
      expect(claim).not.toHaveBeenCalled();
    });

    it("claims the fixed test reservation", async () => {
      const result = await handler(
        makeEvent("POST", "/challenge/claim", {
          reservationId: "TEST-CLAIM-RES",
          volunteerId: "TEST-VOLUNTEER-A",
        })
      );

      expect(result.statusCode).toBe(200);

      expect(claim).toHaveBeenCalledWith({
        tableName: "BlanketRun",
        reservationId: "TEST-CLAIM-RES",
        volunteerId: "TEST-VOLUNTEER-A",
      });

      expect(parseResponse(result).reservation.status).toBe(
        "CLAIMED"
      );
    });

    it("preserves a repository conflict response", async () => {
      const error = new Error("Reservation already claimed");
      error.statusCode = 409;

      claim.mockRejectedValue(error);

      const result = await handler(
        makeEvent("POST", "/challenge/claim", {
          reservationId: "TEST-CLAIM-RES",
          volunteerId: "TEST-VOLUNTEER-B",
        })
      );

      expect(result.statusCode).toBe(409);
    });
  });

  describe("POST /challenge/reroute", () => {
    const validHeaders = {
      "idempotency-key": "test-reroute-001",
    };

    it("rejects a quantity greater than 10", async () => {
      const result = await handler(
        makeEvent(
          "POST",
          "/challenge/reroute",
          { quantity: 11 },
          validHeaders
        )
      );

      expect(result.statusCode).toBe(400);
      expect(reroute).not.toHaveBeenCalled();
    });

    it("rejects zero or negative quantity", async () => {
      const result = await handler(
        makeEvent(
          "POST",
          "/challenge/reroute",
          { quantity: 0 },
          validHeaders
        )
      );

      expect(result.statusCode).toBe(400);
      expect(reroute).not.toHaveBeenCalled();
    });

    it("rejects a missing idempotency key", async () => {
      const result = await handler(
        makeEvent("POST", "/challenge/reroute", {
          quantity: 5,
        })
      );

      expect(result.statusCode).toBe(400);
      expect(reroute).not.toHaveBeenCalled();
    });

    it("rejects a reservation that is not test data", async () => {
      records["RESERVATION#TEST-REROUTE-RES"].isTestData = false;

      const result = await handler(
        makeEvent(
          "POST",
          "/challenge/reroute",
          { quantity: 5 },
          validHeaders
        )
      );

      expect(result.statusCode).toBe(404);
      expect(reroute).not.toHaveBeenCalled();
    });

    it("reroutes using the fixed target and reservation owner", async () => {
      const result = await handler(
        makeEvent(
          "POST",
          "/challenge/reroute",
          { quantity: 5 },
          validHeaders
        )
      );

      expect(result.statusCode).toBe(201);

      expect(reroute).toHaveBeenCalledWith({
        tableName: "BlanketRun",
        reservationId: "TEST-REROUTE-RES",
        targetRequestId: "TEST-REROUTE-TARGET",
        rerouteQuantity: 5,
        volunteerId: "TEST-VOLUNTEER-A",
        expectedVersion: 1,
        idempotencyKey: "test-reroute-001",
      });
    });

    it("returns 200 for an already processed reroute", async () => {
      reroute.mockResolvedValue({
        duplicate: true,
        reservation: {
          reservationId: "TEST-REROUTE-RES",
        },
      });

      const result = await handler(
        makeEvent(
          "POST",
          "/challenge/reroute",
          { quantity: 5 },
          validHeaders
        )
      );

      expect(result.statusCode).toBe(200);
      expect(parseResponse(result).duplicate).toBe(true);
    });

    it("rejects a reservation owned by a non-test volunteer", async () => {
      records["RESERVATION#TEST-REROUTE-RES"].volunteerId =
        "REAL-VOLUNTEER-123";

      const result = await handler(
        makeEvent(
          "POST",
          "/challenge/reroute",
          { quantity: 5 },
          validHeaders
        )
      );

      expect(result.statusCode).toBe(409);
      expect(reroute).not.toHaveBeenCalled();
    });
  });

  describe("routing and error handling", () => {
    it("returns 404 for an unknown route", async () => {
      const result = await handler(
        makeEvent("GET", "/challenge/unknown")
      );

      expect(result.statusCode).toBe(404);
    });

    it("does not accept paths that merely end in a valid route", async () => {
      const result = await handler(
        makeEvent("GET", "/unrelated/challenge/state")
      );

      expect(result.statusCode).toBe(404);
    });

    it("handles OPTIONS requests", async () => {
      const result = await handler(
        makeEvent("OPTIONS", "/challenge/claim")
      );

      expect(result.statusCode).toBe(200);
    });

    it("returns 400 for invalid JSON", async () => {
      const result = await handler({
        requestContext: {
          http: { method: "POST" },
        },
        rawPath: "/challenge/claim",
        body: "{invalid-json",
      });

      expect(result.statusCode).toBe(400);
    });

    it("returns a generic error for database failures", async () => {
      send.mockRejectedValue(
        new Error("Database credentials failure")
      );

      const result = await handler(
        makeEvent("GET", "/challenge/state")
      );

      expect(result.statusCode).toBe(500);
      expect(parseResponse(result).message).toBe(
        "Challenge operation failed"
      );
    });
  });
});
