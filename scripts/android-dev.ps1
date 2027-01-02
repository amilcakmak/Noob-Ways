param(
    [ValidateSet("Sync", "Build", "Run")]
    [string]$Mode = "Run",
    [string]$Device = $env:ANDROID_SERIAL,
    [switch]$SkipSync
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$AndroidDir = Join-Path $RepoRoot "android"
$ApkPath = Join-Path $AndroidDir "app\build\outputs\apk\debug\app-debug.apk"
$PackageName = "com.noobsways.game"
$LaunchActivity = "$PackageName/.MainActivity"

function Resolve-JdkHome {
    $candidates = @()
    if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
    $candidates += "C:\Program Files\Android\Android Studio\jbr"
    if (Test-Path "C:\Program Files\Eclipse Adoptium") {
        $candidates += (Get-ChildItem "C:\Program Files\Eclipse Adoptium" -Directory | Sort-Object Name -Descending | Select-Object -ExpandProperty FullName)
    }
    foreach ($candidate in $candidates) {
        $javaExe = Join-Path $candidate "bin\java.exe"
        if (-not (Test-Path $javaExe)) { continue }
        $releaseFile = Join-Path $candidate "release"
        $major = 0
        if (Test-Path $releaseFile) {
            $verLine = Get-Content $releaseFile | Where-Object { $_ -match '^JAVA_VERSION="(\d+)' } | Select-Object -First 1
            if ($verLine -match '^JAVA_VERSION="(\d+)') {
                $major = [int]$Matches[1]
            }
        }
        if ($major -eq 0) {
            $prevEap = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            try {
                $verOutput = & cmd /c "`"$javaExe`" -version 2>&1" | Select-Object -First 1
                if ($verOutput -match '"(\d+)') { $major = [int]$Matches[1] }
            } finally {
                $ErrorActionPreference = $prevEap
            }
        }
        if ($major -ge 21) {
            return $candidate
        }
    }
    throw "No JDK 21+ found. Install JDK 21+ or Android Studio JBR, or set JAVA_HOME."
}

Push-Location $RepoRoot
try {
    if (-not $SkipSync) {
        $nodeModulesStamp = Join-Path $RepoRoot "node_modules\.package-lock.json"
        $packageJson = Join-Path $RepoRoot "package.json"
        $packageLock = Join-Path $RepoRoot "package-lock.json"
        $needsInstall = -not (Test-Path $nodeModulesStamp)
        if (-not $needsInstall) {
            $stampTime = (Get-Item $nodeModulesStamp).LastWriteTimeUtc
            if ((Test-Path $packageJson) -and (Get-Item $packageJson).LastWriteTimeUtc -gt $stampTime) {
                $needsInstall = $true
            } elseif ((Test-Path $packageLock) -and (Get-Item $packageLock).LastWriteTimeUtc -gt $stampTime) {
                $needsInstall = $true
            }
        }
        if ($needsInstall) {
            Write-Host "==> Installing/updating npm dependencies (npm install --legacy-peer-deps)..." -ForegroundColor Cyan
            npm install --legacy-peer-deps
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        }

        Write-Host "==> Syncing web assets to Android (npm run android:sync)..." -ForegroundColor Cyan
        npm run android:sync
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    if ($Mode -eq "Sync") {
        Write-Host "==> Sync complete." -ForegroundColor Green
        exit 0
    }

    $env:JAVA_HOME = Resolve-JdkHome
    Write-Host "==> Using JAVA_HOME=$env:JAVA_HOME" -ForegroundColor Cyan

    Push-Location $AndroidDir
    try {
        Write-Host "==> Building debug APK (:app:assembleDebug)..." -ForegroundColor Cyan
        .\gradlew.bat :app:assembleDebug
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } finally {
        Pop-Location
    }

    if ($Mode -eq "Build") {
        Write-Host "==> Debug APK ready: $ApkPath" -ForegroundColor Green
        exit 0
    }

    # Resolve target Android device (prefer physical device over emulator if none specified)
    $deviceLines = adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "\tdevice$" }
    $devices = @($deviceLines | ForEach-Object { ($_ -split "\t")[0].Trim() })
    if ($devices.Count -eq 0) {
        throw "No connected Android device or emulator found in 'adb devices'."
    }

    if (-not $Device) {
        $physical = $devices | Where-Object { $_ -notlike "emulator-*" } | Select-Object -First 1
        $Device = if ($physical) { $physical } else { $devices[0] }
    } elseif ($devices -notcontains $Device) {
        throw "Requested device '$Device' is not connected. Available: $($devices -join ', ')"
    }

    Write-Host "==> Installing APK on $Device..." -ForegroundColor Cyan
    adb -s $Device install -r $ApkPath
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "==> Launching $LaunchActivity on $Device..." -ForegroundColor Cyan
    adb -s $Device shell am start -n $LaunchActivity
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "==> Done! App is running on $Device." -ForegroundColor Green
    Write-Host "    WebView DevTools: open chrome://inspect in Chrome/Edge." -ForegroundColor DarkGray
} finally {
    Pop-Location
}
