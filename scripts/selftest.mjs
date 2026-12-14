/**
 * Offline self-test for the Seedance 创意导演 DSH plugin.
 *
 * Runs without DSH: it builds a minimal stand-in for the two registries the
 * plugin writes into, applies the real plugin module to it, and then exercises
 * every pure path — skill composition, the module index, both tools' validation
 * branches, and the controller argument mapping. Nothing here spawns PowerShell,
 * so the suite is safe to run anywhere and never touches a paid platform.
 *
 * `--live` adds one controller round trip per provider (`-Action help`), which
 * proves the script/parameter contract against the installed PowerShell without
 * reading accounts or submitting anything.
 *
 * Usage: node ./scripts/selftest.mjs [--live]
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { controllerArgs, parseControllerOutput, runController } from '../lib/controllers.mjs'
import { parseModuleIndex, resolveModule, splitFrontmatter } from '../lib/methodology.mjs'

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LIVE = process.argv.includes('--live')

let failures = 0
let checks = 0

/**
 * Assert one condition.
 * @param label - what is being checked.
 * @param condition - the condition that must hold.
 * @param detail - extra context printed on failure.
 */
function check(label, condition, detail = '') {
  checks += 1
  if (condition) {
    console.log(`  ok   ${label}`)
    return
  }
  failures += 1
  console.log(`  FAIL ${label}${detail === '' ? '' : ` — ${detail}`}`)
}

/**
 * Assert that a synchronous call throws, and that the message mentions a phrase.
 * @param label - what is being checked.
 * @param fn - the call expected to throw.
 * @param phrase - substring the message must contain.
 */
function throws(label, fn, phrase) {
  checks += 1
  try {
    fn()
    failures += 1
    console.log(`  FAIL ${label} — did not throw`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes(phrase)) {
      console.log(`  ok   ${label}`)
      return
    }
    failures += 1
    console.log(`  FAIL ${label} — message ${JSON.stringify(message)} lacks ${JSON.stringify(phrase)}`)
  }
}

/**
 * Await a rejection and check its message.
 * @param label - what is being checked.
 * @param promise - the call expected to reject.
 * @param phrase - substring the message must contain.
 */
async function rejects(label, promise, phrase) {
  checks += 1
  try {
    await promise
    failures += 1
    console.log(`  FAIL ${label} — did not reject`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes(phrase)) {
      console.log(`  ok   ${label}`)
      return
    }
    failures += 1
    console.log(`  FAIL ${label} — message ${JSON.stringify(message)} lacks ${JSON.stringify(phrase)}`)
  }
}

/**
 * Collect every file under a directory.
 * @param dir - absolute directory.
 * @returns absolute file paths.
 */
function walk(dir) {
  const found = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absolute = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...walk(absolute))
    else found.push(absolute)
  }
  return found
}

/** A registry stand-in that records what a plugin registered. */
function fakeRegistry() {
  const registrations = []
  return {
    registrations,
    register(definition) {
      registrations.push(definition)
      return () => {}
    },
  }
}

console.log('Seedance 创意导演 · DSH plugin self-test\n')

// ---------------------------------------------------------------------------
console.log('1. plugin module shape')
const plugin = await import('../lib/index.mjs')
check('exports a stable loader name', plugin.name === 'seedance-creative-director', plugin.name)
check('declares hard dependencies on tools and skills', Array.isArray(plugin.inject)
  && plugin.inject.includes('tools') && plugin.inject.includes('skills'), JSON.stringify(plugin.inject))
check('exports apply()', typeof plugin.apply === 'function')

const skills = fakeRegistry()
const tools = fakeRegistry()
plugin.apply({ skills, tools, get: () => undefined })
check('registers exactly one skill', skills.registrations.length === 1, String(skills.registrations.length))
check('registers exactly two tools', tools.registrations.length === 2, String(tools.registrations.length))

// ---------------------------------------------------------------------------
console.log('\n2. skill registration')
const skill = skills.registrations[0] ?? {}
check('skill name is kebab-case', /^[a-z0-9]+(-[a-z0-9]+)*$/.test(skill.name ?? ''), skill.name)
check('skill carries a description', typeof skill.description === 'string' && skill.description.length > 20)
check('skill carries a whenToUse hint', typeof skill.whenToUse === 'string' && skill.whenToUse.length > 10)
check('skill source is bundled', skill.source === 'bundled', skill.source)
check('skill exposes its reference directory', skill.resourceBase?.kind === 'directory'
  && existsSync(skill.resourceBase.path), JSON.stringify(skill.resourceBase))
check('frontmatter did not leak into the body', !String(skill.content).startsWith('---'))
check('body keeps the upstream workflow heading', String(skill.content).includes('## 每轮工作方式'))
check('body documents the module loader', String(skill.content).includes('seedance_reference'))
check('body documents the native question flow', String(skill.content).includes('ask_user_question'))
check('body lists the module index table', String(skill.content).includes('| dialogue |'))
check('invocation allows both model and user', skill.invocation?.modelInvocable === true
  && skill.invocation?.userInvocable === true, JSON.stringify(skill.invocation))

