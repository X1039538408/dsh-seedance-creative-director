/**
 * Skill and methodology loading for the DSH port.
 *
 * The upstream plugin kept its director methodology in `SKILL.md` plus 30
 * reference modules that the host model read from disk on demand. DSH loads a
 * skill as one body and has no notion of the relative links inside it, so the
 * port keeps the exact same files and adds the two things that make them
 * reachable: the module index is parsed out of `references/modules.md` (one
 * source of truth, still the index the upstream README tells maintainers to
 * keep in sync), and each module is served by the `seedance_reference` tool.
 *
 * @module dsh-seedance-creative-director/methodology
 */

import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

/** A frontmatter block at the very start of a Markdown file. */
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

/** One `| ID | 类型 | 状态 | [file](path) | 加载条件 |` row of the module index. */
const MODULE_ROW = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*([^|]*?)\s*\|\s*$/

/**
 * Split a leading YAML frontmatter block off a Markdown document.
 *
 * Only the flat `key: value` shape the skills use is read — enough for `name`
 * and `description`, which is all a DSH skill registration needs. Anything
 * more elaborate stays in the body rather than being half-parsed.
 *
 * @param text - full document.
 * @returns the parsed scalar fields and the body without frontmatter.
 */
export function splitFrontmatter(text) {
  const match = FRONTMATTER.exec(text)
  if (match === null) return { data: {}, body: text }
  const data = {}
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
    if (pair === null) continue
    let value = pair[2].trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    data[pair[1]] = value
  }
  return { data, body: text.slice(match[0].length) }
}

/**
 * Parse the module index table out of `references/modules.md`.
 *
 * A row with a `停用` (disabled) status is kept but marked disabled: the
 * upstream rule is that a disabled module stays registered and its entry
 * decides whether it loads, so dropping the row here would silently change
 * what maintainers wrote.
 *
 * @param modulesPath - absolute path to `references/modules.md`.
 * @returns the module rows in document order.
 */
export function parseModuleIndex(modulesPath) {
  if (!existsSync(modulesPath)) return []
  const rows = []
  const seen = new Set()
  for (const line of readFileSync(modulesPath, 'utf8').split(/\r?\n/)) {
    const match = MODULE_ROW.exec(line)
    if (match === null) continue
    const id = match[1].trim()
    if (id === '' || id === 'ID' || /^[-\s]+$/.test(id) || seen.has(id)) continue
    seen.add(id)
    rows.push({
      id,
      kind: match[2].trim(),
      status: match[3].trim(),
      disabled: match[3].trim().includes('停用'),
      path: match[5].trim(),
      when: match[6].trim(),
    })
  }
  return rows
}

/**
 * Resolve a module id to an absolute path inside the skill directory.
 *
 * The index is the only accepted source of a path, and the result is fenced to
 * the skill directory, so a request cannot be turned into a read outside the
 * plugin's own files.
 *
 * @param skillDir - absolute skill directory.
 * @param modules - rows from {@link parseModuleIndex}.
 * @param id - requested module id.
 * @returns the module row and its absolute path, or `undefined` when unknown.
 */
export function resolveModule(skillDir, modules, id) {
  const wanted = String(id ?? '').trim()
  const row = modules.find((entry) => entry.id === wanted)
  if (row === undefined) return undefined
  const absolute = resolve(skillDir, 'references', row.path)
  const fence = resolve(skillDir) + sep
  if (!absolute.startsWith(fence)) return undefined
  return { ...row, absolute }
}

/**
 * Build the DSH skill body from `SKILL.md` and the module index.
 *
 * The appended section is the only content this port adds. It exists because
 * two upstream instructions cannot survive translation verbatim: relative
 * Markdown links are not clickable for a DSH model (it has a `read` tool, not a
 * document viewer), and the upstream right-side MCP App panel has no DSH
 * counterpart — the panel's job is done by `ask_user_question` cards over the
 * live options `seedance_video_config` returns.
 *
 * @param skillDir - absolute skill directory.
 * @param modules - rows from {@link parseModuleIndex}.
 * @returns the composed skill body.
 */
export function buildSkillBody(skillDir, modules) {
  const skillPath = join(skillDir, 'SKILL.md')
  const raw = existsSync(skillPath) ? readFileSync(skillPath, 'utf8') : '# Seedance 创意导演\n'
  const { body } = splitFrontmatter(raw)
  const index = modules
    .map((row) => `| ${row.id} | ${row.kind} | ${row.disabled ? '停用' : row.status} | ${row.when} |`)
    .join('\n')
  return `${body.trimEnd()}

## 在 DSH 中加载参考模块

本技能自带方法论文档，入口是本目录的 \`references/modules.md\`。上文的相对链接（\`references/...\`）指向这些文件；在 DSH 中用工具读取，不要凭路径猜：

- 用 \`seedance_reference\` 工具按模块 ID 加载，例如 \`seedance_reference(module: "dialogue")\`；\`module: "index"\` 返回模块索引原文。
- 只加载本轮需要的模块，不要整库加载。必读项每轮都读，条件项按触发条件读。
- 需要原文目录时：\`${join(skillDir, 'references')}\`。

| ID | 类型 | 状态 | 加载条件 |
| --- | --- | --- | --- |
${index}

## 在 DSH 中完成视频生成配置

DSH 没有 MCP App 右侧面板。双版本提示词完成后，用 \`seedance_video_config\` 一次批量读取实时选项（\`action: "prepare"\`），再用 \`ask_user_question\` 把平台、账号、项目/会话、模型、模式、比例、分辨率和时长做成少量卡片让用户选择——不要把每个字段拆成一轮聊天提问，也不要向用户复述原始 JSON。用户明确确认后再 \`action: "submit"\` 并带 \`confirmed: true\`；中断后用 \`action: "resume"\` 查询原任务身份，不要重新提交。
`
}

/**
 * Load everything the host tool layer needs, once per plugin apply.
 *
 * @param pluginRoot - absolute plugin root directory.
 * @returns the skill directory, parsed metadata, module rows, and composed body.
 */
export function loadMethodology(pluginRoot) {
  const skillDir = resolve(pluginRoot, 'skills', 'seedance-director')
  const skillPath = join(skillDir, 'SKILL.md')
  const raw = existsSync(skillPath) ? readFileSync(skillPath, 'utf8') : ''
  const { data } = splitFrontmatter(raw)
  const modules = parseModuleIndex(join(skillDir, 'references', 'modules.md'))
  return {
    skillDir,
    name: data.name ?? 'seedance-director',
    description: data.description ?? '共创与修改中文 Seedance/即梦视频提示词。',
    modules,
    body: buildSkillBody(skillDir, modules),
  }
}

/**
 * Decide whether a module path is a readable regular file.
 * @param path - absolute candidate path.
 * @returns true when the file exists and is not a directory.
 */
export function isReadableFile(path) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}
