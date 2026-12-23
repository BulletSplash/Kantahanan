# Kantahanan | Project documentation

Authors: Lawrence Blasco and Mesias Buenafe   Course / section: ___   Revision and date: ___

## Problem and objective
A singer with an instrumental recording needs to see the right line without scrolling while performing. Kantahanan uses the playback position to show the current and upcoming lines on a PC or phone. Success means that the displayed line follows playback even after pausing or seeking.

## Scope and design
Each device has its own library. The player supports a searchable song library, song numbers, favorites, playlists, a first-in, first-out queue, lyric delay, key and speed changes, microphone input and scoring. The Windows and Android apps can be controlled from a phone on the same Wi-Fi. YouTube karaoke videos can be added by link. There is no voice recording, account system, sync between devices or vocal removal.

The browser reads a chosen text file and creates a temporary URL for selected audio. Songs, audio files and playlists are saved in the browser database (IndexedDB). Each queue entry points to a library song. The audio element supplies the clock. The last timestamp at or before currentTime minus delay determines the active line. Ending the track advances the queue. Closing or refreshing clears the queue but keeps the library. On a hosted copy, the service worker caches the interface and demo.

Key changes use an audio worklet that re-reads recent sound faster or slower and joins the pieces where the waves match. Pitch detection uses the YIN method 20 times a second. With UltraStar files, the score is the share of melody notes sung correctly in any octave. With LRC files, which have no notes, a practice score combines timing, tuning and steadiness; it cannot tell whether the melody was right.

Kanta.exe serves the page at 127.0.0.1:47821, reachable only from the same PC. The phone remote is off by default, uses port 47822 and needs a new random 6-digit code each time. A QR code drawn by Kantahanan itself (qrCode in app/core.js) holds the address and the code. The code comes after # in the link, so opening the link does not send it over the network; the phone page then removes it from the address bar and sends it with each request, as if it had been typed. Ten wrong codes block a phone for up to five minutes. The remote uses plain HTTP, so use it only on a trusted home network.

YouTube videos play in YouTube's official embedded player. Kantahanan saves only the video id, title and artist, never the video. A small adapter gives that player the same controls as the audio element, so the queue, speed, position slider and remote work with both. Videos whose owners block playback on other sites can be added, but Kantahanan only links to them on YouTube.

MIDI files contain notes and timed lyrics but no sound. A background worker (midi-synth.js) plays the notes with the instruments that come with Windows (gm.dls, read from the PC and not copied into the app), or a free SoundFont file if they are missing. It shares the notes between helper workers, one for each spare processor core up to six (three on Android), adds their sound together and hands the player an ordinary WAV, so key, speed, seeking and scoring need no special handling. The guide melody is found by checking which channel's notes start together with the words. The songbook is one zip file; the installed app lists it and sends single songs from it. Only songs the user changes are saved in the browser database.

The Android app (android/) is a small Java program for phones and TVs. It shows the same page in Android's web view and answers the same requests as Kanta.exe, at the same address on the device itself. Because other Android apps can reach that address, the page gets a random secret at each start and requests without it are refused. The songbook is read in place inside the installed app. On a TV, tv.js moves the focus with the arrow keys and MIDI songs are prepared at half the detail without room echo, about three times faster.

## Design evidence
Insert your own PC and Android screenshots. Caption each with the action shown, expected result and version. Explain why the stage comes before the queue on small screens.

## Device test record
Duplicate these rows for each device. Record exact operating system and browser version, test date and build.

