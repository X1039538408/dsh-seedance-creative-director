# Seedance 创意导演 · DSH 插件

**当前正式版本：1.0.0** · 独立源码仓库：[X1039538408/dsh-seedance-creative-director](https://github.com/X1039538408/dsh-seedance-creative-director) · [正式 Release](https://github.com/X1039538408/dsh-seedance-creative-director/releases/tag/v1.0.0)

根据参考图片、简略脚本或已有提示词，共创中文 Seedance／即梦视频提示词：补全动作、表演、运镜、光影和情节衔接，先梳理会影响故事方向的矛盾；定稿后可从本机 LibTV／即梦读取实时选项、预检，用户明确确认后才提交视频生成。

本包是原 Seedance 创意导演（MCode／Codex 插件）面向 DeepSeek Harness 的原生移植，不是 MCode 仓库 `seedance-creative-director-mcode` 的 DSH 安装包。原创意方法、上游署名与 MIT 许可见[来源与许可](#来源与许可)。

## 支持的 DSH 版本

- DSH：`^0.3.0-rc.2`，当前已在 DSH `0.3.0-rc.2` 上验证。
- Node.js：`>=22`，插件不依赖运行时 npm 包，也不导入 DSH 私有包。
- 平台：Windows + PowerShell 7（`pwsh`）；控制器通过本机 LibTV／即梦 CLI 工作。

## 安装

### 推荐：从 DSH「发现」页安装

1. 在 DSH 的插件设置中启用「自定义插件索引」，添加唯一正式市场地址：

   https://raw.githubusercontent.com/X1039538408/dsh-plugins/main/market.json

2. 刷新「发现」，搜索 **Seedance 创意导演** 或包名 `dsh-seedance-creative-director`，核对作者与图标。
3. 选择正式版本 `1.0.0` 并安装，保持该 bundle 启用。新安装由市场固定到完整 Git 提交；订阅本身不会安装插件或静默更新。

### 备用：从 Release 安装

到 [v1.0.0 正式发布页](https://github.com/X1039538408/dsh-seedance-creative-director/releases/tag/v1.0.0) 下载 `dsh-seedance-creative-director-1.0.0.tgz`，在 DSH 插件管理器中安装。发布页同时提供完整源码 ZIP、TGZ 独立 SHA-256 与 `SHA256SUMS.txt`。TGZ 是备用方式，不保证沿用 Git 市场的直接更新机制。

### 从旧本地开发版迁移

此前工作区的 `0.2.0` 是本地 TGZ 开发包，没有作为正式稳定版公开，也不是 Git 市场安装来源。若要把已有本地安装迁移到正式版，请先备份 profile，在可接受重载或重启的维护窗口通过插件管理器迁移；不要将它描述为可以直接点“更新”，也不要在发布验收中卸载日常 profile 的副本。

### 本地开发验证

```powershell
npm ci --ignore-scripts
npm run check
npm test
npm run test:live
pwsh -NoProfile -Command "Invoke-Pester -Script ./tools/tests -EnableExit"
```

`npm test` 覆盖技能注册、30 个方法论文档索引、两个工具的参数/渲染及控制器参数映射、包清单与发布身份；`npm run test:live` 额外执行两个控制器的只读 `-Action help`，不会读取账号或提交任务。`tools/tests` 是 LibTV 与即梦状态机的 Pester 测试。

如果只想构建本地 TGZ，可执行 `pwsh -File scripts/install-local.ps1`。构建产物不入 Git 历史，正式发布由标签触发的 `.github/workflows/release.yml` 完成。

## 用法

1. 在 DSH 对话里描述需求并附参考图，例如：

   > 根据这张人物图，写一段像素仙侠视频提示词：少年在山门前拔剑，紧张但克制。动作和环境细节你补，全程固定镜头，不要背景音乐。

2. `seedance-director` 技能按需通过 `seedance_reference` 加载方法论模块。没有会改变故事方向的关键缺口时直接产出可复制的 **LibTV 版 + 即梦网页版**；有矛盾先沟通。
3. 定稿并准备生成时，`seedance_video_config(action: "prepare", provider: "libtv" | "dreamina")` 批量读取实时账号、项目/会话、模型、参数与最近配置；在宿主问题卡片确认选择，`validate` 预检，用户明确确认后才用 `submit`（必须 `confirmed: true`）提交。
4. 中断或恢复时说“继续”会先查原任务并用 `resume` 续接，不重新提交。`submit` 是唯一可能产生费用的动作，发布验证不会调用它。

## 插件资源

| DSH 资源 | 作用 |
| --- | --- |
| 技能 `seedance-director` | 主编导工作流：看图分析、澄清、修改继承、宫格判断与双版本交付 |
| 工具 `seedance_reference` | 按模块 ID 读取内置方法论文档，只读 |
| 工具 `seedance_video_config` | `prepare` / `refresh` / `validate` / `submit` / `resume` / `status` / `help`，桥接本机 LibTV／即梦 PowerShell 控制器 |

插件只 import `node:` 内置模块，使用 `package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`。Host 入口 `lib/index.mjs` 注册一个技能和两个工具；没有 Client 入口，交互使用 DSH 原生工具、问题卡片与会话能力。

## 平台前置条件

- **PowerShell 7**：Windows PowerShell 5.1 对 UTF-8 中文输出的解码不可靠；控制器优先 `pwsh`。
- **LibTV**：本机 `libtv` CLI 与用户自己的 `%USERPROFILE%\.libtv-accounts\<profile>` 配置，只通过 `LIBTV_CONFIG_DIR` 选择 profile。
- **即梦**：本机 `dreamina-canvas.exe`（画布）或 `dreamina.exe`（对话），账号路由在 `%USERPROFILE%\bin\dreamina-accounts.ps1`；画布与对话登录互相独立。
- 只有需要的通道才需配置账号。插件不内置生图或生视频 API、不携带凭据；未登录或缺少 CLI 时，控制器返回真实的 `needs_profile`／错误。宫格图使用宿主生图工具，生视频使用本机 CLI；能力取决于运行时 schema，不硬编码模型、比例、分辨率或时长。

## 已知边界

- 本移植只改掉在 DSH 不再成立的宿主接口：原来 MCP 生图改由宿主生图工具承担，五个视频配置 MCP 工具合并为 `seedance_video_config`，原右侧面板换成 `ask_user_question` 卡片；上游创意规则与用户已确认的决定继续保留。
- 上游参考数据中的用户文档不作为源码分发，仓库仅包含整理后的工作流和知识。
- 本插件的正式源码索引固定到发布提交；历史正式版本保留。更新方式、完整发布规范与验收要求见 [`RELEASING.md`](./RELEASING.md)，每次正式改动见 [`CHANGELOG.md`](./CHANGELOG.md)。

## 来源与许可

原 Seedance 创意导演来自 [yuanchuan-plugins](https://github.com/X1039538408/yuanchuan-plugins) 的上游实现；更上游参考 [xiaoliangliang/seedance-2.5-prompt-skill](https://github.com/xiaoliangliang/seedance-2.5-prompt-skill)（固定提交 `ec6995b6dcff9a850fd8b546699d929a5bfd1fc1`）。原创意与文档版权归 `xiaoliangliang`，遵循根目录 [`LICENSE`](./LICENSE) 的 MIT 许可；DSH 适配源码与本独立仓库由 `X1039538408` 维护。资料来源和改编边界见 [`SOURCES.md`](./SOURCES.md) 与 [`source-provenance.json`](./source-provenance.json)。

**统一市场订阅地址：** https://raw.githubusercontent.com/X1039538408/dsh-plugins/main/market.json
