# Builds the Android app for phones, tablets and Android TV. It uses Android Studio's own tools and no packages.
# Run from the Kanta folder:  powershell -ExecutionPolicy Bypass -File android\build.ps1
# Makes dist\Kantahanan-Android.apk, one file with the app and all MIDI songs. Run windows\build.ps1 first: it packs the songs.
# Add -Test to make a copy that Chrome's developer tools can inspect. Do not share that copy.
# Add -Small to leave the songs out, for a device with little free space. CLAUDE.md explains how to copy them separately.
param([string]$Out, [switch]$Test, [switch]$Small)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
if ($Small -and !$Out) { throw 'Use -Out with -Small, so that the version with songs is kept.' }
$dist = if ($Out) { $Out } else { Join-Path $root 'dist' }
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
if (!$env:JAVA_HOME) { $env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr" }
$java = "$env:JAVA_HOME\bin"
if (!(Test-Path "$java\javac.exe") -or !(Test-Path "$sdk\build-tools") -or !(Test-Path "$sdk\platforms")) { throw 'Install Android Studio and open it once, so that it downloads the Android SDK.' }
function Get-Newest($folder) { Get-ChildItem $folder -Directory | Sort-Object { [version](($_.Name -replace '[^0-9.]', '') + '.0') } | Select-Object -Last 1 -ExpandProperty FullName }
$tools = Get-Newest "$sdk\build-tools"
$android = Join-Path (Get-Newest "$sdk\platforms") 'android.jar'
$book = Join-Path $root 'build\Kanta-Songbook.zip'
if (!$Small -and !(Test-Path $book)) { throw 'The songs are not packed yet. Run windows\build.ps1 first.' }
function Test-Step($name) { if ($LASTEXITCODE) { throw "$name failed." } }

$work = Join-Path ([IO.Path]::GetTempPath()) "kanta-android-$PID"
$null = New-Item -ItemType Directory -Force $dist, "$work\assets\sounds", "$work\assets\songs", "$work\classes", "$work\gen", "$work\res"
try {
    # The same app files as on Windows. The service worker is for hosted copies only.
    Copy-Item "$root\app\*" "$work\assets" -Exclude sw.js
    Copy-Item "$root\windows\remote.html" "$work\assets"
    Copy-Item "$root\sounds\*" "$work\assets\sounds"
    Copy-Item "$root\songs\languages.json" "$work\assets\songs"

    # Pictures: the icon, and the banner that Android TV shows on its home screen.
    Copy-Item "$PSScriptRoot\res\*" "$work\res" -Recurse
    $null = New-Item -ItemType Directory -Force "$work\res\mipmap-xxxhdpi", "$work\res\drawable-nodpi", "$work\res\drawable-xhdpi"
    Copy-Item "$root\app\192.png" "$work\res\mipmap-xxxhdpi\icon.png"
    Copy-Item "$PSScriptRoot\icon-front.png" "$work\res\drawable-nodpi\picture.png"
    Copy-Item "$PSScriptRoot\banner.png" "$work\res\drawable-xhdpi\banner.png"

    & "$tools\aapt2.exe" compile --dir "$work\res" -o "$work\res.zip"; Test-Step 'aapt2 compile'
    $debug = if ($Test) { '--debug-mode' } else { @() }
    & "$tools\aapt2.exe" link $debug -I $android --manifest "$PSScriptRoot\AndroidManifest.xml" --java "$work\gen" -o "$work\base.apk" "$work\res.zip"; Test-Step 'aapt2 link'
    # -0 "" stores files unpacked, so that the app can read them in place. The names need forward slashes, which aapt2 link gets wrong on Windows.
    Push-Location $work
    try { $null = & "$tools\aapt.exe" add -0 '""' base.apk @(Get-ChildItem assets -Recurse -File | ForEach-Object { $_.FullName.Substring($work.Length + 1).Replace('\', '/') }); Test-Step 'aapt' } finally { Pop-Location }
    $source = @(Get-ChildItem "$PSScriptRoot\src", "$work\gen" -Recurse -Filter *.java | ForEach-Object FullName)
    & "$java\javac.exe" -nowarn '-Xlint:-options' --release 8 -encoding UTF-8 -classpath $android -d "$work\classes" $source; Test-Step 'javac'
    $classes = @(Get-ChildItem "$work\classes" -Recurse -Filter *.class | ForEach-Object FullName)
    & "$tools\d8.bat" --release --min-api 24 --lib $android --output $work $classes; Test-Step 'd8'

    # Android only accepts an update signed with the same key as the installed app. The key is made once: back it up and keep it private.
    $sign = Join-Path $PSScriptRoot 'signing'
    if (!(Test-Path "$sign\kanta.jks")) {
        $null = New-Item -ItemType Directory -Force $sign
        $random = New-Object byte[] 24; ([Security.Cryptography.RandomNumberGenerator]::Create()).GetBytes($random)
        [IO.File]::WriteAllText("$sign\password.txt", [Convert]::ToBase64String($random))
        # keytool reports progress on the error stream, which Windows PowerShell would treat as a failure.
        cmd /c "`"$java\keytool.exe`" -genkeypair -keystore `"$sign\kanta.jks`" -alias kanta -keyalg RSA -keysize 3072 -validity 20000 -dname CN=Kanta -storepass:file `"$sign\password.txt`" 2>nul"; Test-Step 'keytool'
        "Made a new signing key in $sign. Back it up and keep it private."
    }
    # Add the program and the songbook, then line the files up and sign. The songbook is already packed, so it is stored as it is.
    $apk = "$work\base.apk"
    Push-Location $work
    try { $null = & "$tools\aapt.exe" add $apk classes.dex; Test-Step 'aapt' } finally { Pop-Location }
    if (!$Small) {
        $null = New-Item -ItemType Directory "$work\book\assets"
        try { $null = New-Item -ItemType HardLink -Path "$work\book\assets\Kanta-Songbook.zip" -Target $book } catch { Copy-Item $book "$work\book\assets" }
        Push-Location "$work\book"
        try { $null = & "$tools\aapt.exe" add -0 zip $apk assets/Kanta-Songbook.zip; Test-Step 'aapt' } finally { Pop-Location }
    }
    & "$tools\zipalign.exe" -f 4 $apk "$apk.aligned"; Test-Step 'zipalign'
    & "$java\java.exe" --enable-native-access=ALL-UNNAMED -jar "$tools\lib\apksigner.jar" sign --ks "$sign\kanta.jks" --ks-pass "file:$sign\password.txt" --v1-signing-enabled false --v4-signing-enabled false --out "$dist\Kantahanan-Android.apk" "$apk.aligned"; Test-Step 'apksigner'
} finally { Remove-Item $work -Recurse -Force }
Get-ChildItem $dist -Filter *.apk | Select-Object Name, Length
