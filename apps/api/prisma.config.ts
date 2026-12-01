import "dotenv/config";
import { defineConfig } from "prisma/config";
import { databaseUrl } from "./src/database-url";

const url = databaseUrl();
const postgres = /^postgres(?:ql)?:\/\//.test(url);

export default defineConfig({
  schema: postgres ? "prisma/schema.postgresql.prisma" : "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url },
});
