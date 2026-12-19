
const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const {
  documentClient,
} = require("../repositories/dynamoDBClient");

const {
  claimReservation,
} = require("../repositories/reservationRepository");

const {
  rerouteReservation,
} = require("../repositories/rerouteRepository");

const TABLE_NAME = process.env.TABLE_NAME || "BlanketRun";

const TEST_IDS = {
  claimReservation: "TEST-CLAIM-RES",
  claimBundle: "TEST-CLAIM-BUNDLE",
  claimRequest: "TEST-CLAIM-REQUEST",
  rerouteReservation: "TEST-REROUTE-RES",
  rerouteBundle: "TEST-REROUTE-BUNDLE",
  sourceRequest: "TEST-REROUTE-SOURCE",
  targetRequest: "TEST-REROUTE-TARGET",
};

const TEST_VOLUNTEERS = [
  "TEST-VOLUNTEER-A",
  "TEST-VOLUNTEER-B",
];

function createChallengeDemoHandler({
  client = documentClient,
  claim = claimReservation,
  reroute = rerouteReservation,
  Get = GetCommand,
  tableName = TABLE_NAME,
} = {}) {
  function response(statusCode, body) {
    return {
      statusCode,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "content-type,idempotency-key",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      },
      body: JSON.stringify(body),
    };
  }

  function parseBody(event) {
    if (!event.body) return {};

    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, "base64").toString("utf8")
      : event.body;

    try {
      return JSON.parse(raw);
    } catch {
      const error = new Error("Invalid JSON body");
      error.statusCode = 400;
      throw error;
    }
  }

  async function getRecord(PK) {
    const result = await client.send(
      new Get({
        TableName: tableName,
        Key: { PK, SK: "METADATA" },
        ConsistentRead: true,
      })
    );

    return result.Item || null;
  }

  async function getTestRecord(PK) {
    const record = await getRecord(PK);

    if (!record || record.isTestData !== true) {
      const error = new Error("Test record not found");
      error.statusCode = 404;
      throw error;
    }

    return record;
  }

  async function getChallengeState() {
    const [
      claimReservationRecord,
      claimBundle,
      claimRequest,
      rerouteReservationRecord,
      rerouteBundle,
      sourceRequest,
      targetRequest,
    ] = await Promise.all([
      getTestRecord(`RESERVATION#${TEST_IDS.claimReservation}`),
      getTestRecord(`BUNDLE#${TEST_IDS.claimBundle}`),
      getTestRecord(`REQUEST#${TEST_IDS.claimRequest}`),
      getTestRecord(`RESERVATION#${TEST_IDS.rerouteReservation}`),
      getTestRecord(`BUNDLE#${TEST_IDS.rerouteBundle}`),
      getTestRecord(`REQUEST#${TEST_IDS.sourceRequest}`),
      getTestRecord(`REQUEST#${TEST_IDS.targetRequest}`),
    ]);

    return {
      claim: {
        reservation: claimReservationRecord,
        bundle: claimBundle,
        request: claimRequest,
      },
      reroute: {
        reservation: rerouteReservationRecord,
        bundle: rerouteBundle,
        sourceRequest,
        targetRequest,
      },
    };
  }

  async function handleClaim(event) {
    const body = parseBody(event);

    if (
      body.reservationId !== TEST_IDS.claimReservation ||
      !TEST_VOLUNTEERS.includes(body.volunteerId)
    ) {
      return response(400, {
        message: "Invalid challenge reservation or volunteer",
      });
    }

    await getTestRecord(`RESERVATION#${TEST_IDS.claimReservation}`);
    await getTestRecord(`BUNDLE#${TEST_IDS.claimBundle}`);
    await getTestRecord(`REQUEST#${TEST_IDS.claimRequest}`);

    const result = await claim({
      tableName,
      reservationId: TEST_IDS.claimReservation,
      volunteerId: body.volunteerId,
    });

    return response(200, {
      message: "Reservation claimed successfully",
      volunteerId: body.volunteerId,
      duplicate: result.duplicate,
      reservation: result.reservation,
    });
  }

  async function handleReroute(event) {
    const body = parseBody(event);

    if (
      !Number.isSafeInteger(body.quantity) ||
      body.quantity <= 0 ||
      body.quantity > 10
    ) {
      return response(400, {
        message: "Reroute quantity must be between 1 and 10",
      });
    }

    const idempotencyKey =
      event.headers?.["idempotency-key"] ||
      event.headers?.["Idempotency-Key"];

    if (
      typeof idempotencyKey !== "string" ||
      !/^[a-zA-Z0-9-]{8,100}$/.test(idempotencyKey)
    ) {
      return response(400, {
        message: "A valid Idempotency-Key header is required",
      });
    }

    const reservation = await getTestRecord(
      `RESERVATION#${TEST_IDS.rerouteReservation}`
    );

    await getTestRecord(`BUNDLE#${TEST_IDS.rerouteBundle}`);
    await getTestRecord(`REQUEST#${TEST_IDS.sourceRequest}`);
    await getTestRecord(`REQUEST#${TEST_IDS.targetRequest}`);

    if (!TEST_VOLUNTEERS.includes(reservation.volunteerId)) {
      return response(409, {
        message: "Reservation does not belong to a test volunteer",
      });
    }

    const result = await reroute({
      tableName,
      reservationId: TEST_IDS.rerouteReservation,
      targetRequestId: TEST_IDS.targetRequest,
      rerouteQuantity: body.quantity,
      volunteerId: reservation.volunteerId,
      expectedVersion: reservation.version,
      idempotencyKey,
    });

    return response(result.duplicate ? 200 : 201, {
      message: result.duplicate
        ? "Reroute already processed"
        : "Reroute completed successfully",
      ...result,
    });
  }

  async function handler(event) {
    try {
      const method =
        event.requestContext?.http?.method ||
        event.httpMethod ||
        "GET";

      const path = event.rawPath || event.path || "";

      if (method === "OPTIONS") {
        return response(200, { message: "OK" });
      }

      if (method === "GET" && path === "/challenge/state") {
        return response(200, await getChallengeState());
      }

      if (method === "POST" && path === "/challenge/claim") {
        return await handleClaim(event);
      }

      if (method === "POST" && path === "/challenge/reroute") {
        return await handleReroute(event);
      }

      return response(404, {
        message: "Challenge route not found",
      });
    } catch (error) {
      console.error("Challenge demo operation failed:", {
        name: error.name,
        message: error.message,
        statusCode: error.statusCode,
        stack: error.stack,
        cancellationReasons: error.CancellationReasons,
      });

      const statusCode =
        error.statusCode ||
        (
          error.name === "ConditionalCheckFailedException" ||
          error.name === "TransactionCanceledException"
            ? 409
            : 500
        );

      return response(statusCode, {
        message:
          statusCode === 500
            ? "Challenge operation failed"
            : error.message,
      });
    }
  }

  return handler;
}

const handler = createChallengeDemoHandler();

module.exports = {
  handler,
  createChallengeDemoHandler,
};
