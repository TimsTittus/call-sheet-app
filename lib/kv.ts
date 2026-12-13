import { Redis } from '@upstash/redis';

export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

// Store/read whole CallSheet objects with key `sheet:${id}`.
// @upstash/redis serializes/deserializes JSON automatically.
