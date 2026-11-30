# Skills 管理

本文件说明本项目如何管理 AI agent skill。

## 概览

Skill 是可复用的指令集，定义在 `SKILL.md` 中，可通过 `/skill-name` 调用，用来扩展 AI agent 的能力。

| 设置             | 取值                                                                            |
| ---------------- | ------------------------------------------------------------------------------- |
| **本地 skill**   | `agent-doc/skills/<skill-name>/SKILL.md`                                        |
| **外部 skill**   | 根 `package.json` 的 `skills` 字段（git 来源用 `ref` 固定版本）                 |
| **npm 包 skill** | 只采纳 `@bilisound/*` 包内置的 `skills/`，白名单在 `scripts/install-skills.mjs` |
| **自动安装**     | `pnpm install`（经 `prepare` 生命周期调用 `scripts/install-skills.mjs`）        |
| **覆盖 agent**   | Claude Code、opencode、OpenAI Codex、Gemini CLI                                 |

## 目录结构

```
agent-doc/skills/
└── <your-skill>/
    ├── SKILL.md           # 必需
    ├── references/        # 可选
    └── scripts/           # 可选
```

## 安装产物在哪里

`prepare` 会调用 [`skills`](https://github.com/vercel-labs/skills) CLI 把 skill 安装进各 agent 目录：

- Claude Code → `.claude/skills/<skill-name>/`
- opencode / Codex / Gemini CLI → `.agents/skills/<skill-name>/`

以下都是生成产物，**均被 git 忽略**：`.claude/skills`、`.agents/skills`、`skills-lock.json`。真实来源只有两处：`agent-doc/skills/`（本地 skill）和根 `package.json` 的 `skills` 字段（外部 skill）。改完重新 `pnpm install` 即可重新生成。

`skills experimental_sync` 的 `--include` 只放行 `.`（本项目自己的声明）和 `@bilisound/*`（内部包内置的 skill）。第三方依赖即使带了 `SKILL.md` 也不会被安装，避免供应链风险。

## 新增 skill

### 本地 skill

1. `pnpm exec skills init <skill-name>` 在 `agent-doc/skills/` 下生成模板，或手动新建 `agent-doc/skills/<skill-name>/SKILL.md`。
2. `pnpm install` 重新安装。
3. 在 `AGENTS.md` 的「Where to Look」索引里补一行（[为什么？](https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals)）。

### 外部 skill

在根 `package.json` 的 `skills` 数组里追加条目，然后 `pnpm install`：

```json
"skills": [
  { "source": "alibaba/open-code-review", "ref": "v1.14.5", "skills": ["open-code-review"] },
  { "source": "expo/skills", "ref": "8f2b6c0c65533e695243aa401eaa1cb6f1fe86c2" }
]
```

- `source` 是 `owner/repo`，`ref` 固定 tag、分支或完整 commit SHA。
- `skills` 限定只装其中几个，省略表示安装该仓库的全部 skill。
- `expo/skills` 没有发布 tag，因此用 commit SHA 固定；升级时替换 SHA 后重新 `pnpm install`。

字段格式见 [SPEC](https://github.com/antfu/skills-npm/blob/main/SPEC.md)。

> 旧版本曾用 `skills add expo/skills` 安装外部 skill。若本机 `skills-lock.json` 里还有这类条目，sync 会跳过它们；先 `pnpm exec skills remove <source> --yes`（或删除生成产物）再重装。

### npm 包 skill

让某个 `@bilisound/*` 包对外提供 skill：在该包内新建 `skills/<skill-name>/SKILL.md`，`pnpm install` 时 `experimental_sync` 会发现并软链。采纳范围（`SYNC_INCLUDE`）在 `scripts/install-skills.mjs` 维护。

## 参考

- Skill 格式：https://code.claude.com/docs/en/skills.md
- Skills CLI：https://github.com/vercel-labs/skills
- `skills` 字段规范：https://github.com/antfu/skills-npm/blob/main/SPEC.md
