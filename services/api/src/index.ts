import dotenv from "dotenv";
import { expirePendingPayments } from "./services/paymentTimeoutService";
dotenv.config();

import app from "./app";
import { dispatchOutboxEvents } from "./services/outboxDispatcher";

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`ParikshaHub API running on port ${PORT}`);

  setInterval(() => {
    void dispatchOutboxEvents();
  }, 3000);

  setInterval(async () => {
    try {
      const expired = await expirePendingPayments();

      if (expired > 0) {
        console.log(`Expired ${expired} pending payment(s)`);
      }
    } catch (error) {
      console.error("Payment timeout check failed:", error);
    }
  }, 60 * 1000);
});