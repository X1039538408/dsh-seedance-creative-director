<#
.SYNOPSIS
Run the controller tests with a pinned Pester 5 in an isolated module cache.

.DESCRIPTION
PowerShell 7 on some machines ships only Pester 3.4, while GitHub's Windows
runner uses Pester 5. The tests use Pester 5 syntax. This helper downloads the
pinned version with Save-Module into the system temporary directory when it is
not already cached, then imports it only for this process. It does not install
a global PowerShell module or change the user's profile.
#>
[CmdletBinding()]
param(
    [string]$PesterVersion = '5.7.1'
)

$ErrorActionPreference = 'Stop'
$moduleCache = Join-Path ([IO.Path]::GetTempPath()) "dsh-pester-$PesterVersion"
$manifest = Join-Path $moduleCache "Pester\$PesterVersion\Pester.psd1"
if (-not (Test-Path -LiteralPath $manifest -PathType Leaf)) {
    New-Item -ItemType Directory -Path $moduleCache -Force | Out-Null
    Save-Module -Name Pester -RequiredVersion $PesterVersion -Path $moduleCache -Force -ErrorAction Stop
}
if (-not (Test-Path -LiteralPath $manifest -PathType Leaf)) {
    throw "Pester $PesterVersion was not found at the expected path: $manifest"
}

Import-Module -Name $manifest -Force -ErrorAction Stop
$tests = Join-Path (Split-Path -Parent $PSScriptRoot) 'tools\tests'
$result = Invoke-Pester -Path $tests -PassThru -Output Detailed
if ($result.FailedCount -gt 0 -or $result.PassedCount -eq 0 -or $result.PassedCount -ne $result.TotalCount) {
    throw "Controller tests failed: passed $($result.PassedCount), failed $($result.FailedCount), total $($result.TotalCount)."
}
Write-Output "Pester ${PesterVersion}: $($result.PassedCount)/$($result.TotalCount) passed."
