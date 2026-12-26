import { resolve } from "node:path";

// Use the client generated for the API under test, including a standalone checkout.
const { Database } = require(resolve("src/database")) as typeof import("../../apps/api/src/database");

async function accounts() {
  if (process.env.NODE_ENV !== "test") throw new Error("Test database required");
  const db = new Database();
  try {
    const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: "maker@vhouse.local" } });
    for (const handle of ["review-writer", "review-reader", "review-avatar", "review-avatar-peer", "notification-reviewer", "notification-device-owner", "notification-device-peer"]) {
      await db.user.create({ data: { id: handle, handle, name: handle, email: handle + "@example.test", passwordHash } });
    }
    const notificationStamp = new Date();
    await db.notification.createMany({ data: Array.from({length:31},(_,index)=>({
      id:"review-notice-"+String(index).padStart(2,"0"),userId:"notification-reviewer",
      text:"Fictional paged notification "+index,href:"/dashboard",createdAt:notificationStamp
    })) });

  } finally {
    await db.$disconnect();
  }
}

void accounts();
