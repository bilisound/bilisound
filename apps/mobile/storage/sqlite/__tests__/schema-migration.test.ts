/**
 * 原生端不执行 Drizzle Kit 生成的迁移；真实建表语句在 utils/migration/playlist.ts 的状态机里。
 * 这里用 node:sqlite 替身跑一遍完整状态机（从全新安装开始），确认建出的表与 schema.ts 一致。
 * 改了 schema.ts 却没有补对应迁移步骤时，这个测试会失败。
 */
import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core";

interface NodeSqliteStatement {
  columns(): unknown[];
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  setReturnArrays(enabled: boolean): void;
}
interface NodeSqliteDatabase {
  prepare(sql: string): NodeSqliteStatement;
  exec(sql: string): void;
}

let mockSqlite: NodeSqliteDatabase;

jest.mock("expo-sqlite", () => {
  const { DatabaseSync } = jest.requireActual("node:sqlite");
  return {
    openDatabaseSync: () => {
      mockSqlite = new DatabaseSync(":memory:");
      return {
        prepareSync(sql: string) {
          const stmt = mockSqlite.prepare(sql);
          return {
            executeSync(params: unknown[] = []) {
              if (stmt.columns().length > 0) {
                const rows = stmt.all(...params);
                return { changes: 0, lastInsertRowId: 0, getAllSync: () => rows, getFirstSync: () => rows[0] ?? null };
              }
              const result = stmt.run(...params);
              return {
                changes: Number(result.changes),
                lastInsertRowId: Number(result.lastInsertRowid),
                getAllSync: () => [],
                getFirstSync: () => null,
              };
            },
            executeForRawResultSync(params: unknown[] = []) {
              stmt.setReturnArrays(true);
              const rows = stmt.all(...params);
              stmt.setReturnArrays(false);
              return { getAllSync: () => rows };
            },
            finalizeSync() {},
          };
        },
        execSync(sql: string) {
          mockSqlite.exec(sql);
        },
      };
    },
  };
});

jest.mock("react-native-mmkv", () => ({
  createMMKV: () => {
    const values = new Map<string, string | number | boolean>();
    return {
      getNumber: (key: string) => values.get(key) as number | undefined,
      getString: (key: string) => values.get(key) as string | undefined,
      getBoolean: (key: string) => values.get(key) as boolean | undefined,
      set: (key: string, value: string | number | boolean) => values.set(key, value),
      remove: (key: string) => values.delete(key),
      clearAll: () => values.clear(),
    };
  },
  useMMKVBoolean: jest.fn(),
  useMMKVObject: jest.fn(),
}));

jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///document/",
  makeDirectoryAsync: jest.fn(),
  writeAsStringAsync: jest.fn(),
}));

jest.mock("~/utils/logger", () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

interface ColumnShape {
  name: string;
  type: string;
  notNull: boolean;
  primaryKey: boolean;
}

function schemaColumns(table: SQLiteTable): ColumnShape[] {
  return getTableConfig(table)
    .columns.map(column => ({
      name: column.name,
      type: column.getSQLType().toLowerCase(),
      notNull: column.notNull || column.primary,
      primaryKey: column.primary,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function migratedColumns(tableName: string): ColumnShape[] {
  const rows = mockSqlite.prepare(`PRAGMA table_info("${tableName}")`).all() as {
    name: string;
    type: string;
    notnull: number;
    pk: number;
  }[];
  return rows
    .map(row => ({
      name: row.name,
      type: row.type.toLowerCase(),
      notNull: row.notnull === 1 || row.pk > 0,
      primaryKey: row.pk > 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

describe("native playlist database migration", () => {
  // main.ts 打开了 drizzle 的 query logger
  beforeAll(() => jest.spyOn(console, "log").mockImplementation(() => {}));

  it("creates every table in schema.ts with matching columns on a fresh install", async () => {
    const schema = jest.requireActual("~/storage/sqlite/schema");
    const { playlistStorage, PLAYLIST_DB_VERSION } = jest.requireActual("~/storage/playlist");
    const { handlePlaylist } = jest.requireActual("~/utils/migration/playlist");
    playlistStorage.clearAll();

    await handlePlaylist();

    const tables = Object.values(schema).filter(
      (value): value is SQLiteTable =>
        typeof value === "object" && value !== null && Symbol.for("drizzle:IsDrizzleTable") in value,
    );
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      const { name } = getTableConfig(table);
      expect({ table: name, columns: migratedColumns(name) }).toEqual({ table: name, columns: schemaColumns(table) });
    }

    const migratedVersion = playlistStorage.getNumber(PLAYLIST_DB_VERSION);
    await handlePlaylist();
    expect(playlistStorage.getNumber(PLAYLIST_DB_VERSION)).toBe(migratedVersion);
  });
});
