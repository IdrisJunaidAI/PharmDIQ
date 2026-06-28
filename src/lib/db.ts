import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  pharmdiqPrisma?: PrismaClient;
};

function hasUsableDatabaseUrl() {
  const databaseUrl = process.env.DATABASE_URL;
  return Boolean(databaseUrl && !databaseUrl.includes("user:password") && !databaseUrl.includes("replace_with"));
}

export function getPrisma() {
  if (!hasUsableDatabaseUrl()) {
    return null;
  }

  if (!globalForPrisma.pharmdiqPrisma) {
    globalForPrisma.pharmdiqPrisma = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"]
    });
  }

  return globalForPrisma.pharmdiqPrisma;
}
