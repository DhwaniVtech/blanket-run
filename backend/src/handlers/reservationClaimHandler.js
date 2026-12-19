
const {
  claimReservation,
} = require("../repositories/reservationRepository");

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

function createReservationClaimHandler({
  claim = claimReservation,
} = {}) {
  return async function handler(event) {
    try {
      const volunteerId = getTrustedVolunteer(event);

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

      const result = await claim({
        reservationId,
        volunteerId,
        claimedAt: new Date().toISOString(),
      });

      return response(200, {
        message: "Reservation claimed successfully",
        duplicate: result.duplicate,
        reservation: {
          reservationId: result.reservation.reservationId,
          status: result.reservation.status,
          quantity: result.reservation.quantity,
          version: result.reservation.version,
          claimedAt: result.reservation.claimedAt,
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
  createReservationClaimHandler,
};
