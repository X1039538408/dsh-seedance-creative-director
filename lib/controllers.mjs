/**
 * Bridge from DSH Host tools to the plugin's PowerShell video controllers.
 *
 * The upstream Codex plugin exposed this surface through an MCP stdio server
 * (`server/server.mjs`). DSH already owns the tool registry, so the same five
 * operations are registered as native Host tools and this module keeps only the
 * process boundary: resolve the controller script, map one JSON-shaped request
 * onto its arguments, run it, and read its JSON answer back.
 *
 * Nothing here imports a DSH package. A profile plugin is resolved from the
 * profile's own `node_modules`, so a runtime import of `@deepseek-ai/*` would
 * bind the plugin to a DSH install it cannot see. `node:` builtins only.
 *
 * @module dsh-seedance-creative-director/controllers
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** Controller script per provider, relative to the plugin root. */
const SCRIPTS = {
  libtv: join('tools', 'libtv_video_flow.ps1'),
  dreamina: join('tools', 'dreamina_video_flow.ps1'),
}

/** Providers this plugin can drive. */
export const PROVIDERS = ['libtv', 'dreamina']

/** Dreamina's two independent CLIs; LibTV has no adapter axis. */
export const ADAPTERS = ['canvas', 'conversation']

/**
 * PowerShell hosts to try, in order.
 *
 * PowerShell 7 is preferred on every platform: the controllers emit UTF-8 and
 * Windows PowerShell 5.1 decodes the non-ASCII skill text with the ANSI code
 * page, which surfaces as misleading parser errors rather than an encoding
 * problem. `powershell` stays last as a Windows-only fallback.
 */
function hosts() {
  return process.platform === 'win32' ? ['pwsh', 'pwsh.exe', 'powershell'] : ['pwsh']
}

/**
 * Read the single JSON answer a controller prints.
 *
 * Controllers are expected to print exactly one JSON document, but a profile or
 * module warning can precede it on stdout, so the whole output is tried first
 * and the last JSON-looking line second. A failure names the controller and
 * quotes the tail of what it actually wrote.
 *
 * @param raw - captured stdout.
 * @param stderr - captured stderr, used to improve the error message.
 * @returns the parsed controller answer.
 * @throws {Error} when no JSON document can be recovered.
 */
export function parseControllerOutput(raw, stderr = '') {
  const text = String(raw ?? '').trim()
  if (text === '') {
    throw new Error(`控制器没有返回结果${stderr ? `：${String(stderr).trim().slice(-2000)}` : ''}`)
  }
  try {
    return JSON.parse(text)
  } catch {}
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index])
    } catch {}
  }
  throw new Error(`控制器返回不是 JSON：${text.slice(-500)}`)
}

/**
 * Append one optional named argument.
 * @param args - accumulator, mutated in place.
 * @param flag - PowerShell parameter name.
 * @param value - value to pass; `undefined`, `null`, and `''` append nothing.
 */
function pushArg(args, flag, value) {
  if (value === undefined || value === null || value === '') return
  args.push(flag, String(value))
}

/**
 * Append one optional JSON argument.
 * @param args - accumulator, mutated in place.
 * @param flag - PowerShell parameter name.
 * @param value - value serialized as compact JSON.
 */
function pushJsonArg(args, flag, value) {
  if (value === undefined || value === null || value === '') return
  args.push(flag, JSON.stringify(value))
}

/**
 * Translate one controller-neutral request into that provider's parameters.
 *
 * The two controllers disagree on more than flag spelling: LibTV has no
 * session axis and names its task `-TaskId`, Dreamina has no project task id and
 * names its resume identity `-SubmitId`. PowerShell rejects an unknown named
 * parameter outright, so every provider-specific flag is gated here instead of
 * being passed and tolerated — the tool's JSON surface stays identical to the
 * upstream MCP tool that skills and callers already describe, while each
 * controller only ever receives parameters it declares.
 *
 * @param provider - `libtv` or `dreamina`.
 * @param action - controller action name.
 * @param input - tool arguments.
 * @returns the argument vector after the script path.
 */
export function controllerArgs(provider, action, input = {}) {
  const dreamina = provider === 'dreamina'
  const args = ['-Action', action]
  if (dreamina) args.push('-Adapter', String(input.adapter ?? 'canvas'))
  pushArg(args, '-Profile', input.profile)
  pushArg(args, dreamina ? '-ProjectId' : '-Project', input.projectId)
  if (dreamina) pushArg(args, '-SessionId', input.sessionId)
  pushArg(args, '-Model', input.model)
  pushArg(args, dreamina ? '-Mode' : '-ModeType', input.mode)
  pushArg(args, '-Prompt', input.prompt)
  pushJsonArg(args, '-ParametersJson', input.parameters)
  pushJsonArg(args, '-AssetManifestJson', input.assetManifest)
  if (dreamina) {
    if (input.assets !== undefined) pushJsonArg(args, '-AssetsJson', input.assets)
    if (input.assetRefs !== undefined) pushJsonArg(args, '-AssetsJson', input.assetRefs)
  } else if (input.assetRefs !== undefined) {
    pushJsonArg(args, '-AssetRefsJson', input.assetRefs)
  }
  pushArg(args, '-RunId', input.runId)
  if (dreamina) pushArg(args, '-SubmitId', input.submitId)
  else pushArg(args, '-TaskId', input.taskId)
  if (input.fresh) args.push('-Fresh')
  if (input.confirmed) args.push('-Confirmed')
  return args
}

