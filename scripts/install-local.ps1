<#
.SYNOPSIS
Package this plugin for installation through the DSH plugin manager.

.DESCRIPTION
Builds a versioned .tgz beside the package and prints the exact file to install.
Use DSH Settings > Plugins to install that tarball as a bundle. The plugin
manager then records both the dependency and the bundle in the profile and
creates a managed generation, so the skill survives restarts and config imports.

Do not install by adding a file:///.../lib/index.mjs entry to cordis.patch.yml.
That legacy shortcut can load during a hot reload but is not a managed package;
Desktop may reject it on restart, and a config import can flatten its `insert`
block into a dangling entry.

.PARAMETER PluginPath
This plugin's package root. Defaults to the parent of this script.

.PARAMETER OutputDirectory
Directory for the versioned tarball. Defaults to the package root.

.EXAMPLE
pwsh -File scripts/install-local.ps1
# Then install the printed .tgz through DSH Settings > Plugins.
#>
[CmdletBinding()]
param(
    [string]$PluginPath = (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)),
    [string]$OutputDirectory = $PluginPath
)

$ErrorActionPreference = 'Stop'

$manifestPath = Join-Path $PluginPath 'package.json'
$entryPoint = Join-Path $PluginPath 'lib\index.mjs'
if (-not (Test-Path $manifestPath) -or -not (Test-Path $entryPoint)) {
    throw "找不到完整插件包：$PluginPath（用 -PluginPath 指定插件根目录）"
}

$npm = Get-Command npm -ErrorAction SilentlyContinue
if ($null -eq $npm) {
    throw '找不到 npm。请先安装 Node.js，或使用 DSH 自带的 Node.js 环境。'
}

$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace($manifest.name) -or [string]::IsNullOrWhiteSpace($manifest.version)) {
    throw "package.json 缺少 name 或 version：$manifestPath"
}
if ($manifest.dsh.bundle.patch -ne './cordis.patch.yml') {
    throw 'package.json 未声明 dsh.bundle.patch = ./cordis.patch.yml'
}

New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
Push-Location $PluginPath
try {
    $archiveName = (& $npm.Source pack --pack-destination $OutputDirectory --silent).Trim()
    if ($LASTEXITCODE -ne 0) {
        throw "npm pack 失败，退出码 $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$archivePath = Join-Path $OutputDirectory $archiveName
if (-not (Test-Path $archivePath)) {
    throw "npm pack 未生成预期安装包：$archivePath"
}

Write-Output "已生成可持久安装的插件包：$archivePath"
Write-Output '请在 DSH「设置 → 插件」中安装这个 .tgz，并保持该 bundle 为启用状态。'
Write-Output "卸载时在插件管理器中移除 $($manifest.name)，不要手改 cordis.patch.yml。"
