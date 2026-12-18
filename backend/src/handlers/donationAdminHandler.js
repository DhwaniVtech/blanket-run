const {
  getDonationForAdmin,
} = require("../repositories/donationAdminRepository");

async function donationAdminHandler(
  event,
  {
    getDonation = getDonationForAdmin,
  } = {}
) {
  try {
    const claims =
      event.requestContext?.authorizer?.claims ||
      event.requestContext?.authorizer?.jwt?.claims;

    const role = claims?.["custom:role"] || claims?.role;

    if (!claims || role !== "ADMIN") {
      return {
        statusCode: 403,
        body: JSON.stringify({
          message: "Administrator access required.",
        }),
      };
    }

    const donationId = event.pathParameters?.donationId;

    const donation = await getDonation({ donationId });

    if (!donation) {
      return {
        statusCode: 404,
        body: JSON.stringify({
          message: "Donation not found.",
        }),
      };
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        donation,
      }),
    };
  } catch (error) {
    if (error.message === "Invalid donation ID.") {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: error.message,
        }),
      };
    }

    console.error("Donation admin handler error:", error);

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Unable to retrieve donation details.",
      }),
    };
  }
}

module.exports = { donationAdminHandler };