| ID | Action | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| T1 | Play demo, pause at 7 s | City lights line stays visible | | Pending | |
| T2 | Seek to 4 s | One, two line appears | | Pending | |
| T3 | Add demo.wav and sample.lrc to the library, queue the song twice, press Next and wait | Second copy starts at end | | Pending | |
| T4 | Import untimed text | Format hint, library unchanged | | Pending | |
| T5 | Reopen offline after online cache setup | Demo plays, queue empty, library kept | | Pending | |
| T6 | At 7 s press + 15 times | Previous line appears at +1500 ms | | Pending | |
| T7 | Tap Full screen, then the stage | Stage expands and returns where supported | | Pending | |
| T8 | Add three songs, close and reopen Kantahanan, search part of an artist name | Songs are still there and the right one is found | | Pending | |
| T9 | Type 1001 under Song queue and press Enter | That song joins the queue | | Pending | |
| T10 | Star a song, reopen, choose Favorites | Only starred songs appear | | Pending | |
| T11 | Create a playlist, add two songs, reorder, reopen | Playlist and order are kept | | Pending | |
| T12 | Raise the key by 3, then set speed to 80% | Higher sound, then slower at the same key; lyrics stay aligned | | Pending | |
| T13 | Turn on the microphone and speak | Level bar moves | | Pending | |
| T14 | Sing a whole song, then repeat it silently | Score appears each time; the silent one is about 0 | | Pending | |
| T15 | Windows app: connect an Android phone with the code; pause, queue a song and change volume | PC responds within about a second | | Pending | |
| T16 | Run Kantahanan-Setup.exe, open Kantahanan, then uninstall | Shortcuts work; uninstall offers to keep the library | | Pending | |
| T17 | Queue a song with timed lyrics and press Next | Countdown, then words fill in time with the singer | | Pending | |
| T18 | Delete songbook song 100007, close and reopen Kantahanan | Song 100007 stays deleted | | Pending | |
| T19 | Add a YouTube karaoke video, queue it and then song 100008, press Next | Video plays on the stage; song 100008 starts when it ends | | Pending | |
| T20 | Paste the link of a video blocked outside YouTube | Kantahanan explains and adds it; when it is its turn, a button opens it on YouTube | | Pending | |
| T21 | Turn off the internet and play a YouTube song | Message about the connection; it plays after reconnecting and pressing Play | | Pending | |
| T22 | Type 100007 under Song queue, press Enter, then Next | Blister in the Sun plays with instruments; words fill in time | | Pending | |
| T23 | Listen to five songbook songs you know | Right tune, instruments and lyrics; nothing harsh or too quiet | | Pending | |
| T24 | Star a songbook song, close and reopen Kantahanan | It is still a favorite | | Pending | |
| T25 | Choose Rock, then change one song's genre with Edit and reopen Kantahanan | Only rock songs appear; the changed song keeps its new genre | | Pending | |
| T26 | Windows app: turn on Phone remote and scan the QR code with an Android phone | The remote opens and connects without typing | | Pending | |
| T27 | Android phone: install the APK, play song 100007, press Home, reopen | Song plays with lyrics, pauses when leaving, library is kept | | Pending | |
| T28 | Android phone: add your own audio and lyrics with Choose Files | The song appears with its lyrics and is still there after reopening | | Pending | |
| T29 | Android TV: move through Kantahanan with the TV remote, type 100007, press OK, then Next | Focus is easy to see; the song joins the queue and fills the screen | | Pending | |
| T30 | Android TV: time how long the first songbook song takes to start | It starts within about 10 seconds; sound does not stutter | | Pending | |
| T31 | Android TV: scan its QR code with a phone and queue a song | The phone controls the TV | | Pending | |
| T32 | Turn on Random next with an empty queue, choose a genre, press Next, then let the song end | Songs of that genre play one after another | | Pending | |
| T33 | Turn on Repeat song, let the song end, then press Next | The song starts again; Next moves on | | Pending | |
| T34 | On a PC, press ? and try each shortcut, also in full screen | Each does what the list says; typing in Search is not disturbed | | Pending | |
| T35 | On a PC, add a song to the queue and press Play | The queued song starts; lyrics, queue and library are visible together | | Pending | |
| T36 | Drop an audio file on the Kantahanan window, then set the volume and reopen Kantahanan | The song is added; the volume is as before | | Pending | |
| T37 | Connect two phones, give each a name, queue a song from each, then change one name | The queue and lyrics screen show the right names; the changed name updates | | Pending | |
| T38 | Drag the corner of the lyrics box, change theme, lyric size and space, show the bars, then reopen Kantahanan | Lyrics always fit and stay at one height; the choices are kept; Reset everything undoes them | | Pending | |
| T39 | Play a song you know, also in full screen | The line to sing stays in the middle and fills in time; other lines are dim; clicking a line jumps there | | Pending | |
| T40 | Point at each icon, then switch icons and names off and on in Settings | The name appears near the button; both switches work and are remembered | | Pending | |
| T41 | While a song plays, tick Simple animation in Settings, then reopen Kantahanan | Two lines on a still background, whole words light up in time; the choice is remembered | | Pending | |
| T42 | Queue a song in Kantahanan and one from a phone, then change the theme in Kantahanan | A note names the song and its place on both screens; the song's button shows a tick; the phone takes the new colours | | Pending | |
| T43 | Type the first letters of an artist in Search, in Kantahanan and on a phone, and choose a suggestion | Artists and songs are suggested; the library shows the chosen ones | | Pending | |
| T44 | Move Music, Hear myself and the Volume slider on a phone | The percentage beside each slider follows; the phone and Kantahanan show the same volume | | Pending | |
| T45 | Play a YouTube video, pause it and move the position slider | Round corners, no YouTube control bar; Kantahanan's buttons control the video | | Pending | |
| T46 | While a YouTube video plays, click it, then drag the corner of the lyrics box and try full screen | The click does nothing; the video stays centered and changes size with the box | | Pending | |
| T47 | Queue four songs, drag one by its three lines, then press the up and down arrows; do the same on a phone | The songs change places on the PC and the phone; the queue on the phone has its own colour | | Pending | |
| T48 | Copy dist/Kantahanan-Portable to a USB drive, open Kantahanan.exe on two PCs and make a playlist on the first | Songs play without installing; the playlist is there on the second PC | | Pending | |
| T49 | With headphones, turn on the microphone, raise Hear myself and sing; then try each voice effect and noise reduction in Settings | Your voice comes back almost at once; the filters sound different; background noise gets quieter | | Pending | |
| T50 | Connect an Android phone and an iPhone, press Use this phone as a microphone, accept the warning and sing | The voice plays on the PC or TV; volume, Mute and Turn off work; the song gets a score | | Pending | |
| T51 | Hold a long note softly, then loudly, with the PC microphone and with a phone | The score counts the note until its end; Hear myself does not cut it | | Pending | |
| T52 | Turn on the PC microphone, then connect a phone as microphone and speak near the PC | The PC microphone is off and the list shows the phone; choosing a PC microphone turns that on too | | Pending | |
| T53 | Sing the same song with Scoring on Very forgiving and then on Strict | The forgiving score is higher; each level keeps its own best score | | Pending | |
| T54 | Choose a microphone and a speaker, set Hear myself, tick headphones, then close and reopen Kantahanan | All choices are kept; music and voices come from the chosen speaker | | Pending | |
| T55 | Sing a song with a melody and one without | Both show Timing, Tuning and Steadiness under the score | | Pending | |
| T56 | In Settings choose a picture as background, then a video; reopen Kantahanan; then remove it | It fills the lyrics box, the video repeats without sound, it is still there after reopening, and the colours return at the end | | Pending | |
| T57 | In Settings set Countdown before singing to a number and play a song with a long intro | The seconds count down to 1, then the first line starts | | Pending | |
| T58 | In Settings choose another Text colour, then My own colour; play a song and reopen Kantahanan | Words, dots and countdown have that colour; words fill from faint to full; the choice is remembered | | Pending | |
| T59 | In Settings raise Outline thickness and change its colour while a song plays | A line appears around every letter and grows; the words still fill with colour | | Pending | |
| T60 | Open Kantahanan Songbook from the Start menu, find a song and type its number in Kantahanan | The same song is queued | | Pending | |
| T61 | On the TV, move over Search and Song number with the arrows, then press OK on Search, type, and press Back | The box is only marked until OK; Back closes the keyboard; arrows always go the way they point | | Pending | |
| T62 | In Settings choose three pictures or videos as backgrounds, type 5 seconds, try both orders, drag the last to the top, remove one, reopen Kantahanan | They fade into each other every 5 seconds; Random shows all before one comes back; the order and the seconds are remembered | | Pending | |
| T63 | Open Settings and read it from top to bottom | Five parts with bold titles: Appearance, Lyrics, Background, Sound and microphone, Scoring; each setting is under the right one | | Pending | |
| T64 | Add a picture and a 10-second video as backgrounds with 3 seconds; press Choose Files again while large videos are being added | The picture stays 3 seconds, the video plays to its end; the file window opens each time | | Pending | |
| T65 | Slide the library sideways with the mouse, a finger and the bar; then drag in the colour window of Settings, Text colour, My own colour | Long titles, genre, type and score come into sight while number and buttons stay; the lyrics follow the colour without delay | | Pending | |
| T66 | Under Library press Next batch several times, then Previous, then search | 100 other songs each time, from the top; Previous goes back; a search starts at the first batch | | Pending | |

