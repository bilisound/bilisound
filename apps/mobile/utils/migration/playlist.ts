import { sql } from "drizzle-orm";
import * as FileSystem from "expo-file-system/legacy";

import log from "~/utils/logger";

import {
  LEGACY_PLAYLIST_INDEX_KEY,
  LEGACY_PLAYLIST_ITEM_KEY_PREFIX,
  LegacyPlaylistDetailRow,
  LegacyPlaylistMeta,
  PLAYLIST_DB_VERSION,
  playlistStorage,
} from "~/storage/playlist";
import { db } from "~/storage/sqlite/main";

// 每个历史步骤只用当时版本的 SQL：这里不能引用 ~/storage/sqlite/schema（ESLint 会拦），
// 否则 schema 一加列，旧步骤就会读写还不存在的列。

const PLAYLIST_V0_BACKUP_URI = FileSystem.documentDirectory + "migration_backup/playlist_v0";

export async function handlePlaylist() {
  let version = playlistStorage.getNumber(PLAYLIST_DB_VERSION) || 0;
  // let version = 3;

  log.info(`当前数据库版本：${version}`);

  while (version < 5) {
    // 版本为 0：首次使用 Bilisound 或从 1.5.0 以下版本升级上来，需要创建数据库，并且导入存在 MMKV 中的旧版歌单数据
    if (version <= 0) {
      log.info("正在执行 v0 -> v3 升级程序……");

      // 备份旧数据
      const got = playlistStorage.getString(LEGACY_PLAYLIST_INDEX_KEY);
      if (got) {
        log.info("发现旧版数据，正在备份……");
        await FileSystem.makeDirectoryAsync(PLAYLIST_V0_BACKUP_URI);
        await FileSystem.writeAsStringAsync(`${PLAYLIST_V0_BACKUP_URI}/index.json`, got);
        const index: LegacyPlaylistMeta[] = JSON.parse(got);

        // 遍历歌单 index，备份单个歌单
        for (let i = 0; i < index.length; i++) {
          const e = index[i];
          await FileSystem.writeAsStringAsync(
            `${PLAYLIST_V0_BACKUP_URI}/${e.id}.json`,
            playlistStorage.getString(LEGACY_PLAYLIST_ITEM_KEY_PREFIX + e.id) || "[]",
          );
        }
      }

      log.info("正在创建数据库……");
      db.transaction(tx => {
        tx.run(sql`
                    CREATE TABLE \`playlist_detail\`
                    (
                        \`id\`            integer PRIMARY KEY AUTOINCREMENT NOT NULL,
                        \`playlist_id\`   integer NOT NULL,
                        \`author\`        text    NOT NULL,
                        \`bvid\`          text    NOT NULL,
                        \`duration\`      integer NOT NULL,
                        \`episode\`       integer NOT NULL,
                        \`title\`         text    NOT NULL,
                        \`img_url\`       text    NOT NULL,
                        \`extended_data\` text,
                        FOREIGN KEY (\`playlist_id\`) REFERENCES \`playlist_meta\` (\`id\`) ON UPDATE no action ON DELETE no action
                    );
                `);
        tx.run(sql`
                    CREATE TABLE \`playlist_meta\`
                    (
                        \`id\`            integer PRIMARY KEY AUTOINCREMENT NOT NULL,
                        \`title\`         text    NOT NULL,
                        \`color\`         text    NOT NULL,
                        \`amount\`        integer NOT NULL,
                        \`img_url\`       text,
                        \`description\`   text,
                        \`source\`        text,
                        \`filter_rules\`  text,
                        \`extended_data\` text
                    );
            `);

        // 准备歌单 index
        log.info("正在迁移歌单数据……");
        const index: LegacyPlaylistMeta[] = JSON.parse(playlistStorage.getString(LEGACY_PLAYLIST_INDEX_KEY) || "[]");
        playlistStorage.remove(LEGACY_PLAYLIST_INDEX_KEY);

        // 遍历歌单 index，插入到 SQLite 中，并处理歌单列表
        index.forEach(e => {
          log.info(`正在迁移歌单「${e.title}」……`);
          const { lastInsertRowId: playlistId } = tx.run(
            sql`INSERT INTO \`playlist_meta\` (\`title\`, \`color\`, \`amount\`) VALUES (${e.title}, ${e.color}, ${e.amount})`,
          );
          const detail: LegacyPlaylistDetailRow[] = JSON.parse(
            playlistStorage.getString(LEGACY_PLAYLIST_ITEM_KEY_PREFIX + e.id) || "[]",
          );
          playlistStorage.remove(LEGACY_PLAYLIST_ITEM_KEY_PREFIX + e.id);

          // 插入歌单歌曲项
          detail.forEach(f => {
            tx.run(sql`
              INSERT INTO \`playlist_detail\`
                (\`playlist_id\`, \`author\`, \`bvid\`, \`duration\`, \`episode\`, \`title\`, \`img_url\`)
              VALUES (${playlistId}, ${f.author}, ${f.bvid}, ${f.duration}, ${f.episode}, ${f.title}, ${f.imgUrl})
            `);
          });
        });
      });

      log.info(`升级数据库版本至 3`);
      version = 3;
      playlistStorage.set(PLAYLIST_DB_VERSION, 3);
    }

    // 版本为 1：需要增加数据库列
    if (version === 1) {
      log.info("正在执行 v1 -> v3 升级程序……");

      db.transaction(tx => {
        tx.run(sql`ALTER TABLE \`playlist_detail\`
                    ADD \`extended_data\` text;`);
        tx.run(sql`ALTER TABLE \`playlist_meta\` ADD \`img_url\` text;`);
        tx.run(sql`ALTER TABLE \`playlist_meta\`
                    ADD \`description\` text;`);
        tx.run(sql`ALTER TABLE \`playlist_meta\`
                    ADD \`source\` text;`);
        tx.run(sql`ALTER TABLE \`playlist_meta\`
                    ADD \`filter_rules\` text;`);
        tx.run(sql`ALTER TABLE \`playlist_meta\`
                    ADD \`extended_data\` text;`);
      });

      log.info(`升级数据库版本至 3`);
      version = 3;
      playlistStorage.set(PLAYLIST_DB_VERSION, 3);
    }

    // 版本为 2：需要增加数据库列
    if (version === 2) {
      log.info("正在执行 v2 -> v3 升级程序……");

      db.transaction(tx => {
        tx.run(sql`ALTER TABLE \`playlist_meta\`
                    ADD \`filter_rules\` text;`);
      });

      log.info(`升级数据库版本至 3`);
      version = 3;
      playlistStorage.set(PLAYLIST_DB_VERSION, 3);
    }

    // 版本为 3：需要填充缺失的数据
    if (version === 3) {
      log.info("正在执行 v3 -> v4 升级程序……");

      db.transaction(tx => {
        const result = tx.all<{ id: number; title: string }>(
          sql`SELECT \`id\`, \`title\` FROM \`playlist_meta\` WHERE \`img_url\` IS NULL`,
        );
        for (const e of result) {
          log.info(`更新本地歌单「${e.title}」的图片`);

          const [firstItem] = tx.all<{ img_url: string }>(
            sql`SELECT \`img_url\` FROM \`playlist_detail\` WHERE \`playlist_id\` = ${e.id} ORDER BY \`id\` LIMIT 1`,
          );
          if (firstItem) {
            tx.run(sql`UPDATE \`playlist_meta\` SET \`img_url\` = ${firstItem.img_url} WHERE \`id\` = ${e.id}`);
          }
        }
      });

      log.info(`升级数据库版本至 4`);
      version = 4;
      playlistStorage.set(PLAYLIST_DB_VERSION, 4);
    }

    if (version === 4) {
      log.info("正在执行 v4 -> v5 升级程序……");

      db.run(sql`
        CREATE TABLE IF NOT EXISTS "theme_profile" (
          "id" text PRIMARY KEY NOT NULL,
          "name" text NOT NULL,
          "created_at" integer NOT NULL,
          "updated_at" integer NOT NULL,
          "palette_json" text NOT NULL,
          "yuru_chara_json" text,
          "image_asset_id" text
        );
      `);

      log.info(`升级数据库版本至 5`);
      version = 5;
      playlistStorage.set(PLAYLIST_DB_VERSION, 5);
    }
  }
}
