# Builds dist\Kantahanan-Setup.exe, one file with the app and all MIDI songs, using only tools included in Windows.
# The build folder keeps the parts: Kantahanan.exe and the packed songbook, which the Android build uses too.
# Run from the Kanta folder:  powershell -ExecutionPolicy Bypass -File windows\build.ps1
# It also makes dist\Kantahanan-Portable, a folder that works without installing, for example on a USB drive.
# Add -Out to put everything in another folder.
# Add -Small to leave the songs out, for example for a release that everyone may download.
param([string]$Out, [switch]$Small)
$ErrorActionPreference = 'Stop'
if ($Small -and !$Out) { throw 'Use -Out with -Small, so that the version with songs is kept.' }
$root = Split-Path $PSScriptRoot
$final = if ($Out) { $Out } else { Join-Path $root 'dist' }
$parts = if ($Out) { $Out } else { Join-Path $root 'build' }
$app = Join-Path $root 'app'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
New-Item -ItemType Directory -Force $parts, $final | Out-Null

# Make a Windows icon (.ico) in several sizes from the app's picture.
Add-Type -AssemblyName System.Drawing
$picture = [Drawing.Image]::FromFile((Join-Path $app '512.png'))
$images = foreach ($size in 16, 32, 48, 256) {
    $bitmap = New-Object Drawing.Bitmap $size, $size
    $g = [Drawing.Graphics]::FromImage($bitmap)
    $g.InterpolationMode = 'HighQualityBicubic'
    $g.DrawImage($picture, 0, 0, $size, $size)
    $g.Dispose()
    $memory = New-Object IO.MemoryStream
    $bitmap.Save($memory, [Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
    @{ Size = $size; Bytes = $memory.ToArray() }
}
$picture.Dispose()
$icon = Join-Path $parts 'kanta.ico'
$w = New-Object IO.BinaryWriter ([IO.File]::Create($icon))
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$images.Count)
$offset = 6 + 16 * $images.Count
foreach ($i in $images) {
    $w.Write([byte]($i.Size % 256)); $w.Write([byte]($i.Size % 256)); $w.Write([uint16]0)
    $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$i.Bytes.Length); $w.Write([uint32]$offset)
    $offset += $i.Bytes.Length
}
foreach ($i in $images) { $w.Write([byte[]]$i.Bytes) }
$w.Close()

# Every file in app\ is stored inside Kantahanan.exe, along with the phone remote page.
$files = Get-ChildItem $app -File | ForEach-Object { "/resource:$($_.FullName),$($_.Name)" }
$files += "/resource:$PSScriptRoot\remote.html,remote.html"
$common = '/nologo', '/codepage:65001', '/target:winexe', '/optimize+', "/win32icon:$icon", '/r:System.Windows.Forms.dll', '/r:System.IO.Compression.dll', '/r:System.Security.dll'

