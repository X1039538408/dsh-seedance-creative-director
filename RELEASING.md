# Seedance 创意导演发布规范

本规范适用于 `dsh-seedance-creative-director`。正式来源仓库为 [X1039538408/dsh-seedance-creative-director](https://github.com/X1039538408/dsh-seedance-creative-director)，安装来源固定到完整 Git 提交；插件自己的索引为仓库根目录的 [`market.json`](./market.json)，对外统一使用聚合市场。

## 1. 固定身份与版本

- 包名：`dsh-seedance-creative-director`；仓库和包目录保持稳定，包位于仓库根目录，不使用 `source.path`。
- 唯一聚合市场仓库：`X1039538408/dsh-plugins`，分支 `main`，格式 DSH Market Format 1。
- 唯一正式订阅地址：<https://raw.githubusercontent.com/X1039538408/dsh-plugins/main/market.json>。固定提交的 Raw 地址只用于内部核验实际内容，不作为用户订阅地址。
- 正式版本使用稳定 SemVer（首个正式版为 `1.0.0`），标签为 `vX.Y.Z`；不发布 `-beta`、`-rc`、`-dev` 等插件版本。DSH 宿主兼容声明中的 `rc` 后缀按官方要求保留。
- 修复或小优化递增 PATCH；向后兼容的新功能递增 MINOR；破坏性变化递增 MAJOR。已公开的版本、标签、历史条目和对应提交不可改写；问题通过更高版本修复。
- 当前只在 DSH `0.3.0-rc.2` 上实测，因此 `engines.node` 为 `>=22`，`engines.dsh` 为 `^0.3.0-rc.2`。不得为了安装绕过限制、设置豁免或删除声明；扩大范围前必须用真实宿主验证并记录依据。
- 不发布到 npm。包无运行时 npm 依赖，Git 源码提交必须包含可直接加载的 `lib/`、`skills/`、`tools/` 和 `cordis.patch.yml`；不要依赖被忽略的本地构建产物。

## 2. 源码冻结与安全

1. 阅读本源仓库的 AGENTS、README、CHANGELOG、市场当前内容和 release workflow；获取远端最新状态，确认工作区没有无关修改。不要触碰日常 DSH profile 或用户数据。
2. 按实际变化更新版本号、兼容声明、README、CHANGELOG 与 Release 说明。发布包内容白名单由 `package.json` 的 `files` 控制；源码 ZIP 由该标签的 `git archive` 生成。
3. 检查全部跟踪与待提交文件、依赖与打包产物：不得有 API Key、Cookie、Token、私钥、`.env`、用户凭据、profile、聊天记录、敏感日志、绝对本机路径、无关备份、`node_modules`、缓存和临时文件。`.tgz`、`.zip`、`dist/` 等构建产物不得提交。若真实凭据曾进入历史，停止公开并报告，不擅自重写历史。
4. 尊重原作者署名：`LICENSE`、`SOURCES.md`、`source-provenance.json` 与上游出处保留；原作者为 `xiaoliangliang`，DSH 适配及本仓库维护账号为 `X1039538408`，不改写原归属。
5. 运行 `npm ci --ignore-scripts`、`npm run check`、`npm test`、`npm run test:live` 和 `npm run test:ps`。控制器测试使用 Pester 5 语法，`test:ps` 会把固定版本 `5.7.1` 下载到系统临时目录并仅在当前进程加载，不依赖本机旧 Pester 3。这些命令只做离线检查、控制器帮助与小参数测试，不读取真实账号、不提交任务；发现失败先修复再发版。
6. 检查 `git diff --check`、`git diff --stat` 和完整 diff；确认仅包含本次发布内容后，只暂存相关文件，提交并推送正式分支 `main`，得到稳定的完整 40 位提交 `A`。

## 3. GitHub 正式 Release

1. 在 `A` 上创建并推送标签 `vX.Y.Z`；不可重新指向已发布标签。标签必须与 `package.json` 版本对应，且只能指向本次正式源码提交。
2. `.github/workflows/release.yml` 在正式标签上复核稳定 SemVer 与标签匹配，锁定安装、语法检查、Node 与 Pester 测试，然后生成 `dsh-seedance-creative-director-X.Y.Z.tgz`、同名源码 `.zip`、TGZ `.sha256` 与 `SHA256SUMS.txt`，发布非草稿、非预发布 Release。
3. 等待工作流实际结束并确认成功；核对标签解引用仍是 `A`、Release 的 `tag_name`/`target_commitish` 与 `draft=false`、`prerelease=false`。下载全部四项产物，重新计算并与 `SHA256SUMS.txt` 和 TGZ `.sha256` 对账，再检查 TGZ 内 `package.json` 的版本和入口文件完整性。
4. 新建独立仓库时先确认公开授权；本题授权仅创建本插件仓库，不另行创建聚合市场。名称冲突或归属不清时暂停，不能挪用 MCode 旧仓库。

## 4. 两个索引：固定到 `A`

设正式源码提交为 `A`，独立索引提交为 `B`，聚合市场索引提交为 `C`：标签、Release 和两个索引的 `source.commit` 都指向 `A`，不是 `B` 或 `C`。

### 独立索引 `market.json`

- 在 `A` 的 release 成功后再写独立索引（避免自身散列循环）：它是 DSH Market Format 1，外层 `plugins` 至少包含本包且 name/version/仓库/图标与 `A` 一致；`versions[0]` 为当前稳定版，顺序为降序 SemVer，`publishTimestamp` 是真实发布时间的 Unix 整数秒。
- 源码来源使用 `type: "git"`、`url: "https://github.com/X1039538408/dsh-seedance-creative-director.git"`、`commit: "<A>"`；如声明 DSH 范围，在版本对象中写 `engines.dsh: "^0.3.0-rc.2"`。图标使用固定到 `A` 的 GitHub Raw HTTPS URL，例如 `https://raw.githubusercontent.com/X1039538408/dsh-seedance-creative-director/<A>/assets/icon.svg`，并确认可访问且是图片。
- 在源码仓库提交独立索引并推送，得到 `B`；`B` 只更新索引/说明，不再指向自己。后续正式版本在 `versions` 最上方增加新稳定版，保留所有旧稳定版及其原始提交/时间，不新增重复版本。

### 聚合市场

- 修改前重新 `git fetch origin` 并检查 `X1039538408/dsh-plugins` 的 `origin/main`，在最新远端内容上增量工作；共享工作区里其他任务的未跟踪文件不属于本次发布，不清理、不暂存，优先在独立克隆操作。
- 按 `package.json.name` 查重。首次上架将本插件对象追加到 `plugins` 末尾；后续更新只改原条目并保留其他插件内容、顺序、历史版本。不得以旧内容覆盖远端并发更新，不 force push。
- 聚合市场目前为人工同步，不假定自动程序存在；发布后要实际提交并推送 `market.json`，并增量更新市场 README 的插件列表和必要的兼容说明。不得创建新聚合市场或改订阅地址。
- 在最新市场仓库运行 `npm ci --ignore-scripts` 与 `npm run verify`，再用官方解析器 `parseMarketIndex`/`marketInstallTarget` 校验整份索引、全部历史条目与安装规格。聚合条目 `source.commit` 指向 `A`；版本兼容声明与包一致。只提交 `market.json` 和本次必要 README 变更，得到提交 `C` 并推送 `main`。

## 5. 上线后对账与真实验收

1. 重新从 GitHub 读取源码、标签解引用、Release 状态与产物、独立索引（固定 `B` 的 Raw）、聚合索引（固定 `C` 的 Raw 和正式 `main` 的 Raw）、图标响应、SHA-256 和官方解析器输出。确认 main 已显示目标版本且对应完整 SHA 为 `A`；若缓存未更新，稍后重查并在报告注明，不重复提交或更换用户地址。
2. 在隔离的 `DSH_HOME`／测试 profile 中用当前受支持的 DSH（`0.3.0-rc.2`）实际安装。优先验证市场的发现/搜索卡片、名称/作者/图标/版本及固定提交的安装规格，再执行安装并启动或加载插件，核对 `package.json` 版本、profile 依赖规格、bundle 选中/加载状态、`seedance-director` 技能和 `seedance_reference`、`seedance_video_config` 工具可用性。离线测试与加载成功不能冒充完整市场 UI 安装已验证。
3. 首次上架没有旧稳定版本，实际更新按钮和从旧版升级验收记“不适用”；不得为了测试发布虚假的旧版本。仍应核对已装副本是固定完整提交并可被插件管理器识别为 Git 可更新来源。
4. 以后每次发布若存在上一稳定版：在隔离 profile 用其固定 Git 提交安装，配置统一市场，确认出现真正的「更新」而不是仅有“有新版本”；实际升级到新正式版并验证版本、同仓库/目录来源、固定新 SHA、加载状态、配置/数据保留，以及升级后不再提示同一版本。不得卸载或重启用户日常 profile。若只有“有新版本”，检查旧安装是否本地 tgz、浮动分支、仓库/包名/Git 包目录或版本兼容性不符；记录真实阻塞，不把可更新误报为已更新。
5. TGZ 仅备用安装，不承诺沿用 Git 原地更新。旧本地 `0.2.0` 开发包不是市场稳定版，迁移前需用户备份并在维护窗口操作，不能把其“有新版本”说成可直接更新。

## 6. 发布报告

使用简体中文列出插件名称、包名、真实作者、上一正式版本（首次写无）、当前稳定版本、仓库、DSH 支持范围；完整 `A`、标签、Release 链接及状态、TGZ/ZIP 链接、校验、Actions 结果；首次/更新、独立索引提交 `B` 状态、聚合索引提交 `C`、正式 main 地址、实际读到的版本、图标结果；逐项给出源码安全/隐私、构建/语法、自动测试、DSH 兼容、Release、JSON、官方解析器、固定 Git、图标、main 索引、实际安装、实际更新按钮、实际升级、其他条目的通过/失败/未验证或不适用。未完成的验证、限制和阻塞如实列出。
