const { ScanCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");

async function getAvailableInventory({
  tableName = process.env.TABLE_NAME || "BlanketRun",
  client = documentClient,
}) {
  const bundles = [];
  let lastEvaluatedKey;

  // Read every page so the summary includes all matching bundles.
  do {
    const result = await client.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression:
          "entityType = :bundleType " +
          "AND #status = :available " +
          "AND availableQuantity > :zero " +
          "AND isTestData = :false",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":bundleType": "BUNDLE",
          ":available": "AVAILABLE",
          ":zero": 0,
          ":false": false,
        },
        ExclusiveStartKey: lastEvaluatedKey,
        ProjectionExpression:
          "bundleId, donationId, totalQuantity, availableQuantity, " +
          "reservedQuantity, deliveredQuantity, #status, createdAt",
      })
    );

    bundles.push(...(result.Items || []));
    lastEvaluatedKey = result.LastEvaluatedKey;
  } while (lastEvaluatedKey);

  const totalAvailable = bundles.reduce(
    (total, bundle) => total + bundle.availableQuantity,
    0
  );

  const totalReserved = bundles.reduce(
    (total, bundle) => total + bundle.reservedQuantity,
    0
  );

  const totalDelivered = bundles.reduce(
    (total, bundle) => total + bundle.deliveredQuantity,
    0
  );

  return {
    bundleCount: bundles.length,
    totalAvailable,
    totalReserved,
    totalDelivered,
    bundles,
  };
}

module.exports = {
  getAvailableInventory,
};