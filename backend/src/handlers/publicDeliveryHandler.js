
const {
  getPublicDelivery,
} = require("../repositories/publicDeliveryRepository");

function createPublicDeliveryHandler({
  getDelivery = getPublicDelivery,
} = {}) {
  return async function handler(event = {}) {
    const method =
      event.httpMethod ||
      event.requestContext?.http?.method;

    if (method && method.toUpperCase() !== "GET") {
      return {
        statusCode: 405,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: "Method not allowed",
        }),
      };
    }

    const deliveryReference =
      event.pathParameters?.deliveryReference ||
      event.queryStringParameters?.deliveryReference;

    if (
      typeof deliveryReference !== "string" ||
      !deliveryReference.trim()
    ) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: "Delivery reference is required",
        }),
      };
    }

    try {
      const delivery = await getDelivery({
        deliveryReference,
      });

      if (!delivery) {
        return {
          statusCode: 404,
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: "Delivery record not found",
          }),
        };
      }

      return {
        statusCode: 200,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          delivery,
        }),
      };
    } catch (error) {
      if (error.message === "Invalid delivery reference") {
        return {
          statusCode: 400,
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: "Invalid delivery reference",
          }),
        };
      }

      return {
        statusCode: 500,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: "Unable to retrieve delivery record",
        }),
      };
    }
  };
}

const handler = createPublicDeliveryHandler();

module.exports = {
  handler,
  createPublicDeliveryHandler,
};