// ---------------------------------------------------------------------------
console.log('\n3. methodology module index')
const skillDir = join(PLUGIN_ROOT, 'skills', 'seedance-director')
const modules = parseModuleIndex(join(skillDir, 'references', 'modules.md'))
check('parsed at least 25 modules', modules.length >= 25, String(modules.length))
check('every module id is unique', new Set(modules.map((row) => row.id)).size === modules.length)
const unreadable = modules.filter((row) => {
  const found = resolveModule(skillDir, modules, row.id)
  return found === undefined || !existsSync(found.absolute)
})
check('every indexed module file exists', unreadable.length === 0,
  unreadable.map((row) => `${row.id}->${row.path}`).join(', '))
check('required modules are marked 必读', modules.filter((row) => row.status === '必读').length >= 6,
  String(modules.filter((row) => row.status === '必读').length))
const { body: skillBody } = splitFrontmatter(readFileSync(join(skillDir, 'SKILL.md'), 'utf8'))
check('SKILL.md frontmatter describes the skill', skillBody.length > 2000, String(skillBody.length))

// ---------------------------------------------------------------------------
console.log('\n4. seedance_reference tool')
const referenceTool = tools.registrations.find((entry) => entry.name === 'seedance_reference') ?? {}
const configTool = tools.registrations.find((entry) => entry.name === 'seedance_video_config') ?? {}
check('both tools are registered under their expected names',
  referenceTool.name === 'seedance_reference' && configTool.name === 'seedance_video_config')
check('reference tool declares an object schema', referenceTool.parameters?.type === 'object')
check('reference tool declares an output renderer', typeof referenceTool.output?.render === 'function')

const indexAnswer = referenceTool.execute({ module: 'index' })
check('index returns the raw module index', String(indexAnswer.content).includes('# 模块索引'))
check('index echoes the available modules', indexAnswer.available.length === modules.length)
const dialogue = referenceTool.execute({ module: 'dialogue' })
check('a module loads its Markdown body', String(dialogue.content).length > 200
  && String(dialogue.content).includes('#'), String(dialogue.content).length)
check('a module answer names itself', dialogue.module === 'dialogue', dialogue.module)
throws('an unknown module is refused with the available ids',
  () => referenceTool.execute({ module: 'nope' }), '未知模块')
throws('an empty module id is refused', () => referenceTool.execute({}), '必须提供 module')
const referenceRender = referenceTool.output.render({ module: 'dialogue' }, dialogue)
check('reference render produces one text block',
  referenceRender.length === 1 && referenceRender[0].type === 'text')

// ---------------------------------------------------------------------------
console.log('\n5. seedance_video_config tool')
const params = configTool.parameters ?? {}
check('actions are enumerated', Array.isArray(params.properties?.action?.enum)
  && params.properties.action.enum.includes('submit'), JSON.stringify(params.properties?.action?.enum))
check('providers are enumerated', JSON.stringify(params.properties?.provider?.enum) === '["libtv","dreamina"]')
check('action and provider are required', JSON.stringify(params.required) === '["action","provider"]')
check('tool declares a non-parallel classifier', configTool.isConcurrencySafe?.() === false)
check('tool declares a positive timeout', typeof configTool.timeoutMs === 'number' && configTool.timeoutMs > 0)

await rejects('submit without confirmation is refused before any controller runs',
  configTool.execute({ action: 'submit', provider: 'libtv' }, { signal: undefined }), '必须由用户明确确认')
await rejects('an unknown action is refused',
  configTool.execute({ action: 'nope', provider: 'libtv' }, {}), '未知 action')
await rejects('an unknown provider is refused',
  configTool.execute({ action: 'prepare', provider: 'nope' }, {}), '未知 provider')

const configRender = configTool.output.render({ action: 'prepare', provider: 'libtv' }, {
  action: 'prepare', provider: 'libtv', status: 'ready', profiles: [],
})
check('config render includes the headline and the JSON body',
  String(configRender[0].text).includes('状态：ready') && String(configRender[0].text).includes('```json'))

// ---------------------------------------------------------------------------
console.log('\n6. controller argument mapping')
const libtvArgs = controllerArgs('libtv', 'prepare-video-config', {
  profile: 'p1', projectId: 'proj', model: 'm', mode: 'ratio', sessionId: 'sess',
  taskId: 'task', submitId: 'sub', parameters: { ratio: '16:9' }, assetRefs: [{ id: 1 }], fresh: true,
})
check('libtv keeps its own flag names', libtvArgs.includes('-Project') && libtvArgs.includes('-ModeType')
  && libtvArgs.includes('-TaskId') && libtvArgs.includes('-AssetRefsJson'))
check('libtv never receives Dreamina-only flags',
  !libtvArgs.includes('-SessionId') && !libtvArgs.includes('-SubmitId') && !libtvArgs.includes('-ProjectId'))
