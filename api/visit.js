import { Redis } from "@upstash/redis";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({ error: "Method Not Allowed" });
    return;
  }

  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    res.status(500).json({ error: "Visitor counter is not configured." });
    return;
  }

  const ip =
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket?.remoteAddress ||
    "unknown";

  const today = new Date().toISOString().slice(0, 10);
  const visitorKey = `visitor:${ip}:${today}`;

  try {
    const redis = Redis.fromEnv();
    const firstVisitToday = await redis.set(visitorKey, "1", { nx: true, ex: 86400 });

    let count;
    if (firstVisitToday === "OK") {
      count = await redis.incr("portfolio-visits");
    } else {
      count = (await redis.get("portfolio-visits")) || 0;
    }

    count = Number(count);
    if (!Number.isFinite(count)) {
      count = 0;
    }

    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ count });

  } catch (err) {
    res.status(500).json({
      error: err.message,
    });
  }
}