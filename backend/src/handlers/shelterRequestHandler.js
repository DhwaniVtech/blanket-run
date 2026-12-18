
const {
  createShelterRequest,
} = require("../repositories/shelterRequestRepository");

const VALIDATION_ERROR_MESSAGES = [
  "shelterId is required",
  "shelterName is required",
  "Requested quantity must be",
  "Available stock must be",
  "Average daily consumption must be",
  "Additional information must be",
  "isTestData must be",
];

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  };
}

function parseRequestBody(event) {
  if (!event || typeof event.body !== "string") {
    throw new Error("Request body is required and must be valid JSON.");
  }

  let rawBody = event.body;

  if (event.isBase64Encoded) {
    rawBody = Buffer.from(rawBody, "base64").toString("utf8");
  }

  let body;

  try {
    body = JSON.parse(rawBody);
  } catch {
    throw new Error("Request body must contain valid JSON.");
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    throw new Error("Request body must be a JSON object.");
  }

  return body;
}

function isValidationError(error) {
  return VALIDATION_ERROR_MESSAGES.some((message) =>
    error.message.startsWith(message)
  );
}

function createShelterRequestHandler({
  createShelterRequest: createRequest = createShelterRequest,
} = {}) {
  return async function shelterRequestHandler(event) {
    let body;

    try {
      body = parseRequestBody(event);
    } catch (error) {
      return response(400, {
        message: error.message,
      });
    }

    // Explicit allowlist: caller cannot set urgency, verification,
    // allocation status, version, or isTestData.
    const requestData = {
      shelterId: body.shelterId,
      shelterName: body.shelterName,
      requestedQuantity: body.requestedQuantity,
      availableStock: body.availableStock,
      averageDailyConsumption: body.averageDailyConsumption,
      additionalInformation: body.additionalInformation ?? "",
    };

    try {
      const result = await createRequest(requestData);

      return response(201, {
        message: "Shelter request submitted successfully.",
        request: result,
      });
    } catch (error) {
      if (isValidationError(error)) {
        return response(400, {
          message: error.message,
        });
      }

      if (error.name === "ConditionalCheckFailedException") {
        return response(409, {
          message: "A request with this identifier already exists.",
        });
      }

      console.error("Shelter request submission failed:", error);

      return response(500, {
        message: "Unable to submit shelter request.",
      });
    }
  };
}

const handler = createShelterRequestHandler();

module.exports = {
  handler,
  createShelterRequestHandler,
};
