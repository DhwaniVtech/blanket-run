
const { randomUUID } = require("node:crypto");

const {
  PutCommand,
  GetCommand,
} = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");

async function createDonation({
  organizationName,
  organizationType,
  administratorName,
  designation,
  contactNumber,
  email,
  address,
  estimatedQuantity,
  blanketCondition,
  preferredPickupDate = null,
  additionalInformation = "",
  isTestData = false,
  tableName = process.env.TABLE_NAME || "BlanketRun",
  client = documentClient,
}) {
  const requiredFields = {
    organizationName,
    organizationType,
    administratorName,
    designation,
    contactNumber,
    email,
    address,
    blanketCondition,
  };

  for (const [field, value] of Object.entries(requiredFields)) {
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`${field} is required and must be a non-empty string.`);
    }
  }

  if (!Number.isSafeInteger(estimatedQuantity) || estimatedQuantity <= 0) {
    throw new Error("Estimated quantity must be a positive whole number.");
  }

  if (typeof isTestData !== "boolean") {
    throw new Error("isTestData must be a boolean.");
  }

  if (
    preferredPickupDate !== null &&
    typeof preferredPickupDate !== "string"
  ) {
    throw new Error("preferredPickupDate must be a string or null.");
  }

  if (typeof additionalInformation !== "string") {
    throw new Error("additionalInformation must be a string.");
  }

  const now = new Date().toISOString();

  const donationId = `DON-${now.slice(0, 4)}-${randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase()}`;

  const donation = {
    PK: `DONATION#${donationId}`,
    SK: "METADATA",
    entityType: "DONATION",

    donationId,
    organizationName: organizationName.trim(),
    organizationType,

    administratorName: administratorName.trim(),
    designation: designation.trim(),
    contactNumber: contactNumber.trim(),
    email: email.trim(),
    address: address.trim(),

    estimatedQuantity,
    verifiedQuantity: 0,
    blanketCondition,

    preferredPickupDate,
    additionalInformation: additionalInformation.trim(),

    status: "SUBMITTED",
    version: 1,

    isTestData,
    createdAt: now,
    updatedAt: now,
  };

  await client.send(
    new PutCommand({
      TableName: tableName,
      Item: donation,
      ConditionExpression:
        "attribute_not_exists(PK) AND attribute_not_exists(SK)",
    })
  );

  // Never expose private administrator or contact information here.
  return {
    donationId,
    organizationName: donation.organizationName,
    estimatedQuantity,
    status: donation.status,
    submittedAt: now,
  };
}

async function getDonationById({
  donationId,
  tableName = process.env.TABLE_NAME || "BlanketRun",
  client = documentClient,
}) {
  if (
    typeof donationId !== "string" ||
    !/^DON-\d{4}-[A-F0-9]{8}$/i.test(donationId)
  ) {
    throw new Error("Invalid donation ID.");
  }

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

  if (!result.Item) {
    return null;
  }

  const donation = result.Item;

  // Explicit allowlist: private fields are never returned.
  return {
    donationId: donation.donationId,
    organizationName: donation.organizationName,
    organizationType: donation.organizationType,
    estimatedQuantity: donation.estimatedQuantity,
    verifiedQuantity: donation.verifiedQuantity,
    blanketCondition: donation.blanketCondition,
    preferredPickupDate: donation.preferredPickupDate,
    status: donation.status,
    submittedAt: donation.createdAt,
    lastUpdatedAt: donation.updatedAt,
  };
}

module.exports = {
  createDonation,
  getDonationById,
};
