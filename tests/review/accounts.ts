import { resolve } from "node:path";

// Use the client generated for the API under test, including a standalone checkout.
const { Database } = require(resolve("src/database")) as typeof import("../../apps/api/src/database");

async function accounts() {
  if (process.env.NODE_ENV !== "test") throw new Error("Test database required");
  const db = new Database();
  try {
    const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: "maker@vhouse.local" } });
    for (const handle of ["review-writer", "review-reader", "review-avatar", "review-avatar-peer"]) {
      await db.user.create({ data: { id: handle, handle, name: handle, email: handle + "@example.test", passwordHash } });
    }
  } finally {
    await db.$disconnect();
  }
}

void accounts();
