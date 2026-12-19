import { createClient } from "redis";

const redis = createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379",
});

redis.on("error", (error) => {
  console.error("Redis connection error:", error.message);
});

let connectionPromise: Promise<void> | null = null;

export async function getRedisClient() {
  if (!redis.isOpen) {
    if (!connectionPromise) {
      connectionPromise = redis.connect().then(() => undefined).finally(() => {
        connectionPromise = null;
      });
    }

    await connectionPromise;
  }

  return redis;
}

export default redis;
