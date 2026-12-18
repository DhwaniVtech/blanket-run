const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const { documentClient } = require("./dynamoDBClient");

async function getDonationForAdmin({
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

  return {
    donationId: donation.donationId,
    organizationName: donation.organizationName,
    organizationType: donation.organizationType,
    administratorName: donation.administratorName,
    designation: donation.designation,
    contactNumber: donation.contactNumber,
    email: donation.email,
    address: donation.address,
    estimatedQuantity: donation.estimatedQuantity,
    verifiedQuantity: donation.verifiedQuantity,
    blanketCondition: donation.blanketCondition,
    preferredPickupDate: donation.preferredPickupDate,
    additionalInformation: donation.additionalInformation,
    status: donation.status,
    version: donation.version,
    createdAt: donation.createdAt,
    updatedAt: donation.updatedAt,
    inventoryBundleId: donation.inventoryBundleId || null,
  };
}

module.exports = { getDonationForAdmin };