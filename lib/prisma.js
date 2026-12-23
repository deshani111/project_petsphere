
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client.js";
import { neonConfig } from "@neondatabase/serverless";
import WebSocket from "ws";

// Configure WebSocket support for Neon.
neonConfig.webSocketConstructor = WebSocket;

const globalForPrisma = globalThis;
let productionPrisma;

export function getPrismaClient() {
  if (productionPrisma) return productionPrisma;
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  const isolatedUrl = process.env.PETSPHERE_E2E_DATABASE_URL;
  if (isolatedUrl && !["localhost", "127.0.0.1"].includes(new URL(isolatedUrl).hostname)) {
    throw new Error("Isolated test database must be local.");
  }
  if (!isolatedUrl && !process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const adapter = isolatedUrl ? new PrismaPg({ connectionString: isolatedUrl, max: 1 }) : new PrismaNeon({
    connectionString: process.env.DATABASE_URL,
  });

  const prisma = new PrismaClient({ adapter });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prisma;
  } else {
    productionPrisma = prisma;
  }

  return prisma;
}

export const prisma = getPrismaClient();