## Development and AI log
| Date | Tool and prompt | Suggested change | My decision and reason | Verification |
|---|---|---|---|---|
| 2026-12-22 | Claude Code: add all eight features and an installable PC build | Library, numbers, favorites, playlists, key/speed, microphone, scoring, phone remote, Windows installer | | Logic tests and automated Chrome tests with a simulated microphone; device tests T1-T16 pending |
| 2026-12-22 | Claude Code: include a repository of karaoke songs and show lyric progress | 39 Creative Commons songs from UltraStar-Deluxe/songs instead of copyrighted chart songs; word fill, countdown and progress bar | | Logic tests; all 39 songs opened in Chrome; device tests T17-T18 pending |
| 2026-12-22 | Claude Code: add YouTube karaoke | Add videos by link using YouTube's official player; refuse videos blocked by their owners instead of working around the block | | Logic tests; automated Edge and Chrome tests with real videos; device tests T19-T21 pending |
| 2026-12-22 | Claude Code: integrate the new MIDI files in the songs folder | 47,997-song songbook, built-in instrument player, lyrics and melody read from the files | | Logic tests including pitch of six instruments; about 21,600 files read without errors; sample songs prepared in Chrome; listening tests T22-T24 pending |
| 2026-12-22 | Claude Code: MIDI songs sound fast and off-key; make them like Windows Media Player | Bug: a system message was skipped one byte short, so the tempo after it was lost. Bug: the second drum kit on channel 11 was played as notes. Both fixed; Windows instruments used | | 30,047 files compared with a second reader: same notes and length. 44 of 50 lengths match Windows; of the 6 others, one was confirmed by hand calculation. Listening test T23 pending |
| 2026-12-22 | Claude Code: filter by genre | 19 genres from a hand-written artist list, title words and lyric language; own choice in Edit | | Logic tests; 84% of songbook songs sorted; samples of each genre read by eye |
| 2026-12-22 | Claude Code: make the code a QR scannable pairing | QR code with address and code; typing still works; no added packages | | Logic tests; 500 codes read by a separate QR reader; pairing tested between two Chrome windows on one PC; phone camera test T26 pending |
| 2026-12-22 | Claude Code: clean up the 39 songs and make a port to Android and Android TV | Removed the free songs' list, credits and code. One Android app for phone and TV, built with Android Studio's own tools and no packages | | Logic tests; automated tests on a virtual phone and a virtual TV-sized device (Android 17); no real phone or TV yet, T27-T31 pending |
| 2026-12-22 | Claude Code: put the music and the exe in the same setup exe | The songbook is added to the end of Kantahanan-Setup.exe and unpacked from there | | Logic tests; install, song list and uninstall checked on this PC |
| 2026-12-22 | Claude Code: include the songs in the Android build as one package | One Kantahanan-Android.apk with the songbook inside; the version without songs is no longer built | | Contents compared with the APK tested earlier; signature checked |
| 2026-12-22 | Claude Code: faster song loading, keyboard shortcuts, random next, repeat | MIDI notes are shared between up to six workers; shortcuts, Random next and Repeat song added | | Logic tests; sound compared with the old method on eight songs; timed and tried in Chrome and on a virtual TV; T32-T34 pending |
| 2026-12-22 | Claude Code: install it on the Pensonic TV and measure it | Songs took 14 to 21 seconds to start on the real TV. On Android a song now starts while the rest is still being made; work on skipped songs stops; the TV redraws less often | | Logic tests; timed on the Pensonic R4: songs start in 3 to 6 seconds, the heaviest one in 3.1, and are made about ten times faster than they play. Measured with a 7-song test copy: the full app needs 600 MB and did not fit on the TV. Full app tried on a virtual phone and TV; T29-T31 still pending |
| 2026-12-22 | Claude Code: polish the PC version | Lyrics, queue and library fit in one window; Play starts the queue; volume remembered; files can be dropped on the window; search ignores "the"; long lists can show more | | Logic tests; tried in Chrome at five window sizes; T35-T36 pending |
| 2026-12-22 | Claude Code: show who queued a song from the phone remote | Each phone has a changeable name, shown in the queue and on the lyrics screen | | Logic tests; tried with two phone-sized Chrome windows; T37 pending |
| 2026-12-22 | Claude Code: resizable lyrics box, steady lyric margins, settings and themes | Corner handle; lyrics scale to the box; seven themes; bars and progress line can be hidden | | Logic tests; tried in Chrome at PC, TV and phone sizes; T38 pending |
| 2026-12-22 | Claude Code: center the lyrics, remove the progress bar, style like Beautiful Lyrics | Scrolling lyrics with the active line in the middle, words filling with light, dots in breaks, drifting colours, Song colours theme; own code | | Logic tests; position measured in Chrome at PC, TV and phone sizes; T39 pending |
| 2026-12-22 | Claude Code: move Random next and Repeat song outside | Both buttons now sit beside Restart, Play and Next, not on the lyrics | | Logic tests; tried in Chrome at PC, TV and phone sizes |
| 2026-12-22 | Claude Code: icons on buttons with names on hover, switchable in Settings | Own simple icons; names also show for keyboard and TV remote focus and after a tap | | Logic tests; tried in Chrome at PC, TV and phone sizes; T40 pending |
| 2026-12-22 | Claude Code: option for simpler lyrics on slow devices | Simple lyrics switch in Settings, off at first; two lines, still background, no effects, 15 drawings a second | | Logic tests; tried in Chrome at PC, TV and phone sizes; T41 pending |
| 2026-12-22 | Claude Code: show that a song was queued, and give the phone remote the app's theme | Note on top of any screen, tick on queued songs, phone waits for Kanta's queue before confirming; colours are sent with the player state; names of buttons stay visible when a TV remote scrolls the page | | Logic tests; tried in Chrome at PC, TV and phone sizes; T42 pending |
| 2026-12-22 | Claude Code: remove the Load demo button | Not useful with a full songbook; the sample song still opens at the start | | Logic tests; tried in Chrome |
| 2026-12-22 | Claude Code: autocomplete in the search box | Own suggestions of artists and titles from the matching songs, for mouse, keyboard, touch and TV remote; same code on the phone page | | Logic tests; tried in Chrome at PC, TV and phone sizes; T43 pending |
| 2026-12-22 | Claude Code: show the value of every slider | Percentage beside Music, Hear myself and the phone's Volume; the others had one | | Logic tests; tried in Chrome at PC, TV and phone sizes; T44 pending |
| 2026-12-22 | Claude Code: credit the authors | Lawrence Blasco and Mesias Buenafe named at the bottom of Kanta, in Settings, on the phone page, in the Windows app details and in the documents | | Logic tests; tried in Chrome |
| 2026-12-22 | Claude Code: round corners and no control bar on YouTube videos | Official player settings only; the title and logo that YouTube shows itself are not covered | | Logic tests; tried in Chrome with a real video; T45 pending |
| 2026-12-22 | Claude Code: shorten the wait after wrong phone codes from 5 minutes to 10 seconds | After 10 wrong codes every new try costs 10 seconds, so that guessing the 6-digit code stays slow; countdown on the phone | | Logic tests; tried against the Windows server; the Android server has the same rule |
| 2026-12-22 | Claude Code: YouTube video centered, resizable and not clickable; any YouTube link can be added | Owners' blocks are respected: such a video opens on YouTube itself | | Logic tests; tried in Chrome with real videos; T46 pending |
| 2026-12-22 | Claude Code: new name KANTAHANAN and logo | From kanta (song) and tahanan (home): two joined music notes form a house, with sound bars inside. Drawn for this project; originals in logo/ | | Logic tests; tried in Chrome; installing over the old version pending |
| 2026-12-22 | Claude Code: old icon stayed in the Windows taskbar (3.0.1) | Edge kept the old picture because its address had not changed; the icon now has a new address and the installer asks Windows to refresh icons | | Logic tests; tried in Edge with a test profile that knew the old icon; installing pending |
| 2026-12-22 | Claude Code: change the order of the queue, and give the phone's queue its own coloured panel (3.1.0) | Drag or arrows; moves use ticket numbers, so a song that starts meanwhile does not mix them up; larger queue on a PC | | Logic tests; tried in Chrome with mouse, touch and TV keys; T47 pending |
| 2026-12-22 | Claude Code: a version that needs no installing | Same program, but its library is in a folder beside it; a folder and not one file, so that it opens quickly | | Logic tests; opened from a folder on this PC and again after moving it; T48 pending |
| 2026-12-22 | Claude Code: less delay in Hear myself, voice filters and noise reduction (3.2.0) | On a PC the voice goes straight through Windows and not through the browser: 20 ms measured on a virtual speaker, against about 60 to 70 ms by the browser's own figures. The browser takes over if that fails, and on Android | | Logic tests; tried in Chrome with a simulated microphone; not with a real one, T49 pending |
| 2026-12-22 | Claude Code: phones as microphones (3.3.0) | The phone page is also served encrypted, with a certificate that the PC or TV makes itself, because phone browsers require that. The voice goes straight to the app by WebRTC inside the home network; no outside server is used | | Logic tests; tried with a second Chrome as the phone, on Windows and on an Android emulator; not with a real phone, T50 pending |
| 2026-12-22 | Claude Code: long notes were not picked up all the time (3.3.1) | Cause: the note detector ignored quiet voices and lost breathy ones. It now hears softer voices, filters breath out first and bridges gaps of up to 0.3 seconds. Noise reduction also adapts more slowly, so that it does not swallow very long quiet notes | | Logic tests; tried with computer-made held notes, not with a real voice, T51 pending |
| 2026-12-22 | Claude Code: the PC microphone stayed on beside a phone microphone (3.3.2) | The first phone now takes over, and the list beside the microphone button shows what is in use | | Logic tests; tried in Chrome with simulated microphones; T52 pending |
| 2026-12-22 | Claude Code: four scoring levels (3.4.0) | They differ in how far off a note may be, how much of it must be right and how late it may start; Normal scores as before. Silence always earns nothing | | Logic tests with computer-made singers; settings tried in Chrome; T53 pending |
| 2026-12-22 | Claude Code: remembered sound choices, a choice of speaker, and the same three criteria for every score (3.5.0) | Songs with a melody used to show only the notes hit. A device that is unplugged is replaced by the one Windows uses until it is back. YouTube's player cannot be sent to another speaker | | Logic tests; tried in Chrome with simulated devices; T54 and T55 pending |
| 2026-12-22 | Claude Code: faster, and repeated code removed (3.5.1) | No new features. The page now changes only what is new while a song plays, note detection stops at the first clear answer, and search, playlists and sorting reuse earlier work. A hidden copy of the lyric line, left from the old design, was removed. Helpers that were in both pages are now once in core.js | | Logic tests; old and new code gave the same notes for 2,500 made-up voices and the same genres for all 47,997 songs; tried in Chrome with simulated devices |
| 2026-12-22 | Claude Code: own picture or looping video as background, and a number in place of the dots (3.6.0) | The file is kept in the library on the device. A slider darkens it, because the lyrics are white. Files the browser cannot show are refused and the old background stays | | Logic tests; tried in Chrome with a made-up picture and video; T56 and T57 pending |
| 2026-12-22 | Claude Code: a choice of lyric colour (3.7.0) | Eight ready-made colours that are easy to read on the dark stage, and any colour of your own | | Logic tests; tried in Chrome; T58 pending |
| 2026-12-22 | Claude Code: songbook as a PDF, and an outline for the lyrics (3.8.0) | make-songbook.cjs writes the PDF itself, without packages: 47,997 songs by title and by artist, with bookmarks. Off at first: the outline draws every word twice | | Logic tests; all numbers found in both parts of the PDF; outline tried in Chrome; T59 and T60 pending |
| 2026-12-22 | Claude Code: the tails of g, j, p, q and y were cut off in the line being sung (3.8.1) | Reported by the user. The colour is a background and stopped at the edge of the word's box; the box now has room for the tails, and the words stay in the same place | | Tried in Chrome with and without an outline |
| 2026-12-22 | Claude Code: text boxes on the TV wait for OK, and arrows go the way they point (3.8.2) | Asked by the user. Moving now goes row by row inside one part of the page and remembers the column. Also fixed: Down got stuck on the closed Add songs menu | | Every control and arrow checked by a script in Chrome at 960x540 and 1920x1080; T61 pending on a real TV |
| 2026-12-22 | Claude Code: several backgrounds that take turns (3.9.0) | Asked by the user. Seconds in a text box, in line or random, and a list that can be reordered like the queue. The one background of older versions is taken over | | Logic tests; tried in Chrome with pictures and videos; T62 pending |
| 2026-12-22 | Claude Code: Settings sorted into five parts with clearer names, bolder titles (3.10.0) | Asked by the user. Only names and places changed; saved choices stay | | Logic tests; tried in Chrome; T63 pending |
| 2026-12-22 | Claude Code: the lyrics box jumped when its corner was pressed (3.10.1) | Reported by the user. The width was worked out from the window, but the page is at most 2000 wide and centred; now it counts from the size at the start | | Logic tests; dragged by a script in Chrome in windows from 1000 to 3440 wide |
| 2026-12-22 | Claude Code: background videos play to their end, and Choose Files stays usable (3.11.0) | Asked by the user. The file button was switched off while files were being added, and it asked Windows for whole kinds of files | | Logic tests; tried in Chrome. The Windows file window itself could not be timed; T64 pending |
| 2026-12-23 | Claude Code: the library is a table that slides sideways; no more lag while choosing a colour (3.12.0) | Asked by the user. Every movement in the colour window did all settings again and saved them, about 19 ms each; now only the colours change, once per picture | | Logic tests; tried and measured in Chrome (109 to 10 ms per frame); T65 pending |
| 2026-12-23 | Claude Code: Next batch and Previous in place of Show more songs (3.12.1) | Asked by the user. Show more kept adding rows, which made the app slower each time; now there are never more than 100 | | Logic tests; tried in Chrome at PC, phone and TV sizes; T66 pending |

## Evaluation
Summarize actual passes, failures and untested cases. Explain one bug, its cause and retest. State whether the objective was met. Identify what you built or modified and credit the starter and any AI assistance actually used.

## References and media credits
Record source, URL, access date and permitted use for each external item. The demo backing track and words were generated for this project. The MIDI instruments used on Android are GeneralUser GS; see sounds/LICENSE.txt.
