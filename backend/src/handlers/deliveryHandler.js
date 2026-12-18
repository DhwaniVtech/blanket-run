
const {
  updateDeliveryStatus,
} = require("../repositories/deliveryRepository");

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

function createDeliveryHandler({
  updateStatus = updateDeliveryStatus,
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
        "nextStatus",
        "expectedVersion",
        "idempotencyKey",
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
        nextStatus,
        expectedVersion,
        idempotencyKey,
      } = body;

      if (
        !["PICKED_UP", "IN_TRANSIT", "DELIVERED"].includes(
          nextStatus
        )
      ) {
        return response(400, {
          message: "Invalid delivery status",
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

      if (
        typeof idempotencyKey !== "string" ||
        !idempotencyKey.trim()
      ) {
        return response(400, {
          message: "A valid idempotencyKey is required",
        });
      }

      const result = await updateStatus({
        reservationId,
        nextStatus,
        expectedVersion,
        volunteerId,
        idempotencyKey,
        timestamp: new Date().toISOString(),
      });

      return response(200, {
        message: result.duplicate
          ? "Delivery update already processed"
          : "Delivery status updated successfully",
        duplicate: result.duplicate,
        reservation: {
          reservationId: result.reservation.reservationId,
          status: result.reservation.status,
          version: result.reservation.version,
          quantity: result.reservation.quantity,
          deliveryReference:
            result.reservation.deliveryReference || null,
          pickedUpAt: result.reservation.pickedUpAt || null,
          inTransitAt: result.reservation.inTransitAt || null,
          deliveredAt: result.reservation.deliveredAt || null,
        },
      });
    } catch (error) {
      const statusCode =
        error.statusCode ||
        (error.name === "ConditionalCheckFailedException" ||
        error.name === "TransactionCanceledException"
          ? 409
          : error.message === "Reservation not found"
            ? 404
            : error.message ===
                "Invalid delivery status transition" ||
              error.message === "Reservation version conflict"
              ? 409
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
  createDeliveryHandler,
};
