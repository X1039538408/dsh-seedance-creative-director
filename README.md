# Seedance 创意导演 · DSH 插件

把 [yuanchuan-plugins](https://github.com/X1039538408/yuanchuan-plugins) 里的 **Seedance 创意导演**（Codex 插件 `plugins/seedance-creative-director@0.1.25`）改造成 DeepSeek Harness 插件。

看图共创中文 Seedance／即梦视频提示词：主动补全动作、表演、运镜、光影和情节衔接，遇到会改变故事方向的矛盾先沟通；提示词定稿后用本机 LibTV／即梦控制器读取实时选项、预检，用户确认后才提交生成。

## 这个插件提供什么

| DSH 资源 | 说明 |
| --- | --- |
| 技能 `seedance-director` | 上游 `SKILL.md` 的完整 18 步工作流 + 30 个方法论文档索引，可被 `skill` 工具加载 |
| 工具 `seedance_reference` | 按模块 ID 加载方法论文档（动作、镜头、约束、适配器、流程…），只读 |
| 工具 `seedance_video_config` | `prepare` / `refresh` / `validate` / `submit` / `resume` / `status` / `help`，驱动本机 PowerShell 控制器 |

不依赖任何 DSH 内部包：插件只 import `node:` 内置模块，因此可以被 profile 直接加载，不会因为解析不到 `@deepseek-ai/*` 而在启动时失败。

## 安装

### 通过 DSH 插件管理器安装（推荐，重启后仍有效）

先打包：

```powershell
pwsh -File scripts/install-local.ps1
```

脚本会在插件根目录生成 `dsh-seedance-creative-director-0.2.0.tgz`。然后在 **DSH「设置 → 插件」**中安装这个 `.tgz` 并保持 bundle 启用。插件管理器会把包名同时写入 profile 的 `dependencies` 和 `dsh.profile.bundles`，并创建受管 generation；卸载也在插件管理器中完成。

### 为什么不要直接写 `file://` 到 `cordis.patch.yml`

早期开发版曾用 `insert` + `file:///.../lib/index.mjs` 热加载。它不是受管包：Desktop 重启时可能判定为“未安装”，配置管理器导入时还可能把 `insert` 块展开成找不到目标的普通条目，最终表现为技能消失。现在统一使用上面的 `.tgz` + 插件管理器方式。

### 分发安装

其他机器拿到 `.tgz` 后同样通过插件管理器安装即可，不需要手动编辑 profile 的 `package.json` 或 `cordis.patch.yml`。本包带 `cordis.patch.yml`，插件管理器会自动插入 `seedance-creative-director` 条目。

## 用法

1. 在对话里描述需求并附图，例如：
   > 根据这张人物图，写一段像素仙侠视频提示词：少年在山门前拔剑，紧张但克制。动作和环境细节你补，全程固定镜头，不要背景音乐。
2. 技能会先判断是否有会改变故事方向的缺口，有就先问；没有就直接产出 **LibTV 版 + 即梦网页版** 双段可复制提示词。
3. 提示词定稿后说"生成视频"，插件会：
   - `seedance_video_config(action: "prepare", provider: "libtv")` 批量读取账号、项目、模型、参数 schema、最近成功配置；
   - 用 `ask_user_question` 卡片成组让你选平台、账号、项目/会话、模型、模式、比例、分辨率、时长；
   - `validate` 预检并给出摘要；
   - 你明确确认后才 `submit`（必须带 `confirmed: true`，工具层同样会拦）；
   - 中断说"继续"只 `resume` 原任务身份，不会重新提交。

## 与上游的对应关系

| 上游（Codex 插件） | 本插件（DSH） |
| --- | --- |
| `plugin.json` / `.codex-plugin/plugin.json` | `package.json` + `dsh.bundle` + `cordis.patch.yml` |
| `skills/seedance-director/SKILL.md` | 技能 `seedance-director`（DSH 技能目录原生注册） |
| `references/**`（30 个模块，相对链接） | 同一批文件 + `seedance_reference` 工具按 ID 加载 |
| `server/server.mjs`（MCP stdio，5 个工具） | `lib/controllers.mjs` 直接调用，5 个 action 合并为 1 个工具 |
| `mcp.json` | 不再需要：DSH 自带工具注册表 |
| `server/widget.html`（MCP App 右侧面板） | 原生 `ask_user_question` 卡片 + 富文本工具结果 |
| `tools/*.ps1` 控制器 | 原样保留，由 `seedance_video_config` 调用 |
| `skills/seedance-director/agents/openai.yaml` | 删除（仅 Codex 用） |
| `tools/validate_package.py` | 换成 `scripts/selftest.mjs`（DSH 包结构） |

### 为什么没有做右侧面板

上游 `widget.html` 是 MCP App 的一次性配置面板。DSH 里它的职责由两件原生能力接走，而不是把 HTML 搬过来：

- **选项来源不变**：仍然由控制器 `prepare-video-config` 一次批量返回；
- **选择界面换成提问卡片**：`ask_user_question` 支持多题一卡、选项组、自定义输入，正好对应"一屏选完"的体验，且天然进入会话记录、可回看、可续答。

要真正的右侧固定面板，需要把新 tab 注册进 `sidebar.right.pane.tab` 的 tab-kind 表（该表的 key 由右侧栏控制器分发），并额外提供 Host→Client 通道；这属于新的 UI 集成，不是本次"插件移植"的必要条件，故未包含。

### 上游文本的必要改写

方法论文档整体保留，只有三类内容必须改，因为它们在 DSH 里不再成立：

1. **`@LibTV` MCP 生图 → 宿主生图工具**：上游用 LibTV MCP 的 `Lib Image 2.5 Pro` 生成宫格图；DSH 没有这个 MCP 通道，改走宿主 `image_generate`。`libtv-image-generation.md`、`libtv-account-profiles.md` 顶部加了 DSH 说明，标明其中 MCP 段落只是背景。
2. **`prepare_video_config` 等工具名 → `seedance_video_config` 的 action**：DSH 工具列表更紧凑，5 个同质工具合并为 1 个带 `action` 的工具。
3. **右侧面板 → 提问卡片**：流程不变（读→选→预检→确认→提交→恢复），只换交互载体。

## 前置条件

- **PowerShell 7**（`pwsh`）。Windows PowerShell 5.1 会按 ANSI 代码页解码控制器的 UTF-8 输出，导致中文 JSON 损坏。插件按 `pwsh → pwsh.exe → powershell` 顺序尝试，并在错误里说明实际使用的解释器问题。
- **平台 CLI 与账号**（只用哪条通道就配哪条）：
  - LibTV：`libtv` CLI + `%USERPROFILE%\.libtv-accounts\<profile>` 下的账号配置（每条命令用 `LIBTV_CONFIG_DIR` 指定 profile）；
  - 即梦画布：`dreamina-canvas.exe`；即梦对话：`dreamina.exe`；账号路由在 `%USERPROFILE%\bin\dreamina-accounts.ps1`。画布登录与对话登录互相独立。
- Node.js ≥ 22（DSH 自带的就行）。

未登录时 `prepare` 会如实返回 `status: "needs_profile"` 及每个账号的 `loggedIn` / `error`，不会伪造可选项。

## 验证

```powershell
npm test          # 60 项离线检查：技能合成、模块索引、两个工具、参数映射、包结构
npm run test:live # 额外跑一次两个控制器的 -Action help
```

`--live` 会真的启动 `pwsh` 并调用控制器（只读，不读账号、不提交任务）。

本次交付时的实测结果：

- `npm test` → **60/60 通过**；`npm run test:live` → **62/62 通过**；
- 装进本机 `web` profile 后，DSH 热重载生效，`skill seedance-director`、`seedance_reference(module: "dialogue")`、`seedance_video_config(action: "help", provider: "dreamina")` 均在运行中的会话里成功执行；
- 本机 `prepare` 实测：LibTV 3 个 profile 全部返回 `401 未登录`，即梦画布 3 个账号 `loggedIn: false` —— 控制器如实上报，没有编造选项。

## 目录

```
lib/index.mjs          插件入口：注册技能 + 两个工具
lib/controllers.mjs    PowerShell 控制器桥（进程、参数映射、JSON 解析）
lib/methodology.mjs    SKILL.md 合成 + 模块索引解析 + 路径围栏
skills/seedance-director/   技能原文与 30 个参考文献
tools/*.ps1            LibTV / 即梦状态机控制器（上游原样）
scripts/selftest.mjs   离线自检
scripts/install-local.ps1   本地安装/卸载
evals/scenarios.md     行为评估场景（已按 DSH 改写生图与面板相关用例）
```

## 已知边界

- 插件**不**内置任何生图或生视频 API；宫格图靠宿主生图工具，视频靠本机 CLI。没有工具时如实说明并给出可复制提示词。
- 控制器返回的真实能力取决于本机安装的 CLI 版本；模型、比例、分辨率、时长等都按运行时 schema 读取，插件不硬编码。
- 视频生成会消耗平台额度；`submit` 是唯一会产生费用的动作，且要求 `confirmed: true`。
- 本插件不改写上游创意规则本身：只改掉在 DSH 里不再成立的宿主接口描述。

## 来源与许可

上游 `plugins/seedance-creative-director` 版权归其作者，MIT 许可（见 [LICENSE](LICENSE)）；来源说明见 [SOURCES.md](SOURCES.md)、指纹见 [source-provenance.json](source-provenance.json)。本移植同样以 MIT 发布。