/**
 * Run one controller script.
 *
 * The child runs with the plugin root as its working directory because the
 * controllers resolve `tools/libtv_profiles.ps1` and their state directories
 * relatively. Cancellation and the deadline both kill the child: a controller
 * left running would keep a paid submission in flight behind a tool call that
 * already reported failure.
 *
 * @param pluginRoot - absolute plugin root directory.
 * @param script - absolute controller path.
 * @param args - argument vector after the script path.
 * @param options - `signal` cancels, `timeoutMs` bounds the run.
 * @returns the child exit code, the parsed answer, and raw stderr.
 * @throws {Error} when the script is missing, cannot be started, times out, or answers nothing parseable.
 */
export function runController(pluginRoot, script, args, { signal, timeoutMs = 300_000 } = {}) {
  return new Promise((resolvePromise, reject) => {
    if (!existsSync(script)) {
      reject(new Error(`找不到控制器：${script}`))
      return
    }
    const candidates = hosts()
    let candidate = 0
    /** @type {ReturnType<typeof spawn> | undefined} */
    let child

    const attempt = () => {
      let settled = false
      /** @type {NodeJS.Timeout | undefined} */
      let timer
      let onAbort
      child = spawn(candidates[candidate], [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        script,
        ...args,
      ], {
        cwd: pluginRoot,
        windowsHide: true,
        env: { ...process.env },
      })
      let stdout = ''
      let stderr = ''
      const settle = (fn, value) => {
        if (settled) return
        settled = true
        if (timer !== undefined) clearTimeout(timer)
        if (onAbort !== undefined) signal?.removeEventListener('abort', onAbort)
        fn(value)
      }
      timer = setTimeout(() => {
        child?.kill()
        settle(reject, new Error(`控制器超时（${timeoutMs}ms）：${script}`))
      }, timeoutMs)
      if (signal !== undefined) {
        onAbort = () => {
          child?.kill()
          settle(reject, new Error('控制器已取消'))
        }
        if (signal.aborted) {
          onAbort()
          return
        }
        signal.addEventListener('abort', onAbort, { once: true })
      }
      child.stdout?.setEncoding('utf8')
      child.stderr?.setEncoding('utf8')
      child.stdout?.on('data', (chunk) => { stdout += chunk })
      child.stderr?.on('data', (chunk) => { stderr += chunk })
      child.on('error', (error) => {
        if (error.code === 'ENOENT' && candidate < candidates.length - 1) {
          settled = true
          if (timer !== undefined) clearTimeout(timer)
          candidate += 1
          attempt()
          return
        }
        settle(reject, new Error(`无法启动控制器运行环境：${error.message}`))
      })
      child.on('close', (code) => {
        try {
          settle(resolvePromise, { code, value: parseControllerOutput(stdout, stderr), stderr })
        } catch (error) {
          settle(reject, new Error(`${error.message}${stderr ? `；${String(stderr).trim().slice(-2000)}` : ''}`))
        }
      })
    }

    attempt()
  })
}

/**
 * Run one controller action end to end.
 *
 * @param pluginRoot - absolute plugin root directory.
 * @param provider - `libtv` or `dreamina`.
 * @param action - controller action name.
 * @param input - tool arguments.
 * @param options - `signal` and `timeoutMs` for the child process.
 * @returns the controller answer with the child exit code attached.
 * @throws {Error} for an unknown provider or any controller failure.
 */
export async function callController(pluginRoot, provider, action, input = {}, options = {}) {
  if (!PROVIDERS.includes(provider)) {
    throw new Error(`未知的视频平台：${String(provider)}（可用：${PROVIDERS.join('、')}）`)
  }
  const script = join(pluginRoot, SCRIPTS[provider])
  const result = await runController(pluginRoot, script, controllerArgs(provider, action, input), options)
  const value = result.value !== null && typeof result.value === 'object' ? result.value : { value: result.value }
  return { ...value, controllerExitCode: result.code }
}

/**
 * Report which controllers this installation can actually run.
 *
 * Used by the self-test and by the plugin's readiness answer so a missing script
 * or PowerShell host reads as a precise diagnosis instead of a generic failure.
 *
 * @param pluginRoot - absolute plugin root directory.
 * @returns one row per provider.
 */
export function controllerInventory(pluginRoot) {
  return PROVIDERS.map((provider) => ({
    provider,
    script: SCRIPTS[provider],
    present: existsSync(join(pluginRoot, SCRIPTS[provider])),
  }))
}
