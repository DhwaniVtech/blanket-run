
const {
  rerouteReservation,
} = require("../repositories/rerouteRepository");

function parseBody(event) {
  if (!event.body) return {};

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;

  try {
    return JSON.parse(rawBody);
  } catch {
    const error = new Error("Request body must be valid JSON");
    error.statusCode = 400;
    throw error;
  }
}

function getTrustedVolunteer(event) {
  const claims =
    event.requestContext?.authorizer?.claims ||
    event.requestContext?.authorizer?.jwt?.claims;

  if (!claims) {
    const error = new Error("Authentication required");
    error.statusCode = 401;
    throw error;
  }

  const role = claims["custom:role"] || claims.role;

  if (!["VOLUNTEER", "ADMIN"].includes(role)) {
    const error = new Error("Insufficient permissions");
    error.statusCode = 403;
    throw error;
  }

  const volunteerId =
    claims.sub ||
    claims.username ||
    claims["cognito:username"];

  if (!volunteerId) {
    const error = new Error("Volunteer identity is missing");
    error.statusCode = 401;
    throw error;
  }

  return volunteerId;
}

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  };
}

function createRerouteHandler({
  reroute = rerouteReservation,
} = {}) {
  return async function handler(event) {
    try {
      const volunteerId = getTrustedVolunteer(event);
      const body = parseBody(event);

      const reservationId =
        event.pathParameters?.reservationId;

      if (
        typeof reservationId !== "string" ||
        !reservationId.trim()
      ) {
        return response(400, {
          message: "Reservation ID is required",
        });
      }

      const allowedFields = [
        "targetRequestId",
        "quantity",
        "expectedVersion",
      ];

      const unexpectedFields = Object.keys(body).filter(
        (field) => !allowedFields.includes(field)
      );

      if (unexpectedFields.length > 0) {
        return response(400, {
          message: "Request contains unsupported fields",
          fields: unexpectedFields,
        });
      }

      const {
        targetRequestId,
        quantity,
        expectedVersion,
      } = body;

      if (
        typeof targetRequestId !== "string" ||
        !targetRequestId.trim()
      ) {
        return response(400, {
          message: "A valid targetRequestId is required",
        });
      }

      if (
        !Number.isSafeInteger(quantity) ||
        quantity <= 0
      ) {
        return response(400, {
          message: "Quantity must be a positive whole number",
        });
      }

      if (
        !Number.isSafeInteger(expectedVersion) ||
        expectedVersion < 1
      ) {
        return response(400, {
          message: "A valid expectedVersion is required",
        });
      }

      const headers = event.headers || {};

      const idempotencyKey =
        headers["idempotency-key"] ||
        headers["Idempotency-Key"];

      if (
        typeof idempotencyKey !== "string" ||
        !idempotencyKey.trim()
      ) {
        return response(400, {
          message: "A valid Idempotency-Key header is required",
        });
      }

      const result = await reroute({
        reservationId,
        targetRequestId,
        rerouteQuantity: quantity,
        volunteerId,
        expectedVersion,
        idempotencyKey,
        timestamp: new Date().toISOString(),
      });

      return response(result.duplicate ? 200 : 201, {
        message: result.duplicate
          ? "Reroute already processed"
          : "Reservation rerouted successfully",
        duplicate: result.duplicate,
        rerouteQuantity: result.rerouteQuantity,
        isFullReroute: result.isFullReroute,
        originalReservation: result.originalReservation,
        reroutedReservation: result.reroutedReservation,
      });
    } catch (error) {
      const statusCode =
        error.statusCode ||
        (error.name === "ConditionalCheckFailedException" ||
        error.name === "TransactionCanceledException"
          ? 409
          : error.message === "Reservation not found" ||
              error.message === "Source shelter request not found" ||
              error.message === "Destination shelter request not found"
            ? 404
            : 500);

      return response(statusCode, {
        message:
          statusCode === 500
            ? "Internal server error"
            : error.message,
      });
    }
  };
}

module.exports = {
  createRerouteHandler,
};
