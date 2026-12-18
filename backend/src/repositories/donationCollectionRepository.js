
const { randomUUID } = require("node:crypto");

const {
  GetCommand,
  TransactWriteCommand,
} = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");

async function collectDonation({
  donationId,
  verifiedQuantity,
  tableName = process.env.TABLE_NAME || "BlanketRun",
  client = documentClient,
}) {
  // 1. Validate input.
  if (
    typeof donationId !== "string" ||
    !/^DON-\d{4}-[A-F0-9]{8}$/i.test(donationId)
  ) {
    throw new Error("Invalid donation ID.");
  }

  if (
    !Number.isSafeInteger(verifiedQuantity) ||
    verifiedQuantity <= 0
  ) {
    throw new Error(
      "Verified quantity must be a positive whole number."
    );
  }

  // 2. Read the donation using a strongly consistent read.
  const result = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: `DONATION#${donationId}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  const donation = result.Item;

  if (!donation) {
    throw new Error("Donation not found.");
  }

  // 3. Handle a retry after a successful conversion.
  if (donation.status === "COLLECTED" && donation.inventoryBundleId) {
    if (donation.verifiedQuantity !== verifiedQuantity) {
      throw new Error(
        "Donation was already collected with a different verified quantity."
      );
    }

    return {
      donationId,
      bundleId: donation.inventoryBundleId,
      verifiedQuantity: donation.verifiedQuantity,
      status: "COLLECTED",
      duplicate: true,
    };
  }

  // 4. Only scheduled donations can be physically collected.
  if (donation.status !== "PICKUP_SCHEDULED") {
    throw new Error(
      "Donation must have PICKUP_SCHEDULED status before collection."
    );
  }

  if (!Number.isSafeInteger(donation.version) || donation.version < 1) {
    throw new Error("Donation has an invalid version.");
  }

  const now = new Date().toISOString();

  const bundleId = `BLK-${now.slice(0, 4)}-${randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase()}`;

  // 5. Create inventory using the existing reservation bundle schema.
  const bundle = {
    PK: `BUNDLE#${bundleId}`,
    SK: "METADATA",
    entityType: "BUNDLE",

    bundleId,
    donationId,

    totalQuantity: verifiedQuantity,
    availableQuantity: verifiedQuantity,
    reservedQuantity: 0,
    deliveredQuantity: 0,

    version: 1,
    status: "AVAILABLE",

    isTestData: donation.isTestData === true,

    createdAt: now,
    updatedAt: now,
  };

  // 6. Atomically update donation and create inventory.
  await client.send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: tableName,
            Key: {
              PK: `DONATION#${donationId}`,
              SK: "METADATA",
            },
            UpdateExpression:
              "SET #status = :collected, " +
              "verifiedQuantity = :quantity, " +
              "inventoryBundleId = :bundleId, " +
              "collectedAt = :now, " +
              "updatedAt = :now, " +
              "#version = #version + :one",
            ConditionExpression:
              "#status = :scheduled AND #version = :expectedVersion",
            ExpressionAttributeNames: {
              "#status": "status",
              "#version": "version",
            },
            ExpressionAttributeValues: {
              ":collected": "COLLECTED",
              ":scheduled": "PICKUP_SCHEDULED",
              ":quantity": verifiedQuantity,
              ":bundleId": bundleId,
              ":now": now,
              ":one": 1,
              ":expectedVersion": donation.version,
            },
          },
        },
        {
          Put: {
            TableName: tableName,
            Item: bundle,
            ConditionExpression:
              "attribute_not_exists(PK) AND attribute_not_exists(SK)",
          },
        },
      ],
    })
  );

  return {
    donationId,
    bundleId,
    verifiedQuantity,
    status: "COLLECTED",
    duplicate: false,
  };
}

module.exports = {
  collectDonation,
};
