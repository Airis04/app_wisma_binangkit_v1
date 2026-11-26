import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL belum diisi");
  // Adapter mengembalikan DateTime dalam UTC. Hindari offset sesi PostgreSQL
  // menggeser pembacaan batas pembayaran dan masa berlaku kode reset.
  const connectionUrl = new URL(process.env.DATABASE_URL);
  const options = connectionUrl.searchParams.get("options") ?? "";
  connectionUrl.searchParams.set("options", `${options} -c timezone=UTC`.trim());
  const pool = new Pool({ connectionString: connectionUrl.toString() });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export default prisma;
