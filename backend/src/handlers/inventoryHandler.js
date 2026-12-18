const {
  getAvailableInventory,
} = require("../repositories/inventoryRepository");

async function inventoryHandler(
  event,
  {
    getInventory = getAvailableInventory,
  } = {}
) {
  try {
    const inventory = await getInventory();

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: "Inventory retrieved successfully.",
        inventory,
      }),
    };
  } catch (error) {
    console.error("Inventory handler error:", error);

    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: "Unable to retrieve inventory.",
      }),
    };
  }
}

module.exports = { inventoryHandler };