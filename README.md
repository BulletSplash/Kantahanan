# Kantahanan | Build a karaoke player
A practical guide for Windows and Android
Made by Lawrence Blasco and Mesias Buenafe

[<img src="logo/ko-fi-button.png" alt="Support me on Ko-fi" height="40">](https://ko-fi.com/lawrenceblasco)

## 01   Try the working starter
Extract the ZIP on your PC. Open the Kanta folder, then app. Double-click index.html and choose Chrome. Press Play. The 24-second original instrumental begins with "Count me in". The first change should appear at three seconds. No package installation is needed for this preview.
## Install on Windows
Double-click dist/Kantahanan-Setup.exe and confirm. This one file (about 600 MB) contains the app and all MIDI songs, so it needs no other files. Installing takes about 700 MB. Kantahanan appears on the desktop and Start menu. No administrator password is needed. Kantahanan opens in its own window using your default browser if that is Microsoft Edge, Chrome, Brave or Vivaldi. With any other default, such as Firefox or Opera, it uses Edge, or else one of the others, because it needs a window without tabs. To change it, open Windows Settings > Apps > Default apps, then reopen Kantahanan: your library moves along, but the new browser may ask for the microphone again. To update, run a newer Kantahanan-Setup.exe; your songs stay. To remove it, use Windows Settings > Apps > Installed apps.

Without installing: copy the whole folder dist/Kantahanan-Portable to a USB drive or any other place and open Kantahanan.exe in it. Its library is kept in Kantahanan-Data in the same folder, apart from the library of the installed app.
The installed app has its own library, separate from index.html opened by double-click. Use the installed app for real use: key changes and the phone remote only work there or, for key changes, on a hosted copy.
## Install on Android and Android TV
dist/Kantahanan-Android.apk (about 600 MB) works on phones, tablets and TVs (Android 7 or newer). This one file contains the app and all MIDI songs. Installing a newer version over it keeps your library. Before sharing it, check that you have the right to share the songs.
- Phone: copy the file to the phone, tap it in the Files app and allow installing from this source. It needs about 1.3 GB free while installing.
- Android TV: in the TV settings, turn on Developer options and USB or network debugging. Then run this in PowerShell on the PC, with the address of your TV:
> & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" connect 192.168.1.50:5555
> & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" -s 192.168.1.50:5555 install -r dist\Kantahanan-Android.apk
On a TV, use the arrows, OK and Back. The arrows only mark a text box, such as Search; press OK to open the keyboard and type, and Back to close it. The number keys type a song number and OK adds it to the queue. While a song plays the words fill the screen: OK pauses, left and right jump 10 seconds, down or Back returns to the library. The easiest way to choose songs is Phone remote: scan the QR code on the TV with a phone.
Differences from Windows: songbook songs use the included GeneralUser GS instruments, because the Windows instruments may not be copied. On a TV the sound is simpler, because TV processors are slow, and the first song takes longer to prepare. Many TVs have no file picker or microphone, so adding your own files and scoring may not work there. Leaving Kantahanan pauses the song. Each device has its own library.
## 02   Add songs to the library
Under Library, open "Add songs, videos and playlists", press Choose Files and select audio and lyrics together. On a PC you can also drop the files on the Kantahanan window. Files with the same name are paired. Name them "Artist - Title.mp3" and "Artist - Title.lrc" to fill in the artist and title. To try it, choose app/demo.wav and sample.lrc together. Songs stay saved after you close Kantahanan. Keep your original files as a backup.
## Features
- Songbook: MIDI files in the songs folder, named "000007 - Title - Artist.mid", become a songbook. The song number is the file number with a leading 1, so file 000007 is song 100007. Kantahanan plays the notes with the instruments built into Windows, the same ones Windows Media Player uses, shows the lyrics stored in the file and, for most songs, scores you against the guide melody. A song takes about a second to prepare on a PC, because several processor cores share the work; the next one is prepared early. Choose Without songbook beside the search box to see only your other songs. To change the songbook, change the files, rebuild (see 08) and install again. You can also add single .mid or .kar files with Choose Files. The songbook is for your own use: check that you have the right to share the songs before giving it to anyone. Kantahanan-Setup.exe contains it too, so that check applies to the installer as well. If the Windows instruments are missing, Kantahanan uses GeneralUser GS by S. Christian Collins; see sounds/LICENSE.txt.
- Lyric progress: words fill with colour as they are sung, three dots fill before singing starts and in long breaks, and a bar under the lyrics shows progress through the song. UltraStar files, and LRC files with a time for each word such as <00:12.30>, are exact. Ordinary LRC files time only each line, so the fill is an estimate.
- YouTube karaoke: open "Add songs, videos and playlists", press Add YouTube video, paste a link and press Add to library. The video shows on the stage with round corners and without YouTube's control bar, so use Kantahanan's own buttons. YouTube may still show the title and its logo for a moment, mostly at the start and when paused. It works with the queue, song numbers, playlists, speed, volume and phone remote. It needs an internet connection and may show ads. Key, lyric delay and scoring do not work with it. You can add any link to a YouTube video. Some owners allow their videos only on YouTube, and no app may play those: Kantahanan adds them too, but shows an Open on YouTube button when it is their turn. Press Next in Kantahanan afterwards. The video stays in the middle of the lyrics box and grows with it. It does not react to clicks or touch, so use Kantahanan's buttons; a Skip button in an ad cannot be pressed either. YouTube receives the usual details of a video visit, such as your internet address. Nothing is sent to YouTube until you first use a YouTube video.
- Genres: choose a genre in the list beside the search box; it works together with search, favorites and playlists. MIDI files do not state a genre, so Kantahanan works it out from the artist, words in the title and the language of the lyrics. About 8 in 10 songbook songs are sorted; the rest are under Not sorted yet. A song can be in several genres. To correct one song, press Edit and choose its genre. To correct an artist everywhere, edit app/genres.js and rebuild. After changing the MIDI files, run node make-languages.cjs before rebuilding.
- Library: a table with number, title, artist, genre, type and best score. If a title is too long, slide the table sideways: drag it with the mouse, swipe with a finger or on a touchpad, or use the bar below it. The number and the buttons stay in sight. In a narrow library the artist stands under the title; make the lyrics box narrower to give the table more room. On a TV long names take more lines instead. The list shows 100 songs at a time: press Next batch or Previous for the others.
- Random next and Repeat song: two buttons beside Restart, Play and Next, also on the phone remote. With Random next on, Kantahanan picks a song whenever the queue is empty. It picks from the playlist and genre chosen under Library, so choose Filipino (OPM) to hear only those, and avoids recent songs and songs without words. Your queue always goes first. With Repeat song on, the same song starts again when it ends, until you turn Repeat off or press Next. Random next is remembered after closing Kantahanan; Repeat starts off.
- Keyboard shortcuts on a PC: Space play or pause, N next, R restart, left and right arrows jump 5 seconds, up and down arrows volume, + and - key, . and , speed, ] and [ lyric delay, X random, L repeat, S settings, M microphone, F full screen, / search, number keys for a song number, ? shows the list. They pause while you type in a box.
- Search: type any part of a title, artist or number. After two letters Kantahanan suggests artists and songs, also on the phone remote. Click one, or use the up and down arrows and Enter; Esc closes the list.
- Song numbers: each song gets a number starting at 1001. Type it under Song queue and press Enter. Change it with Edit.
- Favorites: press the star, then choose Favorites in the list beside the search box.
- Playlists: open "Add songs, videos and playlists", press New playlist, then Edit on a song to tick the playlist. Open the playlist to reorder it or queue it all.
- Key and Speed: key moves up to 6 steps either way; speed runs from 50% to 150%. Key, speed and lyric delay are remembered for each library song.
- Microphone + score: press the button and allow the microphone. Tick the headphones box if you wear them. Hear myself plays your voice through the speakers; raise it slowly to avoid howling. Every slider shows its value beside it. Your voice is never recorded. Hear myself, the headphones box and the chosen microphone are remembered; the microphone itself is always off at the start.
- Speaker: open Settings and choose where music and voices play. The first time, choose Show my speakers and allow the microphone, because browsers tell the names only then. YouTube videos always use the speaker chosen in Windows.
- Voice effect and Microphone noise reduction: open Settings, Sound and microphone, and choose Natural, Studio, Karaoke echo, Concert hall, Warm, Bright or Old radio, and Off, Low, Medium or High. They change what you hear with Hear myself, not the score. On a PC your voice goes straight through Windows to keep the delay short. Headphones with a cable have the least delay; Bluetooth, TVs and monitors add their own.
- Phone as microphone: connect a phone with Phone remote, then press Use this phone as a microphone. The phone warns that the connection is not private, because the certificate was made by your own PC and not by a known company. Check that the address is the one of your own Kantahanan, then continue. Up to four phones can sing. The voice stays inside your home network and is not recorded. The score listens to the phone of the person who queued the song. The first phone turns this device's own microphone off; to use both, choose it in the list beside the microphone button. Turn a phone off on the phone itself or under Phone remote. If your voice is soft, raise Voice volume on the phone; it goes up to 300%. If the bar on the phone stays still while you sing, close other apps that use the microphone. Wi-Fi adds some delay, so a microphone with a cable is quicker.
- Score: with ordinary LRC lyrics you get a practice score for timing, tuning and steadiness, because LRC files contain no notes. With an UltraStar .txt file, Kantahanan compares your notes with the melody. Under Settings, Scoring difficulty has four levels: Very forgiving, Forgiving, Normal and Strict. Each level keeps its own best scores.
- Settings: press Settings (or S on a PC). There are five parts: Appearance, Lyrics, Background, Sound and microphone, and Scoring. Choose a colour theme (Song colours gives every song its own), the text size and side margins of the lyrics, and whether to show moving bars. Buttons show icons; point at one to see its name. Settings can bring back words or turn the names off. Drag the corner of the lyrics box to resize it; double-click the corner for the normal size. Kantahanan remembers all of this on each device.
- Background: in Settings, choose one or more of your own pictures (JPG, PNG and others) or videos (MP4 or WebM). With two or more they take turns, each fading into the next. Under Play order choose In the order of the list or Random, and type how many seconds each picture stays (3 to 3600; 20 at first). Drag a background by the three lines, or use its arrows, to change the order; × removes one. A video has no sound and plays to its end before the next one appears; a single video repeats. Darkness makes the words easier to read, and Remove all backgrounds brings the colours back. Kantahanan keeps copies on that device only, so large videos take space. Videos stand still with Simple animation. During YouTube videos nothing changes.
- Text colour of the lyrics: in Settings, choose one of eight colours, or My own colour for any other. Words not sung yet have the same colour, but fainter.
- Outline of the lyrics: in Settings, move Outline thickness to make a line around the letters, from 1 (thin) to 10 (thick), and choose its colour. 0 is off. An outline helps on a bright background.
- Songbook PDF: Kantahanan-Songbook.pdf lists all MIDI songs with their numbers, by title and by artist. On a PC, open it from the Start menu (Kantahanan Songbook) or find it in the app folder. Send it to phones, so that guests can choose a song. Songs you add yourself are not in it.
- Countdown before singing: in Settings, choose three dots that fill or a number that counts down the seconds.
- Lyrics: the line to sing is always in the middle and fills with light word by word. Three dots fill during breaks. Click any line to jump to it. If the lyrics stutter on a slow device, tick Simple animation in Settings: Kantahanan then shows only the line to sing and the next one, lights up whole words, and leaves out the movement, blur and glow.
- Queued songs: a note appears on the screen, also in full screen, with the song, who queued it and its place in the queue. In the library the Queue button of that song turns into a tick. The phone shows its own note once Kantahanan has really received the song, or says that it was not queued.
- Order of the queue: drag a song by the three lines beside it, or press its up and down arrows. This works on the PC and on a connected phone; on a TV use the arrows. On the phone the queue has its own coloured panel, apart from the list of all songs.
- Names: each phone asks for a name before it queues its first song. The queue shows "Queued by" with the name, and the lyrics screen shows who is singing. Press Change name on the phone at any time; songs already queued get the new name too.
- Phone remote (Windows, Android and Android TV apps): press Phone remote, then Turn on. Point the camera of a phone on the same Wi-Fi at the QR code and open the link; it connects by itself. If the camera does not read it, open the address shown under the QR code and type the 6-digit code. After 10 wrong codes a phone must wait 10 seconds before each new try. Anyone who can see the QR code can connect until you turn the remote off. Each time you turn it on you get a new QR code, so scan again. On Windows, if the firewall asks, allow private networks. Your home connection must also be set to Private: Windows Settings > Network & internet > your connection > Private network. Turn it off when finished. The phone page uses the colours of the theme chosen in Kantahanan.
## 03   Make your own timed lyrics
Open Notepad. Play the recording and note when each line starts. Write one timestamp per line using minutes, seconds and optional fractions. Save as UTF-8 with the file type All files and a name such as practice.lrc. A .txt file with the same timestamps also works.
> [00:01.50]Here comes the morning
> [00:04.00]Open the window wide
If the words appear too early, press + to delay them by 100 ms per tap. Press - if they appear late. Delay is remembered for each library song. If timing drifts more and more, check that your backing track matches the lyric version.
## 04   Use the stage
Press Full screen to show the words alone. Tap the stage or press Esc to return. Use a separate microphone connected to a speaker if you want amplification. The app does not isolate vocals or record your voice.
---
# Build with Claude Code
Use Claude as a development assistant on your PC

## 05   Set up a working copy
Keep the original ZIP as a backup. Open the extracted Kanta folder in File Explorer. Click the address bar, type powershell and press Enter. If you have WinGet, run the first command below. Reopen PowerShell in the same folder after installation. Run the remaining commands one at a time.
> winget install Anthropic.ClaudeCode
> claude --version
> claude
Follow the sign-in prompts using an eligible Claude account. If setup fails, use the official quickstart on page 4. With browser chat instead, attach only the source files you want reviewed and paste the proposed changes into a working copy. Keep personal recordings and credentials out of prompts.
## 06   Understand the code before editing
Paste this into Claude. Check its explanation against the source in a text editor such as VS Code.
>> Read CLAUDE.md and app/index.html. Explain how a song moves from the file picker to the queue to playback. Trace the demo at 6.05 seconds with a 100 ms delay. Name the functions involved. Do not edit files yet.
## 07   Make your first feature
>> Add a button that clears the whole song queue. Disable it while the queue is empty, ask before clearing, and keep the current song playing. Make it work for keyboard and screen reader users. Update the cache version and logic tests. Show the changes and explain how to undo them.
Review proposed edits, then reopen index.html. Queue two songs and play one. Press the new button: Kantahanan should ask, empty the queue and keep playing. Save only changes you understand.
## 08   Check your changes
If Node.js is installed, run the command below in PowerShell in the Kanta folder, outside Claude. It tests logic with simulated playback. Use the device checklist as well.
> node check.cjs
To rebuild the Windows installer or the Android apps after a change, run these in the same folder. Build Windows first, because it packs the songs for both. The Android build needs Android Studio. The first one makes a signing key in android\signing: back up that folder and never share it, because Android only accepts updates signed with the same key.
> powershell -ExecutionPolicy Bypass -File windows\build.ps1
> powershell -ExecutionPolicy Bypass -File android\build.ps1
---
# Install on both devices
One hosted app with separate sessions on each device

## 09   Decide what to publish
The double-click preview is enough for local PC practice. The songbook and MIDI playback need the Windows or Android app. For Android, the APK described at the start is the better choice; a hosted copy over HTTPS is the alternative. The following GitHub Pages route makes the site public. Only proceed if you want to share the player source and bundled demo. Keep your own songs, notes and account details out of the upload.
## 10   Create the site
1. Sign in to GitHub and create a public repository named kanta. Initialize it with a README so the main branch exists.
2. Choose Add file, then Upload files. Drag in the eleven files inside app, keeping index.html at the repository root. Commit the upload to main.
> index.html    core.js   pitch-worklet.js  sw.js   midi-synth.js   genres.js   tv.js
> demo.wav      192.png   512.png           manifest.webmanifest
3. In Settings, open Pages. Under Build and deployment choose Deploy from a branch, select main and /(root), then Save. Wait for the deployment to succeed. Open the published address shown by Pages. It usually looks like this, with your username substituted.
> https://YOUR-USERNAME.github.io/kanta/
## 11   Install from Chrome
Windows: Open the published address. Use the install icon in the address bar or open the three-dot menu, choose Cast, save, and share, then Install page as app. Confirm and launch Kantahanan.
Android: Open the same address in Chrome on your phone. In the three-dot menu look for Install and create shortcut, then Install. Some versions show Add to Home screen. Confirm, launch Kantahanan and choose files stored on the phone.
## 12   Check offline use and updates
Play the demo online, reload once, then close the app. Turn off networking and reopen it. Try Play again. The cache holds the app and demo. Refreshing clears the song queue but keeps the library. Clearing browser storage removes the library and the cache.
For updates, change the version in sw.js (now v10) to the next unused version. Upload the changed files including sw.js. Reopen online, close all Kantahanan windows and launch again. If the site shows a 404, check the deployment status and index.html location.
---
# Document your project
Turn the starter into a report you can explain and demonstrate

## 13   Describe the system
Open PROJECT.md in a text editor or copy it into Word. Fill in your details. Describe who will use the app, what problem it solves and how you will know it works. Include an example of a singer correcting lyric timing during a performance.
## 14   Explain the design
On a wide screen the lyrics and playback controls sit beside the queue. On a narrow screen the queue moves below the stage. Capture both layouts on your devices. Label the active lyric, upcoming line and timing controls. Explain how using the audio clock keeps lyrics aligned after a seek.
The page contains HTML for structure, CSS for responsive layout and JavaScript for playback. The manifest supplies installation details. The service worker caches the app. Songs are kept in the browser database (IndexedDB). The Windows program and the Android app serve the page to their own device and, when the remote is on, relay commands from a phone.
## 15   Record evidence
Run T1 through T60 in PROJECT.md separately on Windows and Android. Save screenshots with names like Android-T2.png. Record the actual result and mark each row Pass, Fail or Pending. For a failure, include the steps, file format, expected behavior, observed behavior and retest result.
>> Review my completed PROJECT.md against the source. Identify missing evidence, unsupported claims and unclear steps. Keep untested cases pending. Suggest edits without inventing results.
## 16   Finish the report
Add your change log and AI prompts. Explain one suggestion you accepted or rejected and why. Summarize the results, limitations and next feature. Export a PDF and keep the editable document with your code. For a short demonstration, play the demo, seek to a line, change its delay and switch to a queued track.
## Official setup references
@ Claude Code quickstart | https://code.claude.com/docs/en/quickstart
@ GitHub Pages publishing settings | https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
@ Chrome installation on Android | https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DAndroid
@ Chrome installation on desktop | https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DDesktop
## Licence
Kantahanan is free to use, change and share under the [MIT License](LICENSE). Copyright (c) 2026 Lawrence Blasco and Mesias Buenafe.
The MIT License does not cover:
- Songs. MIDI files, recordings, lyrics and videos belong to their own owners. No MIDI songs are included in this repository: put your own files in the songs folder, and share only those you have the right to share.
- Instrument sounds. sounds/GeneralUser-GS.sf2 is GeneralUser GS by S. Christian Collins and keeps its own licence, see [sounds/LICENSE.txt](sounds/LICENSE.txt).
- The Ko-fi name and logo (app/kofi.png and logo/ko-fi-button.png). They belong to Ko-fi and are used only to link to a Ko-fi page.
