import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

// Ensure WebSocket works in Node.js (local dev, scripts, Vitest) as well as Edge/Serverless
if (typeof globalThis.WebSocket === "undefined") {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ws = require("ws");
  neonConfig.webSocketConstructor = ws;
}

let poolInstance: Pool | null = null;

export function getPool(): Pool {
  if (!poolInstance) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL is not set");
    }
    poolInstance = new Pool({ connectionString: url });
  }
  return poolInstance;
}

export const db = new Proxy({} as ReturnType<typeof drizzle<typeof schema>>, {
  get(_target, prop) {
    const instance = drizzle(getPool(), { schema });
    return Reflect.get(instance, prop, instance);
  },
});

export type DbClient = ReturnType<typeof drizzle<typeof schema>>;
