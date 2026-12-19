
import amqp from "amqplib";

const RABBITMQ_URL =
  process.env.RABBITMQ_URL ||
  "amqp://pariksha:pariksha_dev@localhost:5672";

const EXCHANGE = "parikshahub.events";

let channel: amqp.ConfirmChannel | null = null;

export async function getPaymentChannel() {
  if (channel) return channel;

  const connection = await amqp.connect(RABBITMQ_URL);
  channel = await connection.createConfirmChannel();

  await channel.assertExchange(EXCHANGE, "topic", {
    durable: true
  });

  return channel;
}

export async function publishEvent(
  routingKey: string,
  payload: object
) {
  const ch = await getPaymentChannel();

  ch.publish(
    EXCHANGE,
    routingKey,
    Buffer.from(JSON.stringify(payload)),
    {
      persistent: true,
      contentType: "application/json"
    }
  );

  await ch.waitForConfirms();
}

export async function publishPaymentEvent(payload: object) {
  await publishEvent("payment.success", payload);
}

export async function publishAdmitCardEvent(payload: object) {
  await publishEvent("admit-card.generate", payload);
}
