
const {
  DynamoDBClient,
} = require("@aws-sdk/client-dynamodb");

const {
  DynamoDBDocumentClient,
} = require("@aws-sdk/lib-dynamodb");

const {
  fromIni,
} = require("@aws-sdk/credential-providers");

const isRunningOnLambda = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || "ap-southeast-2",

  // Locally, use our named AWS profile.
  // On Lambda, use the automatically supplied execution role.
  ...(!isRunningOnLambda && {
    credentials: fromIni({
      profile: "blanket-run-dev",
    }),
  }),
});

const documentClient = DynamoDBDocumentClient.from(client, {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});

module.exports = { client, documentClient };
