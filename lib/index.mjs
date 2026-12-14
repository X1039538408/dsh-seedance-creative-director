/**
 * Seedance 创意导演 — DSH Host half.
 *
 * Direct port of the `seedance-creative-director` Codex plugin
 * (https://github.com/X1039538408/yuanchuan-plugins). The upstream plugin shipped
 * three things: a director methodology skill, an MCP stdio server with five
 * `*_video_config` tools, and a PowerShell state machine that drives the local
 * LibTV / Dreamina CLIs. DSH already owns a tool registry and a skill catalog, so
 * the MCP server disappears and its surface is re-registered natively:
 *
 * | upstream                              | here                                   |
 * | ------------------------------------- | -------------------------------------- |
 * | `skills/seedance-director/**`          | one `seedance-director` skill + the    |
 * |                                       | `seedance_reference` module loader     |
 * | `prepare/refresh/validate/submit/`     | one `seedance_video_config` tool with  |
 * | `resume_video_config` MCP tools        | the same five actions (plus status)    |
 * | `server/server.mjs` (stdio transport)  | `lib/controllers.mjs` (direct spawn)   |
 * | `server/widget.html` (MCP App panel)   | native `ask_user_question` cards over  |
 * |                                       | the same live options                  |
 *
 * The plugin imports only `node:` builtins. A profile plugin is resolved from the
 * DSH profile's own `node_modules`, which does not contain `@deepseek-ai/*`, so a
 * runtime import of a DSH package would fail to resolve at load time.
 *
 * @module dsh-seedance-creative-director
 */

import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'
import { readFileSync } from 'node:fs'

import {
  ADAPTERS,
  PROVIDERS,
  callController,
  controllerInventory,
} from './controllers.mjs'
import { isReadableFile, loadMethodology, resolveModule } from './methodology.mjs'

/** Loader entry name. */
export const name = 'seedance-creative-director'

/** Hard dependencies: the two DSH registries this plugin writes into. */
export const inject = ['tools', 'skills']

/** Absolute plugin root, derived from this module's own URL. */
const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * The tool actions, mapped onto controller actions.
 *
 * `refresh` is the same controller action as `prepare` with `-Fresh`; keeping
 * both names means callers keep the upstream vocabulary while the controllers
 * keep their own.
 */
const ACTIONS = {
  prepare: { controller: 'prepare-video-config', summary: '读取实时可选项' },
  refresh: { controller: 'prepare-video-config', fresh: true, summary: '强制刷新实时可选项' },
  validate: { controller: 'validate-plan', summary: '预检配置' },
  submit: { controller: 'submit', confirmedRequired: true, summary: '确认并生成视频' },
  resume: { controller: 'resume', summary: '恢复原任务身份' },
  status: { controller: 'status', summary: '查询任务状态' },
  help: { controller: 'help', summary: '读取控制器帮助' },
}

/** Every action name this tool accepts. */
const ACTION_NAMES = Object.keys(ACTIONS)

/** Maximum rendered JSON characters before the summary is truncated. */
const MAX_RENDERED_JSON = 24_000

/**
 * Build the model-facing parameter schema.
 *
 * Hand-written JSON Schema, not a converted spec: the tool registry stores
 * `parameters` verbatim and projects it onto the model request, so this shape is
 * exactly what the model reads.
 *
 * @returns the JSON Schema for `seedance_video_config`.
 */
