# 维护者说明

修改或发布本项目前，先阅读 [`RELEASING.md`](./RELEASING.md) 和 [`CHANGELOG.md`](./CHANGELOG.md)。这里是 `dsh-seedance-creative-director` 的独立 DSH 插件仓库，不是 MCode 的 `seedance-creative-director-mcode` 包。

## 必须保持的约定

- 包名保持 `dsh-seedance-creative-director`，仓库保持 `X1039538408/dsh-seedance-creative-director`，包目录为仓库根目录。
- 正式版本使用稳定 SemVer（`X.Y.Z`）；同一版本不得覆盖源码、移动标签或复用提交。Bug 修复递增 PATCH，兼容的新功能递增 MINOR，破坏性变更递增 MAJOR。
- 先同步远端，保留其他贡献；不得 force push。版本元数据同步检查 `package.json`、`package-lock.json`、`CHANGELOG.md`、README、标签、Release、独立 `market.json` 和个人市场索引。
- 正式版本由 `vX.Y.Z` 标签触发 `.github/workflows/release.yml`。等待工作流成功并核对 GitHub Release、产物和 SHA-256，不以“已触发”代替通过。
- 插件独立索引和聚合市场 `X1039538408/dsh-plugins` 的 `source.commit` 必须指向该版本的正式源码提交 A（完整 40 位小写 SHA），不能用标签、分支或市场索引提交代替。
- 统一市场订阅地址仅为 `https://raw.githubusercontent.com/X1039538408/dsh-plugins/main/market.json`。聚合市场为人工维护，不得假定 Release 会自动同步；不得改动其他插件的条目。
- 未经明确授权不发布到 npm、不发布预发布版本，不删除历史稳定版本，不改变包名、仓库或包目录。若变更安装身份，必须另行设计旧用户迁移路径。
- 提交、Release 或安装包里不得含凭据、用户数据、聊天记录、日志、`node_modules` 或本地构建备份。提交前检查 `git diff` 与发布产物。
- 新用户在统一市场的「发现」页安装固定完整提交；更新使用同一插件在索引中更高的兼容稳定版。TGZ 是备用安装方式，不保证原地 Git 更新。不得改动或重启用户日常 DSH profile 来代做更新测试。
- 发布说明使用简体中文，至少写明版本、新增、修复、支持的 DSH 范围、安装与更新方式、迁移注意和市场地址。报告必须区分源码、Release、索引、实际安装与升级各自的验证状态。

## 本地检查

```powershell
npm ci --ignore-scripts
npm run check
npm test
npm run test:live
pwsh -NoProfile -Command "Invoke-Pester -Script ./tools/tests -EnableExit"
```

`test:live` 只调用控制器的 `-Action help`，不提交付费任务。不要运行真实 `submit` 来验证发布。
