
const {
  GetCommand,
  UpdateCommand,
} = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");

const ALLOWED_TRANSITIONS = {
  SUBMITTED: ["CONTACTED"],
  CONTACTED: ["PICKUP_SCHEDULED"],
  PICKUP_SCHEDULED: [],
  COLLECTED: [],
};

async function updateDonationStatus({
  donationId,
  newStatus,
  expectedVersion,
  tableName = process.env.TABLE_NAME || "BlanketRun",
  client = documentClient,
}) {
  if (
    typeof donationId !== "string" ||
    !/^DON-\d{4}-[A-F0-9]{8}$/i.test(donationId)
  ) {
    throw new Error("Invalid donation ID.");
  }

  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new Error("Invalid expected version.");
  }

  const currentResult = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: `DONATION#${donationId}`,
        SK: "METADATA",
      },
      ConsistentRead: true,
    })
  );

  const donation = currentResult.Item;

  if (!donation) {
    throw new Error("Donation not found.");
  }

  if (donation.version !== expectedVersion) {
    throw new Error("Donation was modified. Refresh and try again.");
  }

  const allowedStatuses = ALLOWED_TRANSITIONS[donation.status] || [];

  if (!allowedStatuses.includes(newStatus)) {
    throw new Error(
      `Invalid status transition: ${donation.status} to ${newStatus}.`
    );
  }

  const now = new Date().toISOString();

  const result = await client.send(
    new UpdateCommand({
      TableName: tableName,
      Key: {
        PK: `DONATION#${donationId}`,
        SK: "METADATA",
      },
      UpdateExpression:
        "SET #status = :newStatus, " +
        "updatedAt = :now, " +
        "#version = #version + :one",
      ConditionExpression:
        "#status = :currentStatus AND #version = :expectedVersion",
      ExpressionAttributeNames: {
        "#status": "status",
        "#version": "version",
      },
      ExpressionAttributeValues: {
        ":newStatus": newStatus,
        ":currentStatus": donation.status,
        ":expectedVersion": expectedVersion,
        ":one": 1,
        ":now": now,
      },
      ReturnValues: "ALL_NEW",
    })
  );

  return {
    donationId,
    status: result.Attributes.status,
    version: result.Attributes.version,
    updatedAt: result.Attributes.updatedAt,
  };
}

module.exports = {
  updateDonationStatus,
};
