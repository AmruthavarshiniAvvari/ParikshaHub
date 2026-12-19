"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const amqplib_1 = __importDefault(require("amqplib"));
const dotenv_1 = __importDefault(require("dotenv"));
const client_1 = require("../../../services/api/src/generated/prisma/client");
const admitCardOutbox_1 = require("../../../services/api/src/services/admitCardOutbox");
dotenv_1.default.config({ path: "../../services/api/.env" });
const prisma = new client_1.PrismaClient();
const RABBITMQ_URL = process.env.RABBITMQ_URL ||
    "amqp://pariksha:pariksha_dev@localhost:5672";
const EXCHANGE = "parikshahub.events";
const QUEUE = "payment.success.queue";
const ROUTING_KEY = "payment.success";
function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
async function processPaymentEvent(event) {
    if (!event.eventId || !event.paymentId) {
        throw new Error("Invalid payment event");
    }
    await prisma.$transaction(async (tx) => {
        const existing = await tx.processedEvent.findUnique({
            where: { eventId: event.eventId }
        });
        if (existing) {
            return;
        }
        const payment = await tx.payment.findUnique({
            where: { id: event.paymentId }
        });
        if (!payment || payment.status !== "SUCCESS") {
            throw new Error("Successful payment record not found");
        }
        // Supports payment-first flow:
        // if allocation already exists, enqueue admit-card generation.
        await (0, admitCardOutbox_1.enqueueAdmitCardIfEligible)(tx, payment.candidateId);
        await tx.processedEvent.create({
            data: {
                eventId: event.eventId,
                eventType: "payment.success"
            }
        });
    });
}
async function runWorkerSession() {
    const separator = RABBITMQ_URL.includes("?") ? "&" : "?";
    const connection = await amqplib_1.default.connect(`${RABBITMQ_URL}${separator}heartbeat=30`);
    let closeSession;
    const sessionClosed = new Promise(resolve => {
        closeSession = resolve;
    });
    connection.on("error", error => {
        console.error("RabbitMQ connection error:", error.message);
    });
    connection.once("close", () => {
        console.warn("RabbitMQ connection closed.");
        closeSession();
    });
    const channel = await connection.createChannel();
    channel.on("error", error => {
        console.error("RabbitMQ channel error:", error.message);
    });
    channel.once("close", () => {
        console.warn("RabbitMQ channel closed.");
        closeSession();
    });
    await channel.assertExchange(EXCHANGE, "topic", {
        durable: true
    });
    await channel.assertQueue(QUEUE, {
        durable: true
    });
    await channel.bindQueue(QUEUE, EXCHANGE, ROUTING_KEY);
    await channel.prefetch(1);
    console.log("Payment worker connected and waiting for events...");
    await channel.consume(QUEUE, async (message) => {
        if (!message)
            return;
        try {
            const event = JSON.parse(message.content.toString());
            await processPaymentEvent(event);
            console.log(`Processed event: ${event.eventId}`);
            try {
                channel.ack(message);
            }
            catch (error) {
                console.error("Could not acknowledge message:", error);
            }
        }
        catch (error) {
            console.error("Payment worker processing error:", error);
            try {
                channel.nack(message, false, true);
            }
            catch (ackError) {
                console.error("Could not requeue message:", ackError);
            }
        }
    });
    await sessionClosed;
    try {
        await channel.close();
    }
    catch {
        // Channel may already be closed.
    }
    try {
        await connection.close();
    }
    catch {
        // Connection may already be closed.
    }
}
async function startWorker() {
    while (true) {
        try {
            await runWorkerSession();
        }
        catch (error) {
            console.error("Payment worker session failed:", error);
        }
        console.log("Reconnecting to RabbitMQ in 5 seconds...");
        await delay(5000);
    }
}
startWorker().catch(async (error) => {
    console.error("Fatal payment worker error:", error);
    await prisma.$disconnect();
    process.exit(1);
});
