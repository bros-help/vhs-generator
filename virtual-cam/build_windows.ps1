$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

Write-Host "==> Setting up Python build environment..." -ForegroundColor Cyan
if (-not (Test-Path ".venv-build")) {
    python -m venv .venv-build
}

$Py = Join-Path $Root ".venv-build\Scripts\python.exe"
$PyInstaller = Join-Path $Root ".venv-build\Scripts\pyinstaller.exe"

& $Py -m pip install --upgrade pip
& $Py -m pip install -r requirements.txt pyinstaller

Write-Host "==> Running offline pipeline sanity check..." -ForegroundColor Cyan
& $Py vhs_cam.py --test --preset worn --test-output dist\ci_sanity.png
if (-not (Test-Path "dist\ci_sanity.png")) {
    throw "Sanity test failed: dist\ci_sanity.png was not generated."
}

Write-Host "==> Building folder distribution (for Inno Setup)..." -ForegroundColor Cyan
& $PyInstaller `
    --noconfirm `
    --clean `
    --onedir `
    --console `
    --name vhs-cam `
    --icon assets\vhs-icon.ico `
    --collect-all pyvirtualcam `
    --collect-all cv2 `
    vhs_cam.py

Write-Host "==> Building standalone portable vhs-cam.exe..." -ForegroundColor Cyan
& $PyInstaller `
    --noconfirm `
    --clean `
    --onefile `
    --console `
    --name vhs-cam-portable `
    --icon assets\vhs-icon.ico `
    --collect-all pyvirtualcam `
    --collect-all cv2 `
    vhs_cam.py

Move-Item -Force "dist\vhs-cam-portable.exe" "dist\vhs-cam-standalone.exe"

$IsccCandidates = @(
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
    "${env:ProgramFiles}\Inno Setup 6\ISCC.exe",
    "iscc"
)

$IsccPath = $null
foreach ($cand in $IsccCandidates) {
    if ($cand -eq "iscc") {
        $cmd = Get-Command iscc -ErrorAction SilentlyContinue
        if ($cmd) { $IsccPath = $cmd.Source; break }
    } elseif (Test-Path $cand) {
        $IsccPath = $cand
        break
    }
}

if (-not $IsccPath) {
    throw "Inno Setup 6 (ISCC.exe) not found. Install it via: winget install JRSoftware.InnoSetup"
}

Write-Host "==> Compiling Inno Setup installer with $IsccPath..." -ForegroundColor Cyan
& $IsccPath "installer\vhs-cam.iss"

Write-Host "==> Build complete:" -ForegroundColor Green
Write-Host "    Installer : $Root\dist\installer\vhs-cam-setup.exe"
Write-Host "    Standalone: $Root\dist\vhs-cam-standalone.exe"