& $csc $common "/out:$parts\Kantahanan.exe" $files "$PSScriptRoot\Kanta.cs" "$PSScriptRoot\Voice.cs"
if ($LASTEXITCODE) { throw 'Kantahanan.exe did not build.' }
& $csc $common '/define:PORTABLE' "/out:$parts\Portable.exe" $files "$PSScriptRoot\Kanta.cs" "$PSScriptRoot\Voice.cs"
if ($LASTEXITCODE) { throw 'The portable Kantahanan.exe did not build.' }
$common += '/r:Microsoft.CSharp.dll', '/r:System.IO.Compression.FileSystem.dll'
& $csc $common "/out:$parts\Uninstall.exe" "$PSScriptRoot\Setup.cs"
if ($LASTEXITCODE) { throw 'Uninstall.exe did not build.' }
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
# Puts files into a zip. Each item has a Path on disk and a Name inside the zip.
function New-Pack($zipPath, $items, $level) {
    if (Test-Path $zipPath) { Remove-Item $zipPath }
    $pack = [IO.Compression.ZipFile]::Open($zipPath, 'Create')
    try { foreach ($i in $items) { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($pack, $i.Path, $i.Name, $level) } }
    finally { $pack.Dispose() }
}
# The instrument sounds and the language list go inside the installer.
$zip = Join-Path $parts 'songs.zip'
$songs = Join-Path $root 'songs'
$list = Join-Path $root 'songbook\Kantahanan-Songbook.pdf'
$inside = @(Get-Item (Join-Path $songs 'languages.json')) + @(Get-ChildItem (Join-Path $root 'sounds') -File)
New-Pack $zip @($inside | ForEach-Object { @{ Path = $_.FullName; Name = $_.FullName.Substring($root.Length + 1).Replace('\', '/') } }) 'NoCompression'
$midi = @([IO.DirectoryInfo]::new($songs).EnumerateFiles('*.mid')) + @([IO.DirectoryInfo]::new($songs).EnumerateFiles('*.kar'))
if ($Small) { $midi = @() }
$pdf = @()
if ($midi.Count) {
    if (!(Test-Path $list)) { throw 'The songbook PDF is missing. Run: node make-songbook.cjs' }
    $common += '/define:SONGBOOK'
    $pdf = "/resource:$list,songbook.pdf"
}
if ($midi | Where-Object { $_.CreationTimeUtc -gt (Get-Item $list).LastWriteTimeUtc } | Select-Object -First 1) { Write-Warning 'Songs were added after the songbook PDF was made. Run: node make-songbook.cjs' }
& $csc $common "/out:$parts\Setup.exe" "/resource:$parts\Kantahanan.exe,Kantahanan.exe" "/resource:$parts\Uninstall.exe,Uninstall.exe" "/resource:$zip,songs.zip" $pdf "$PSScriptRoot\Setup.cs"
if ($LASTEXITCODE) { throw 'Kantahanan-Setup.exe did not build.' }
# MIDI songs in the songs folder become the songbook. Packing takes a few minutes, so skip it when nothing changed.
$book = Join-Path $parts 'Kanta-Songbook.zip'
if ($midi.Count) {
    $same = $false
    if (Test-Path $book) {
        $sizes = @{}
        $old = [IO.Compression.ZipFile]::OpenRead($book); foreach ($e in $old.Entries) { $sizes[$e.Name] = $e.Length }; $old.Dispose()
        $made = (Get-Item $book).LastWriteTimeUtc
        $same = $sizes.Count -eq $midi.Count -and !($midi | Where-Object { $sizes[$_.Name] -ne $_.Length -or $_.LastWriteTimeUtc -gt $made } | Select-Object -First 1)
    }
    if (!$same) {
        "Packing $($midi.Count) MIDI songs..."
        New-Pack "$book.new" ($midi | ForEach-Object { @{ Path = $_.FullName; Name = $_.Name } }) 'Fastest'
        Move-Item "$book.new" $book -Force
    }
}
# Add the songbook to the end of the installer. Setup.cs explains the format.
$setup = Join-Path $final 'Kantahanan-Setup.exe'
$to = [IO.File]::Create("$setup.new")
try {
    foreach ($part in "$parts\Setup.exe", $book) { if ($midi.Count -or $part -ne $book) { $from = [IO.File]::OpenRead($part); try { $from.CopyTo($to, 1MB) } finally { $from.Dispose() } } }
    if ($midi.Count) { $to.Write([BitConverter]::GetBytes([long](Get-Item $book).Length), 0, 8); $to.Write([Text.Encoding]::ASCII.GetBytes('KANTABK1'), 0, 8) }
} finally { $to.Dispose() }
Move-Item "$setup.new" $setup -Force
# The portable folder. Someone may have used it here, so replace only the program's own files and never Kantahanan-Data.
$portable = Join-Path $final 'Kantahanan-Portable'
New-Item -ItemType Directory -Force "$portable\songs", "$portable\sounds" | Out-Null
Copy-Item "$parts\Portable.exe" "$portable\Kantahanan.exe" -Force
Copy-Item (Join-Path $songs 'languages.json') "$portable\songs" -Force
Copy-Item (Join-Path $root 'sounds\*') "$portable\sounds" -Force
$about = [IO.File]::ReadAllText("$PSScriptRoot\portable.txt")
if (!$midi.Count) { $about = $about -replace '- Kantahanan-Songbook\.pdf lists[^\r\n]*', "- No songs are included. Add your own under Library, Add songs, videos and`r`n  playlists." }
[IO.File]::WriteAllText("$portable\READ ME.txt", ($about -replace '\r?\n', "`r`n"))
if ($midi.Count) {
    Copy-Item $list $portable -Force
    $new = Get-Item $book; $there = Get-Item "$portable\Kanta-Songbook.zip" -ErrorAction SilentlyContinue
    if (!$there -or $there.Length -ne $new.Length -or $there.LastWriteTimeUtc -ne $new.LastWriteTimeUtc) { Copy-Item $book $portable -Force }
}
# For a release: the same folder in one file. It names each file, so that a library made by trying the folder never gets in.
if ($Small) {
    $names = @('Kantahanan.exe', 'READ ME.txt', 'songs\languages.json') + @(Get-ChildItem (Join-Path $root 'sounds') -File | ForEach-Object { "sounds\$($_.Name)" })
    New-Pack (Join-Path $final 'Kantahanan-Portable.zip') @($names | ForEach-Object { @{ Path = "$portable\$_"; Name = "Kantahanan-Portable/$($_.Replace('\', '/'))" } }) 'Optimal'
}
Remove-Item "$parts\Portable.exe", $icon, $zip, "$parts\Uninstall.exe", "$parts\Setup.exe"
if ($Out) { Remove-Item "$parts\Kantahanan.exe" } # it is inside the installer
Get-Item $setup | Select-Object Name, Length
