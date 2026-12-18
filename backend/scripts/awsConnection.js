
const {
  DescribeTableCommand,
} = require("@aws-sdk/client-dynamodb");

const { client } = require("../src/repositories/dynamoDBClient");

async function testConnection() {
  try {
    const response = await client.send(
      new DescribeTableCommand({
        TableName: "BlanketRun",
      })
    );

    console.log("AWS connection successful!");
    console.log("Table:", response.Table.TableName);
    console.log("Status:", response.Table.TableStatus);
  } catch (error) {
    console.error("AWS connection failed:", error.name);
    console.error(error.message);
  }
}

testConnection();
