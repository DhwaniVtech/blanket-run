const {
  updateDonationStatus,
} = require("../repositories/donationStatusRepository");

async function donationStatusHandler(
  event,
  {
    updateStatus = updateDonationStatus,
  } = {}
) {
  try {
    // Identity must be supplied by trusted authentication middleware.
    const claims =
      event.requestContext?.authorizer?.claims ||
      event.requestContext?.authorizer?.jwt?.claims;

    const roles = claims?.["custom:role"] || claims?.role;

    if (!claims || roles !== "ADMIN") {
      return {
        statusCode: 403,
        body: JSON.stringify({
          message: "Administrator access required.",
        }),
      };
    }

    const body =
      typeof event.body === "string"
        ? JSON.parse(event.body)
        : event.body || {};

    const result = await updateStatus({
      donationId: event.pathParameters?.donationId,
      newStatus: body.newStatus,
      expectedVersion: body.expectedVersion,
    });

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: "Donation status updated successfully.",
        donation: result,
      }),
    };
  } catch (error) {
    if (error instanceof SyntaxError) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Invalid JSON body." }),
      };
    }

    const message = error.message || "";

    if (
      message.includes("Invalid donation ID") ||
      message.includes("Invalid expected version") ||
      message.includes("Invalid status transition")
    ) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message }),
      };
    }

    if (
      message.includes("Donation not found") ||
      message.includes("Donation was modified")
    ) {
      return {
        statusCode: message.includes("not found") ? 404 : 409,
        body: JSON.stringify({ message }),
      };
    }

    console.error("Donation status handler error:", error);

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Unable to update donation status.",
      }),
    };
  }
}

module.exports = { donationStatusHandler };