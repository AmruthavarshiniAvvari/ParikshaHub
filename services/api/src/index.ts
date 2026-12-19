import dotenv from "dotenv";
dotenv.config();

import app from "./app";
import { dispatchOutboxEvents } from "./services/outboxDispatcher";

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`ParikshaHub API running on port ${PORT}`);

  setInterval(() => {
    void dispatchOutboxEvents();
  }, 3000);
});