function videoConfigParameters() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      action: {
        type: 'string',
        enum: ACTION_NAMES,
        description:
          'prepare = 一次批量读取账号、项目/会话、素材、模型、参数 schema 与最近成功配置（只读）；refresh = 强制刷新同一批数据（只读）；validate = 只预检不定稿（只读）；submit = 提交付费生成，必须带 confirmed: true；resume = 用原 operationRef/submit_id 恢复，不会新建任务（只读）；status = 查询任务状态（只读）；help = 读取控制器帮助。',
      },
      provider: {
        type: 'string',
        enum: PROVIDERS,
        description: 'libtv 或 dreamina（即梦）。第一版一次只提交一个平台。',
      },
      adapter: {
        type: 'string',
        enum: ADAPTERS,
        description: '仅 dreamina：canvas（即梦画布 CLI）或 conversation（即梦对话 CLI）。两者容器与恢复身份不通用。',
      },
      profile: { type: 'string', description: '账号 profile ID，必须来自 prepare 返回的账号列表。' },
      projectId: { type: 'string', description: 'LibTV 项目或即梦容器 ID，必须来自 prepare 返回的列表。' },
      sessionId: { type: 'string', description: '仅 dreamina conversation：会话 ID。' },
      prompt: { type: 'string', description: '已定稿的视频提示词正文。' },
      model: { type: 'string', description: '模型名，必须来自 prepare 返回的模型列表。' },
      mode: { type: 'string', description: '模式值，必须来自该模型的实时 schema。' },
      parameters: {
        type: 'object',
        additionalProperties: true,
        description: '该模型 schema 允许的参数（比例、分辨率、时长等），键名与取值都用 prepare/validate 返回的实时项。',
      },
      assets: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: '仅 dreamina：素材绑定。',
      },
      assetManifest: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: '素材清单及其用途。',
      },
      assetRefs: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: 'LibTV 素材引用（{{Mixed N}} 顺序依据）或即梦素材绑定；控制器自行区分键名。',
      },
      runId: { type: 'string', description: '本控制器 run 状态 ID，同一 run 只提交一次。' },
      taskId: { type: 'string', description: '仅 libtv：原任务 ID，用于 resume/status。' },
      submitId: { type: 'string', description: '仅 dreamina：原 submit_id，用于 resume/status。' },
      fresh: { type: 'boolean', description: '绕过控制器的短时缓存。' },
      confirmed: { type: 'boolean', description: 'submit 必须为 true，表示用户已看到摘要并明确确认。' },
    },
    required: ['action', 'provider'],
  }
}

/**
 * Summarize one controller answer for the conversation card.
 *
 * The model reads the fenced JSON; the sentence above it exists so a reader
 * scrolling the transcript sees the outcome without parsing it. Known fields are
 * lifted only when present, so an unexpected controller answer still renders.
 *
 * @param value - the controller answer.
 * @param action - requested action name.
 * @param provider - requested provider.
 * @returns a short human-readable headline.
 */
function headline(value, action, provider) {
  const status = typeof value?.status === 'string' ? value.status : undefined
  const message = typeof value?.message === 'string' ? value.message : undefined
  const parts = [`${ACTIONS[action]?.summary ?? action} · ${provider}`]
  if (status !== undefined) parts.push(`状态：${status}`)
  if (message !== undefined && message !== '') parts.push(message)
  return parts.join('｜')
}

/**
 * Render a controller answer as one text content block.
 *
 * @param value - the controller answer.
 * @param action - requested action name.
 * @param provider - requested provider.
 * @returns the content blocks for the tool result.
 */
function renderConfig(value, action, provider) {
  let json
  try {
    json = JSON.stringify(value, null, 2)
  } catch {
    json = '{"error":"控制器结果无法序列化"}'
  }
  const truncated = json.length > MAX_RENDERED_JSON
  const body = truncated
    ? `${json.slice(0, MAX_RENDERED_JSON)}\n…（已截断，共 ${json.length} 字符）`
    : json
  return [{
    type: 'text',
    text: `${headline(value, action, provider)}\n\n\`\`\`json\n${body}\n\`\`\``,
  }]
}

/**
 * Build the `seedance_reference` tool.
 *
 * @param methodology - the loaded methodology.
 * @returns a registry-ready tool definition.
 */
function referenceTool(methodology) {
  const ids = methodology.modules.map((row) => row.id)
  return {
    name: 'seedance_reference',
    description:
      `Load one built-in Seedance director method module by id (${ids.join(', ')}, or "index" for the raw module index). Call it after the seedance-director skill tells you which module a task needs, and load only the modules that task needs. Read-only; serves the plugin's own Markdown.`,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        module: {
          type: 'string',
          description: `模块 ID。可用：${ids.join('、')}；或用 "index" 取模块索引原文。`,
        },
      },
      required: ['module'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{
        type: 'text',
        text: `## Seedance 模块 ${value?.module ?? ''}\n\n${value?.content ?? ''}`,
      }],
    },
    presentCall: (args) => ({
      card: 'generic',
      title: `Seedance 方法论 · ${String(args?.module ?? '')}`,
      kind: 'read',
      rawInput: args,
    }),
    isConcurrencySafe: () => true,
    execute(args) {
      const requested = String(args?.module ?? '').trim()
      if (requested === '') throw new Error('必须提供 module（模块 ID 或 "index"）')
      if (requested === 'index') {
        const indexPath = join(methodology.skillDir, 'references', 'modules.md')
        if (!isReadableFile(indexPath)) throw new Error(`找不到模块索引：${indexPath}`)
        return {
          module: 'index',
          content: readFileSync(indexPath, 'utf8'),
          available: methodology.modules.map((row) => ({ id: row.id, when: row.when })),
        }
      }
      const found = resolveModule(methodology.skillDir, methodology.modules, requested)
      if (found === undefined) {
        throw new Error(
          `未知模块 ${JSON.stringify(requested)}。可用模块：${ids.join('、')}；或用 "index"。`,
        )
      }
      if (!isReadableFile(found.absolute)) {
        throw new Error(`模块 ${requested} 的文件不存在：${found.absolute}`)
      }
      return {
        module: found.id,
        kind: found.kind,
        content: readFileSync(found.absolute, 'utf8'),
        available: methodology.modules.map((row) => ({ id: row.id, when: row.when })),
      }
    },
  }
}

