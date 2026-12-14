# 更新日志

本项目的正式版本遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。发布记录只描述已经包含在对应标签中的改动。

## [1.0.0] - 2026-12-15

首次以独立的 DeepSeek Harness 插件仓库发布稳定版本。此前的本地开发包 `0.2.0` 未发布到市场，也不是本项目的正式版本基线。

### 新增功能

- 提供 `seedance-director` 技能，按模块加载中文 Seedance／即梦视频提示词方法论，支持参考图、脚本与多轮局部修改。
- 提供只读工具 `seedance_reference` 和 `seedance_video_config`；后者从本机 LibTV／即梦控制器读取实时选项，支持预检、用户确认后提交、查询状态与原任务续跑。
- 随包提供 LibTV 与即梦画布／对话控制器、MIT 许可、来源说明和独立 SVG 图标。
- 增加 DSH 固定 Git 市场发布流程：稳定标签触发的构建、全量测试、TGZ、源码 ZIP、SHA-256 校验文件和 GitHub Release。

### 修复内容

- 首个正式版本没有可对比的已发布旧版本，因此没有历史版本修复条目。

### 兼容性与发布

- 要求 DSH `^0.3.0-rc.2`，已在 DSH `0.3.0-rc.2` 上验证；要求 Node.js `>=22`。
- 不增加运行时 npm 依赖，也不发布到 npm。市场安装来源固定到完整 Git 提交。
