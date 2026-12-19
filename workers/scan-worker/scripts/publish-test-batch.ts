import amqp from "amqplib";
import dotenv from "dotenv";

dotenv.config({ path: "../../services/api/.env" });
dotenv.config();

async function main() {
  const connection = await amqp.connect(
    process.env.RABBITMQ_URL ||
    "amqp://pariksha:pariksha_dev@localhost:5672"
  );

  const channel = await connection.createChannel();

  await channel.assertExchange("parikshahub.events", "topic", {
    durable: true
  });

  const event = {
    batchKey: "SCAN-RECOVERY-TEST-001",
    files: [
      {
        fileName: "sheet-001.txt",
        contentBase64: Buffer.from("Test scan sheet one").toString("base64")
      },
      {
        fileName: "sheet-002.txt",
        contentBase64: Buffer.from("Test scan sheet two").toString("base64")
      }
    ]
  };

  channel.publish(
    "parikshahub.events",
    "scan.batch.upload",
    Buffer.from(JSON.stringify(event)),
    { persistent: true }
  );

  console.log("Published scan test batch:", event.batchKey);

  await channel.close();
  await connection.close();
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
