
const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");

const DELIVERY_REFERENCE_PATTERN = /^DEL-\d{4}-[A-F0-9]{8}$/;

async function getPublicDelivery({
  deliveryReference,
  tableName = "BlanketRun",
  client = documentClient,
}) {
  if (
    typeof deliveryReference !== "string" ||
    !deliveryReference.trim()
  ) {
    throw new Error("Delivery reference is required");
  }

  const normalizedReference = deliveryReference.trim().toUpperCase();

  if (!DELIVERY_REFERENCE_PATTERN.test(normalizedReference)) {
    throw new Error("Invalid delivery reference");
  }

  const result = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: `PUBLIC_DELIVERY#${normalizedReference}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  const item = result.Item;

  if (
    !item ||
    item.entityType !== "PUBLIC_DELIVERY" ||
    item.deliveryReference !== normalizedReference ||
    item.status !== "DELIVERED" ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity <= 0 ||
    typeof item.deliveredAt !== "string"
  ) {
    return null;
  }

  // Explicit allowlist: never return the raw DynamoDB item.
  return {
    deliveryReference: item.deliveryReference,
    status: item.status,
    quantity: item.quantity,
    deliveredAt: item.deliveredAt,
  };
}

module.exports = {
  getPublicDelivery,
  DELIVERY_REFERENCE_PATTERN,
};
