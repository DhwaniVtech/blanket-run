
const {
  verifyShelterRequest,
} = require("../repositories/shelterVerificationRepository");

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  };
}

function getTrustedClaims(event) {
  const authorizer = event?.requestContext?.authorizer;

  return (
    authorizer?.claims ||
    authorizer?.jwt?.claims ||
    null
  );
}

function getRole(claims) {
  return claims?.["custom:role"] || claims?.role || null;
}

function getVerifierIdentity(claims) {
  return (
    claims?.sub ||
    claims?.username ||
    claims?.["cognito:username"] ||
    null
  );
}

function createShelterVerificationHandler({
  verifyRequest = verifyShelterRequest,
} = {}) {
  return async function shelterVerificationHandler(event) {
    const claims = getTrustedClaims(event);

    if (!claims) {
      return response(401, {
        message: "Authentication is required.",
      });
    }

    const role = getRole(claims);

    if (!["ADMIN", "VOLUNTEER"].includes(role)) {
      return response(403, {
        message: "You are not authorized to verify shelter requests.",
      });
    }

    const verifiedBy = getVerifierIdentity(claims);

    if (!verifiedBy) {
      return response(401, {
        message: "Authenticated verifier identity is missing.",
      });
    }

    let body;

    try {
      if (typeof event?.body !== "string") {
        return response(400, {
          message: "Request body is required.",
        });
      }

      let rawBody = event.body;

      if (event.isBase64Encoded) {
        rawBody = Buffer.from(rawBody, "base64").toString("utf8");
      }

      body = JSON.parse(rawBody);

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return response(400, {
          message: "Request body must be a JSON object.",
        });
      }
    } catch {
      return response(400, {
        message: "Request body must contain valid JSON.",
      });
    }

    try {
      const result = await verifyRequest({
        requestId: body.requestId,
        verifiedAvailableStock: body.verifiedAvailableStock,
        averageDailyConsumption: body.averageDailyConsumption,
        expectedVersion: body.expectedVersion,
        verifiedBy,
      });

      return response(200, {
        message: "Shelter request verified successfully.",
        request: result,
      });
    } catch (error) {
      if (
        error.message.startsWith("Invalid request ID.") ||
        error.message.startsWith("Verified available stock") ||
        error.message.startsWith("Average daily consumption") ||
        error.message.startsWith("Expected version") ||
        error.message.startsWith("Verifier identity") ||
        error.message.startsWith("Shelter request is not eligible")
      ) {
        return response(400, {
          message: error.message,
        });
      }

      if (error.message === "Shelter request not found.") {
        return response(404, {
          message: error.message,
        });
      }

      if (error.message === "Shelter request version conflict.") {
        return response(409, {
          message: error.message,
        });
      }

      if (error.name === "ConditionalCheckFailedException") {
        return response(409, {
          message: "Shelter request changed. Refresh and try again.",
        });
      }

      console.error("Shelter request verification failed:", error);

      return response(500, {
        message: "Unable to verify shelter request.",
      });
    }
  };
}

const handler = createShelterVerificationHandler();

module.exports = {
  handler,
  createShelterVerificationHandler,
};
