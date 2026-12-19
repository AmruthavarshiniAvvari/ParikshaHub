
import prisma from "../config/database";
import {
  publishPaymentEvent,
  publishAdmitCardEvent
} from "./paymentPublisher";

let running = false;

export async function dispatchOutboxEvents() {
  if (running) return;

  running = true;

  try {
    const events = await prisma.outboxEvent.findMany({
      where: { published: false },
      orderBy: { createdAt: "asc" },
      take: 50
    });

    for (const event of events) {
      try {
        const payload = {
          eventId: event.id,
          ...(event.payload as Record<string, unknown>)
        };

        if (event.eventType === "payment.success") {
          await publishPaymentEvent(payload);
        } else if (event.eventType === "admit-card.generate") {
          await publishAdmitCardEvent(payload);
        } else {
          throw new Error(`Unsupported event type: ${event.eventType}`);
        }

        await prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            published: true,
            publishedAt: new Date()
          }
        });

        console.log(`Published ${event.eventType}: ${event.id}`);
      } catch (error) {
        console.error(`Failed to publish event ${event.id}:`, error);
      }
    }
  } finally {
    running = false;
  }
}
