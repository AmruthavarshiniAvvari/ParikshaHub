"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.enqueueAdmitCardIfEligible = enqueueAdmitCardIfEligible;
async function enqueueAdmitCardIfEligible(tx, candidateId) {
    const [candidate, successfulPayment, existingCard] = await Promise.all([
        tx.candidate.findUnique({
            where: { id: candidateId },
            include: { allocation: true }
        }),
        tx.payment.findFirst({
            where: {
                candidateId,
                status: "SUCCESS"
            },
            orderBy: { createdAt: "asc" }
        }),
        tx.admitCard.findUnique({
            where: { candidateId }
        })
    ]);
    // An admit card requires both a successful payment and an allocation.
    if (!candidate?.allocation || !successfulPayment) {
        return;
    }
    // Do not generate the card again if it already exists.
    if (existingCard?.fileKey && existingCard.generatedAt) {
        return;
    }
    // The unique dedupeKey prevents duplicate generation events.
    await tx.outboxEvent.upsert({
        where: {
            dedupeKey: `admit-card:${candidateId}`
        },
        update: {},
        create: {
            eventType: "admit-card.generate",
            dedupeKey: `admit-card:${candidateId}`,
            payload: {
                candidateId,
                paymentId: successfulPayment.id
            }
        }
    });
}
