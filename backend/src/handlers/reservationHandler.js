
const { randomUUID } = require("node:crypto");
const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("../repositories/dynamoDBClient");

const {
  createReservation,
  getExistingReservation,
} = require("../repositories/reservationRepository");

const TABLE_NAME = process.env.TABLE_NAME || "BlanketRun";

function response(statusCode, data) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  };
}

async function getRecord(PK) {
  const result = await documentClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  return result.Item;
}

async function handler(event) {
  try {
    const body =
      typeof event.body === "string"
        ? JSON.parse(event.body)
        : event.body || {};

    const bundleId = body.bundleId;
    const requestId = body.requestId;
    const quantity = body.quantity;

    const headers = event.headers || {};
    const idempotencyKey =
      headers["idempotency-key"] ||
      headers["Idempotency-Key"] ||
      body.idempotencyKey;

    if (!bundleId || !requestId || !idempotencyKey) {
      return response(400, {
        message: "bundleId, requestId and idempotencyKey are required.",
      });
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      return response(400, {
        message: "Quantity must be a positive whole number.",
      });
    }

    // Check for a retry before validating current inventory.
    const existingReservation = await getExistingReservation(
      documentClient,
      TABLE_NAME,
      idempotencyKey
    );

    if (existingReservation) {
      return response(200, {
        message: "Reservation already exists.",
        duplicate: true,
        reservation: existingReservation,
      });
    }

    const [bundle, request] = await Promise.all([
      getRecord(`BUNDLE#${bundleId}`),
      getRecord(`REQUEST#${requestId}`),
    ]);

    if (!bundle) {
      return response(404, {
        message: "Bundle not found.",
      });
    }

    if (!request) {
      return response(404, {
        message: "Shelter request not found.",
      });
    }

    if (bundle.status !== "AVAILABLE") {
      return response(409, {
        message: "Bundle is not available for reservation.",
      });
    }

    if (request.verified !== true) {
      return response(403, {
        message: "Shelter request has not been verified.",
      });
    }

    if (request.status !== "PENDING") {
      return response(409, {
        message: "Shelter request is not accepting allocations.",
      });
    }

    if (
      quantity > bundle.availableQuantity ||
      quantity > request.remainingQuantity
    ) {
      return response(409, {
        message: "Requested quantity exceeds available inventory or outstanding need.",
      });
    }

    const result = await createReservation({
      tableName: TABLE_NAME,
      bundleId,
      requestId,
      reservationId: randomUUID(),
      idempotencyKey,
      quantity,
      bundleVersion: bundle.version,
      requestVersion: request.version,
    });

    return response(result.duplicate ? 200 : 201, {
      message: result.duplicate
        ? "Reservation already exists."
        : "Reservation created successfully.",
      duplicate: result.duplicate,
      reservation: result.reservation,
    });
  } catch (error) {
    console.error("Reservation handler error:", error);

    if (error instanceof SyntaxError) {
      return response(400, {
        message: "Request body must contain valid JSON.",
      });
    }

    if (error.name === "TransactionCanceledException") {
      return response(409, {
        message: "Reservation could not be completed because the records changed. Refresh and try again.",
      });
    }

    return response(500, {
      message: "An internal server error occurred.",
    });
  }
}

module.exports = { handler };
