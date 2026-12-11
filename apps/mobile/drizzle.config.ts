import { defineConfig } from "drizzle-kit";

// 生成的 SQL 只作为 schema 历史留档，运行时不执行。原生端的真实迁移在 utils/migration/playlist.ts，
// Web 端在 storage/sqlite/init-web.ts（storage/sqlite/__tests__/schema-migration.test.ts 校验两者与 schema 一致）。

export default defineConfig({
  schema: "./storage/sqlite/schema.ts",
  out: "./storage/sqlite/drizzle",
  dialect: "sqlite", // 'postgresql' | 'mysql' | 'sqlite'
});
