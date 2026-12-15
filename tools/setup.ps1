# Installs what "Play Dune.bat" needs on Windows, with winget: Python 3 (needed) and ffmpeg (for the videos and,
# with adplay, the music). Anything already installed is left alone. Run it from "Setup Dune.bat", or:
#
#     powershell -NoProfile -ExecutionPolicy Bypass -File tools\setup.ps1 [-Yes]
#
# -Yes installs without asking first. adplay has no Windows package: see the note this script prints.
param([switch]$Yes)

$ErrorActionPreference = 'Continue'
$PythonId = 'Python.Python.3.13'
$FfmpegId = 'Gyan.FFmpeg'

function Say($msg) { Write-Host "== $msg" }

function Update-PathFromRegistry {
    # winget changes PATH for new windows only, and this window may be older than an earlier install: read PATH
    # again (keeping this window's own entries) so the checks see everything that is installed.
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $env:Path
}

# winget's exit codes that mean the package is installed already.
$WingetAlreadyInstalled = @(-1978335189, -1978335135)   # 0x8A15002B (no newer version), 0x8A150061

function Test-Python {
    # A real Python 3, not the Microsoft Store's "python" shortcut, which only opens the Store. Returns the
    # command that works ("py -3" or "python"), or $null.
    foreach ($cmd in @(@('py', '-3'), @('python'))) {
        if (-not (Get-Command $cmd[0] -ErrorAction SilentlyContinue)) { continue }
        $exe = $cmd[0]
        $pre = @($cmd | Select-Object -Skip 1)
        try {
            $out = & $exe @pre -c 'import sys; print(sys.version_info[0])' 2>$null
            if ($LASTEXITCODE -eq 0 -and "$out".Trim() -eq '3') { return ($cmd -join ' ') }
        } catch {}
    }
    return $null
}

function Test-Command($name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }

function Install-WithWinget($id, $what) {
    Say "Installing $what ($id) with winget..."
    winget install --id $id -e --source winget --accept-package-agreements --accept-source-agreements --disable-interactivity
    $code = $LASTEXITCODE
    if ($WingetAlreadyInstalled -contains $code) {
        Say "$what is installed already (winget says so), but this window cannot find it yet."
    } elseif ($code -ne 0) {
        Say "winget could not install $what (exit code $code)."
        return $false
    }
    Update-PathFromRegistry
    return $true
}

# What is there already.
Update-PathFromRegistry
$python = Test-Python
$hasFfmpeg = Test-Command 'ffmpeg'
$hasAdplay = Test-Command 'adplay'

if ($python) { Say "Python 3: found ($python)" } else { Say 'Python 3: not found' }
if ($hasFfmpeg) { Say 'ffmpeg: found' } else { Say 'ffmpeg: not found (the game would have no videos, music or HD sprites)' }
if ($hasAdplay) { Say 'adplay: found' } else { Say 'adplay: not found (the game would have no music)' }

$todo = @()
if (-not $python) { $todo += ,@($PythonId, 'Python 3') }
if (-not $hasFfmpeg) { $todo += ,@($FfmpegId, 'ffmpeg') }

if ($todo.Count -gt 0) {
    if (-not (Test-Command 'winget')) {
        Say 'winget is not available on this computer, so install these yourself:'
        if (-not $python) { Write-Host '   Python 3: https://www.python.org/downloads/  (tick "Add python.exe to PATH")' }
        if (-not $hasFfmpeg) { Write-Host '   ffmpeg:   https://www.gyan.dev/ffmpeg/builds/  (put its bin folder on PATH)' }
        Write-Host '   winget comes with "App Installer" from the Microsoft Store.'
        exit 1
    }
    $names = ($todo | ForEach-Object { $_[1] }) -join ' and '
    if (-not $Yes) {
        $answer = Read-Host "Install $names with winget now? [Y/n]"
        if ($answer -and $answer.Trim().ToLower() -notin @('y', 'yes')) {
            Say 'Nothing installed.'
            exit 1
        }
    }
    foreach ($item in $todo) { [void](Install-WithWinget $item[0] $item[1]) }
}

# Check again, after any installs.
$python = Test-Python
$hasFfmpeg = Test-Command 'ffmpeg'
$ok = $true
Write-Host ''
if ($python) {
    Say "Python 3: ready ($python)"
} else {
    $ok = $false
    Say 'Python 3: still not found. If it was just installed, close this window and run Setup again;'
    Say '   otherwise install it from https://www.python.org/downloads/'
}
if ($hasFfmpeg) { Say 'ffmpeg: ready' } else { Say 'ffmpeg: still not found (the game builds without videos, music and HD sprites)' }
if (-not $hasAdplay) {
    Say 'adplay: has no Windows package, so the music is skipped. For the music, either build adplay from'
    Say '   https://github.com/adplug/adplay-unix and put it on PATH, or run the launcher inside WSL'
    Say '   (in WSL: sh tools/setup.sh, then python3 -I tools/launch.py).'
}
Write-Host ''
if ($ok) {
    Say 'Done. Now double-click "Play Dune.bat". If it was open already, close it first: it needs a new window'
    Say '   to see what was installed.'
    exit 0
}
exit 1