/**
 * Build the `seedance_video_config` tool.
 *
 * The paid submission gate lives here rather than only in the skill prose: an
 * unconfirmed `submit` is refused before any controller starts, so no state
 * machine can be nudged into spending platform credits by a model that skipped
 * the confirmation step.
 *
 * @returns a registry-ready tool definition.
 */
function videoConfigTool() {
  return {
    name: 'seedance_video_config',
    description:
      'Read, preflight, submit, and resume local LibTV / Dreamina (即梦) video generation through this plugin\'s PowerShell controllers. Use `prepare` first when a Seedance prompt is final and the user wants video: it batch-reads the live accounts, projects or sessions, models, parameter schemas and cached defaults, and every option you show the user must come from its answer — never invent model names, ratios, resolutions, or durations. Then collect the user\'s choices in a few `ask_user_question` cards, `validate` the plan, and only call `submit` with `confirmed: true` after the user has seen the summary and explicitly agreed. After an interruption use `resume` with the original runId plus taskId or submitId; never submit the same intent twice.',
    parameters: videoConfigParameters(),
    output: {
      schema: { type: 'object' },
      render: (args, value) => renderConfig(value, String(args?.action ?? ''), String(args?.provider ?? '')),
    },
    presentCall: (args) => ({
      card: 'generic',
      title: `Seedance 视频生成 · ${String(args?.action ?? '')} · ${String(args?.provider ?? '')}`,
      kind: 'execute',
      rawInput: args,
    }),
    // A controller drives one local CLI and its state files; two runs of the
    // same provider in parallel would race the same run directory.
    isConcurrencySafe: () => false,
    timeoutMs: 600_000,
    async execute(args, exec) {
      const action = String(args?.action ?? '')
      const provider = String(args?.provider ?? '')
      const spec = ACTIONS[action]
      if (spec === undefined) {
        throw new Error(`未知 action ${JSON.stringify(action)}。可用：${ACTION_NAMES.join('、')}`)
      }
      if (!PROVIDERS.includes(provider)) {
        throw new Error(`未知 provider ${JSON.stringify(provider)}。可用：${PROVIDERS.join('、')}`)
      }
      if (spec.confirmedRequired === true && args?.confirmed !== true) {
        throw new Error('提交前必须由用户明确确认：先展示预检摘要并等用户同意，再带 confirmed: true 调用 submit。')
      }
      const inventory = controllerInventory(PLUGIN_ROOT)
      const row = inventory.find((entry) => entry.provider === provider)
      if (row?.present !== true) {
        throw new Error(
          `平台 ${provider} 的控制器脚本缺失（${row?.script ?? provider}）。请重新安装本插件。`,
        )
      }
      const input = { ...args }
      if (spec.fresh === true) input.fresh = true
      if (spec.confirmedRequired === true) input.confirmed = true
      const value = await callController(PLUGIN_ROOT, provider, spec.controller, input, {
        signal: exec?.signal,
        timeoutMs: 600_000,
      })
      return { action, provider, ...value }
    },
  }
}

/**
 * Register the skill and both tools.
 *
 * Everything registered here is bound to the plugin's own fiber through the
 * registries' disposers, which Cordis runs on unload — a hot reload replaces the
 * skill and the tools instead of stacking a second copy beside them.
 *
 * @param ctx - plugin context carrying `tools` and `skills`.
 */
export function apply(ctx) {
  const methodology = loadMethodology(PLUGIN_ROOT)

  ctx.skills.register({
    name: methodology.name,
    description: methodology.description,
    whenToUse:
      '用户要根据参考图、简略脚本或已有提示词共创/修改中文 Seedance（即梦）视频提示词，梳理剧情因果、动作连续性或多轮局部修改时。',
    source: 'bundled',
    provider: 'seedance-creative-director',
    resourceBase: { kind: 'directory', path: methodology.skillDir },
    invocation: { modelInvocable: true, userInvocable: true },
    metadata: {
      upstream: 'seedance-creative-director@0.1.25',
      modules: methodology.modules.length,
    },
    content: methodology.body,
  })

  ctx.tools.register(referenceTool(methodology))
  ctx.tools.register(videoConfigTool())
}
