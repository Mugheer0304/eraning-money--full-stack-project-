// Deletes the smoke-test user so scripts/smoke-test.sh is idempotent.
// Usage: node scripts/cleanup-smoke-user.js  (run from the repo root)
const fs = require("fs");
const path = require("path");

// Load DATABASE_URL from server/.env (or .env) before constructing Prisma.
for (const file of ["server/.env", ".env"]) {
  const abs = path.join(__dirname, "..", file);
  if (fs.existsSync(abs)) {
    for (const line of fs.readFileSync(abs, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && m[1] === "DATABASE_URL" && !process.env.DATABASE_URL) {
        process.env.DATABASE_URL = m[2].replace(/^["']|["']$/g, "");
      }
    }
    break;
  }
}

// Resolve from the server's node_modules (deps are installed there).
const { PrismaClient } = require(path.join(__dirname, "..", "server", "node_modules", "@prisma", "client"));
const prisma = new PrismaClient();

(async () => {
  const result = await prisma.user.deleteMany({ where: { email: "smoke@test.local" } });
  console.log(`cleaned ${result.count} smoke user(s)`);
  await prisma.$disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
