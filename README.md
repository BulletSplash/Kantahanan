<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/kantahanan-logo-for-dark.png">
    <img src="logo/kantahanan-logo-for-light.png" alt="Kantahanan" width="420">
  </picture>
</p>

<p align="center"><b>Turn your Windows PC, Android phone or Android TV into a karaoke machine.</b><br>
Kantahanan joins two Filipino words: <i>kanta</i> (song) and <i>tahanan</i> (home).</p>

<p align="center"><a href="https://ko-fi.com/lawrenceblasco"><img src="logo/ko-fi-button.png" alt="Support me on Ko-fi" height="40"></a></p>

![Kantahanan on a PC: lyrics that fill word by word, the song queue and the library](docs/screenshots/main.png)

- **Your own songs:** play MIDI karaoke files, audio with timed lyrics, and YouTube karaoke videos.
- **Everyone joins in:** guests scan a QR code to choose songs, and can sing into their phones.
- **Works offline:** no account needed. Only YouTube videos need the internet.
- **Private:** your voice is never recorded, and your files stay on your device.

## Screenshots

**Full screen lyrics.** The line to sing stays in the middle and fills with light word by word.

![Full screen lyrics](docs/screenshots/full-screen.png)

| A score after each song | Your own look |
|---|---|
| ![The score screen with timing, tuning and steadiness](docs/screenshots/score.png) | ![The Settings panel](docs/screenshots/settings.png) |

| Phone remote | Queue on the phone | Android TV |
|---|---|---|
| <img src="docs/screenshots/phone-remote.png" alt="The phone remote with playback buttons and microphone" width="230"> | <img src="docs/screenshots/phone-queue.png" alt="The song queue and song list on the phone" width="230"> | <img src="docs/screenshots/tv.png" alt="Kantahanan with the larger layout for a TV" width="420"> |

<sub>The pictures come from the app with a small library of traditional songs. The singers and the score are examples.</sub>

## Features

### Songs
- Plays MIDI and KAR files, audio files (MP3, WAV, M4A, OGG, FLAC and others) with LRC or UltraStar lyrics, and YouTube links.
- Scans a whole folder of songs on a PC and finds duplicates before adding them.
- Finds songs by title, artist or number, and suggests them while you type.
- Keeps favorites and playlists, and sorts songs by genre.
- Has a queue that you can rearrange, with the name of the person who chose each song.
- Can pick a random next song or repeat the current one.

### Singing
- Lyrics fill as you sing, with a countdown of dots or numbers before each part.
- Change the key by up to 6 steps, the speed from 50% to 150%, and the timing of the lyrics. Kantahanan remembers them for each song.
- Scores your timing, tuning and steadiness, with four levels from Very forgiving to Strict.
- Lets you hear yourself with voice effects such as Studio, Karaoke echo and Concert hall, and with noise reduction.

### Phones
- Scan a QR code to use a phone on the same Wi-Fi as a remote. There is nothing to install on the phone.
- Search, queue songs, change their order, and control the key, speed and volume.
- Use up to four phones as microphones.

### Your own look
- Eight colour themes, with a choice of size, colour and outline for the lyrics.
- Your own pictures and videos as backgrounds, in order or at random.
- A lyrics box that you can resize, and a simple animation for slow devices.
- Keyboard shortcuts on a PC, and full control with a TV remote.

The [guide](docs/GUIDE.md) explains every feature in detail.

## What works where

| | Windows 10 and 11 | Android phone and tablet | Android TV |
|---|:---:|:---:|:---:|
| MIDI, audio and YouTube | Yes | Yes | Yes |
| Phone remote | Yes | Yes | Yes |
| Phones as microphones | Yes | Yes | Yes |
| Adding your own files | Yes | Yes | Depends on the TV |
| Own microphone and score | Yes | Yes | Depends on the TV |

Android 7 or newer is needed. On Windows, Kantahanan opens in its own window with Edge, Chrome, Brave or Vivaldi.

## Get started

This repository holds the source code. **No karaoke songs are included**, so add your own.

1. Download the code: press **Code**, then **Download ZIP**, and extract it.
2. Put your MIDI karaoke files in the `songs` folder, named like `000001 - Title - Artist.mid`. The portable version needs at least one. To build without songs, see step 6.
3. Open PowerShell in the extracted folder. Make the printable song list ([Node.js](https://nodejs.org) is needed for this), then build the Windows app:
   ```powershell
   node make-songbook.cjs
   powershell -ExecutionPolicy Bypass -File windows\build.ps1
   ```
4. Run `dist\Kantahanan-Setup.exe`. To use it without installing, open `dist\Kantahanan-Portable\Kantahanan.exe` instead.
5. For Android, install Android Studio and open it once, then run this after step 3:
   ```powershell
   powershell -ExecutionPolicy Bypass -File android\build.ps1
   ```

6. To build without songs, use these instead of steps 3 and 5:
   ```powershell
   powershell -ExecutionPolicy Bypass -File windows\build.ps1 -Small -Out "$pwd\dist\Without-songs"
   powershell -ExecutionPolicy Bypass -File android\build.ps1 -Small -Out "$pwd\dist\Without-songs"
   ```

You can also add songs in the app at any time: under **Library**, open **Add songs, videos and playlists**.

To install on a TV, make timed lyrics or change the code, see the [guide](docs/GUIDE.md).

## Made by
Lawrence Blasco and Mesias Buenafe. If you enjoy Kantahanan, you can [support it on Ko-fi](https://ko-fi.com/lawrenceblasco).

## Licence
Kantahanan is free to use, change and share under the [MIT License](LICENSE). Copyright (c) 2026 Lawrence Blasco and Mesias Buenafe.
The MIT License does not cover:
- Songs. MIDI files, recordings, lyrics and videos belong to their own owners. No MIDI songs are included in this repository: put your own files in the songs folder, and share only those you have the right to share.
- Instrument sounds. sounds/GeneralUser-GS.sf2 is GeneralUser GS by S. Christian Collins and keeps its own licence, see [sounds/LICENSE.txt](sounds/LICENSE.txt).
- The Ko-fi name and logo (app/kofi.png and logo/ko-fi-button.png). They belong to Ko-fi and are used only to link to a Ko-fi page.