check('libtv passes -Fresh for a forced refresh', libtvArgs.includes('-Fresh'))
check('json arguments stay compact', libtvArgs[libtvArgs.indexOf('-ParametersJson') + 1] === '{"ratio":"16:9"}')

const dreaminaArgs = controllerArgs('dreamina', 'submit', {
  adapter: 'conversation', profile: 'p2', projectId: 'c1', sessionId: 's1', mode: 'duration',
  taskId: 'ignored', submitId: 'sid', confirmed: true, assetRefs: [{ id: 2 }],
})
check('dreamina keeps its own flag names', dreaminaArgs.includes('-ProjectId') && dreaminaArgs.includes('-Mode')
  && dreaminaArgs.includes('-SessionId') && dreaminaArgs.includes('-SubmitId') && dreaminaArgs.includes('-AssetsJson'))
check('dreamina never receives LibTV-only flags',
  !dreaminaArgs.includes('-TaskId') && !dreaminaArgs.includes('-Project') && !dreaminaArgs.includes('-ModeType'))
check('dreamina defaults its adapter to canvas',
  controllerArgs('dreamina', 'help', {}).join(' ').includes('-Adapter canvas'))
check('dreamina passes -Confirmed for a confirmed submit', dreaminaArgs.includes('-Confirmed'))

// ---------------------------------------------------------------------------
console.log('\n7. controller output parsing')
check('plain JSON parses', parseControllerOutput('{"status":"ok"}').status === 'ok')
check('JSON after a warning line parses', parseControllerOutput('warning: x\n{"status":"ok"}').status === 'ok')
throws('an empty answer names the failure', () => parseControllerOutput('   '), '控制器没有返回结果')
throws('a non-JSON answer quotes its tail', () => parseControllerOutput('boom'), '控制器返回不是 JSON')

// ---------------------------------------------------------------------------
console.log('\n8. package hygiene')
const libFiles = walk(join(PLUGIN_ROOT, 'lib'))
check('lib contains the three modules', libFiles.length === 3, libFiles.map((f) => f.split(/[\\/]/).pop()).join(','))
const dshImports = libFiles.filter((file) => /from\s+['"]@deepseek-ai\//.test(readFileSync(file, 'utf8')))
check('no lib module imports a DSH package', dshImports.length === 0,
  dshImports.map((file) => file.split(/[\\/]/).pop()).join(','))
const manifest = JSON.parse(readFileSync(join(PLUGIN_ROOT, 'package.json'), 'utf8'))
check('manifest declares the bundle patch', manifest.dsh?.bundle?.patch === './cordis.patch.yml')
check('manifest is an ES module', manifest.type === 'module', manifest.type)
check('manifest entry exists', existsSync(join(PLUGIN_ROOT, manifest.main)), manifest.main)
check('bundle patch names this package', readFileSync(join(PLUGIN_ROOT, 'cordis.patch.yml'), 'utf8')
  .includes(`name: ${manifest.name}`))
check('manifest declares no client half', manifest.dsh?.client === undefined)
const controllerScripts = ['libtv_video_flow.ps1', 'dreamina_video_flow.ps1']
  .map((file) => join(PLUGIN_ROOT, 'tools', file))
check('both controllers ship', controllerScripts.every((file) => existsSync(file) && statSync(file).size > 1000))
check('manifest uses a stable SemVer version', /^\d+\.\d+\.\d+$/.test(manifest.version ?? ''), manifest.version)
check('manifest declares the verified DSH compatibility range',
  manifest.engines?.dsh === '^0.3.0-rc.2', manifest.engines?.dsh)
check('manifest declares Node >=22', manifest.engines?.node === '>=22', manifest.engines?.node)
check('manifest points to the independent DSH repository',
  manifest.repository?.url === 'git+https://github.com/X1039538408/dsh-seedance-creative-director.git',
  manifest.repository?.url)
check('manifest includes its market icon source', existsSync(join(PLUGIN_ROOT, 'assets', 'icon.svg')))

// ---------------------------------------------------------------------------
if (LIVE) {
  console.log('\n9. live controller round trip (-Action help)')
  for (const [provider, script] of [
    ['libtv', join(PLUGIN_ROOT, 'tools', 'libtv_video_flow.ps1')],
    ['dreamina', join(PLUGIN_ROOT, 'tools', 'dreamina_video_flow.ps1')],
  ]) {
    try {
      const answer = await runController(PLUGIN_ROOT, script, ['-Action', 'help'], { timeoutMs: 120_000 })
      const hasAnswer = answer.value !== null && typeof answer.value === 'object'
      check(`${provider} controller answered -Action help`, hasAnswer, JSON.stringify(answer.value).slice(0, 300))
    } catch (error) {
      check(`${provider} controller answered -Action help`, false, error.message)
    }
  }
} else {
  console.log('\n9. live controller round trip — skipped (pass --live to run it)')
}

// ---------------------------------------------------------------------------
console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'}: ${checks - failures}/${checks} checks passed`)
if (failures > 0) process.exitCode = 1
