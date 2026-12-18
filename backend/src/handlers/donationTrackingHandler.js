
const {
  getDonationById,
} = require("../repositories/donationRepository");

function response(statusCode, data) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  };
}

function createDonationTrackingHandler(
  donationFinder = getDonationById
) {
  return async function handler(event = {}) {
    try {
      const donationId = event.pathParameters?.donationId;

      if (
        typeof donationId !== "string" ||
        !/^DON-\d{4}-[A-F0-9]{8}$/i.test(donationId)
      ) {
        return response(400, {
          message: "A valid donation ID is required.",
        });
      }

      const donation = await donationFinder({ donationId });

      if (!donation) {
        return response(404, {
          message: "Donation record not found.",
        });
      }

      return response(200, {
        message: "Donation details retrieved successfully.",
        donation,
      });
    } catch (error) {
      console.error("Donation tracking error:", error);

      return response(500, {
        message: "Unable to retrieve donation details.",
      });
    }
  };
}

const handler = createDonationTrackingHandler();

module.exports = {
  handler,
  createDonationTrackingHandler,
};
