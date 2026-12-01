param(
    [Parameter(Mandatory = $true)]
    [string]$PanelRoot
)

$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskPanelRoot = [IO.Path]::GetFullPath($PanelRoot)
$taskPanelModules = Join-Path $taskPanelRoot 'node_modules'
$taskLocalModules = Join-Path $taskRoot 'frontend\node_modules'
$taskCreatedLink = $false

if (!(Test-Path -LiteralPath (Join-Path $taskPanelModules 'zod'))) {
    throw "找不到 Calagopus workspace 相依套件：$taskPanelModules"
}

if (!(Test-Path -LiteralPath $taskLocalModules)) {
    New-Item -ItemType Junction -Path $taskLocalModules -Target $taskPanelModules | Out-Null
    $taskCreatedLink = $true
}

try {
    Push-Location (Join-Path $taskRoot 'frontend')
    try {
        & node --experimental-strip-types --test src/schemas.test.ts src/routeVisibility.test.ts src/playerCountCard.test.ts
        if ($LASTEXITCODE -ne 0) { throw "前端測試失敗，exit code: $LASTEXITCODE" }
    } finally {
        Pop-Location
    }
} finally {
    if ($taskCreatedLink) {
        $taskLink = Get-Item -LiteralPath $taskLocalModules -Force
        $taskTarget = [IO.Path]::GetFullPath([string]$taskLink.Target)
        if ($taskLink.LinkType -ne 'Junction' -or $taskTarget -ne $taskPanelModules) {
            throw '拒絕移除未通過驗證的 node_modules 連結。'
        }
        Remove-Item -LiteralPath $taskLocalModules -Force
    }
}
