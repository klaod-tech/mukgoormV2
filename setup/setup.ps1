# 개발 환경을 한 번에 준비한다. 여러 번 실행해도 된다 (이미 있는 것은 건너뛴다).
# 실행:   powershell -ExecutionPolicy Bypass -File setup\setup.ps1
# 확인만: powershell -ExecutionPolicy Bypass -File setup\setup.ps1 -Check
param([switch]$Check)
$root = Split-Path $PSScriptRoot -Parent
$failed = @()

function Test-Program($name) {
    $found = Get-Command $name -ErrorAction SilentlyContinue | Select-Object -First 1
    # Windows에 기본으로 있는 가짜 python(스토어로 보내는 바로가기)은 설치된 것으로 치지 않는다
    return $found -and -not ($found.Source -like '*\WindowsApps\python*')
}

Write-Host '1. 프로그램 (setup/programs.txt)'
foreach ($line in Get-Content "$PSScriptRoot\programs.txt" -Encoding UTF8) {
    if ($line -match '^\s*(#|$)') { continue }
    $name, $id, $use = $line.Split('|') | ForEach-Object { $_.Trim() }
    if (Test-Program $name) { Write-Host "  [있음] $name"; continue }
    if ($Check) { Write-Host "  [없음] $name - $use"; $failed += $name; continue }
    Write-Host "  [설치] $name - $use"
    winget install --id $id --exact --source winget --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { $failed += $name }
}
# 방금 설치한 프로그램을 이 창에서 바로 쓸 수 있게 PATH를 다시 읽는다
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $env:Path

Write-Host '2. 화면 패키지 (web/package.json: vite, react 등)'
if ($Check) {
    if (Test-Path "$root\web\node_modules\vite") { Write-Host '  [있음] web/node_modules' }
    else { Write-Host '  [없음] web/node_modules'; $failed += 'web 패키지' }
} elseif (Test-Program 'npm') {
    Push-Location "$root\web"
    npm ci
    if ($LASTEXITCODE -ne 0) { $failed += 'web 패키지' }
    Pop-Location
} else { $failed += 'web 패키지' }

if ($failed.Count) {
    Write-Host "준비되지 않은 것: $($failed -join ', '). 방금 설치했다면 창을 새로 열고 다시 실행하세요."
    exit 1
}
Write-Host '모두 준비됐습니다. 실행 방법은 setup/README.md를 보세요.'
