
const {
  createDonation,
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

function createDonationHandler(
  donationCreator = createDonation
) {
  return async function handler(event = {}) {
    try {
      let body;

      try {
        body =
          typeof event.body === "string"
            ? JSON.parse(event.body)
            : event.body;
      } catch {
        return response(400, {
          message: "Request body must contain valid JSON.",
        });
      }

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
      ) {
        return response(400, {
          message: "Request body must be a valid JSON object.",
        });
      }

      const requiredFields = [
        "organizationName",
        "organizationType",
        "administratorName",
        "designation",
        "contactNumber",
        "email",
        "address",
        "estimatedQuantity",
        "blanketCondition",
      ];

      const missingFields = requiredFields.filter((field) => {
        const value = body[field];

        return (
          value === undefined ||
          value === null ||
          (typeof value === "string" && value.trim() === "")
        );
      });

      if (missingFields.length > 0) {
        return response(400, {
          message: "Some required fields are missing.",
          missingFields,
        });
      }

      const stringFields = [
        "organizationName",
        "administratorName",
        "designation",
        "contactNumber",
        "email",
        "address",
      ];

      if (
        stringFields.some(
          (field) => typeof body[field] !== "string"
        )
      ) {
        return response(400, {
          message: "Text fields must contain strings.",
        });
      }

      const organizationTypes = [
        "RESIDENTIAL_SOCIETY",
        "COLONY",
        "NGO",
        "COMPANY",
        "INDIVIDUAL",
        "OTHER",
      ];

      const blanketConditions = ["NEW", "GENTLY_USED"];

      if (!organizationTypes.includes(body.organizationType)) {
        return response(400, {
          message: "Invalid organization type.",
        });
      }

      if (!blanketConditions.includes(body.blanketCondition)) {
        return response(400, {
          message: "Invalid blanket condition.",
        });
      }

      if (
        !Number.isSafeInteger(body.estimatedQuantity) ||
        body.estimatedQuantity <= 0
      ) {
        return response(400, {
          message: "Estimated quantity must be a positive whole number.",
        });
      }

      const email = body.email.trim();
      const contactNumber = body.contactNumber.trim();

      if (
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        return response(400, {
          message: "Please provide a valid email address.",
        });
      }

      if (!/^\+?[0-9\s()-]{10,20}$/.test(contactNumber)) {
        return response(400, {
          message: "Please provide a valid contact number.",
        });
      }

      const donation = await donationCreator({
        organizationName: body.organizationName.trim(),
        organizationType: body.organizationType,
        administratorName: body.administratorName.trim(),
        designation: body.designation.trim(),
        contactNumber,
        email,
        address: body.address.trim(),
        estimatedQuantity: body.estimatedQuantity,
        blanketCondition: body.blanketCondition,
        preferredPickupDate: body.preferredPickupDate || null,
        additionalInformation:
          typeof body.additionalInformation === "string"
            ? body.additionalInformation.trim()
            : "",
      });

      return response(201, {
        message: "Donation offer submitted successfully.",
        donation,
      });
    } catch (error) {
      console.error("Donation handler error:", error);

      return response(500, {
        message: "Unable to submit donation offer.",
      });
    }
  };
}

const handler = createDonationHandler();

module.exports = {
  handler,
  createDonationHandler,
};
