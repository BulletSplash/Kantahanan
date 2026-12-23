// Kanta for Windows. Three jobs:
//  1. Serve the app files (stored inside this .exe) to this PC only, on port 47821.
//  2. Open them in a window of the default browser that looks like a normal program (Edge or Chrome if that browser cannot do this).
//  3. When the user turns on "Phone remote", listen on port 47822 for phones that know the code,
//     and on port 47823 with encryption, which phones need to work as a microphone.
// Built with the C# compiler included in Windows (C# 5). No packages.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Security;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Kantahanan Karaoke")]
[assembly: AssemblyProduct("Kantahanan Karaoke")]
[assembly: AssemblyCompany("Lawrence Blasco and Mesias Buenafe")]
[assembly: AssemblyVersion("3.15.1.0")]

static class Program
{
    const int AppPort = 47821, PhonePort = 47822, MicPort = 47823; // Songs are saved per address, so AppPort must never change.
    // The library, playlists and scores. The version that needs no installing keeps them beside the program, so that both can move together.
#if PORTABLE
    static readonly string Data = Path.Combine(Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location), "Kantahanan-Data");
#else
    static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Kanta");
#endif
    const string Title = "KANTAHANAN • Karaoke"; // must equal the title of index.html

    static readonly object Gate = new object();
    static readonly Queue<string> Commands = new Queue<string>();
    // For each phone address: how many wrong codes in a row, and when the last one came.
    static readonly Dictionary<string, KeyValuePair<int, DateTime>> WrongCodes = new Dictionary<string, KeyValuePair<int, DateTime>>();
    static DateTime lastPoll = DateTime.UtcNow.AddSeconds(15);
    static int polls, libraryVersion;
    static string playerState = "null", library = "[]", code = "";
    static TcpListener phones, micPhones;
    // Phones as microphones. The voice goes straight from the phone to the page (WebRTC); only the introduction passes through here.
    static readonly Dictionary<string, string> MicOffers = new Dictionary<string, string>(), MicAnswers = new Dictionary<string, string>();
    static X509Certificate2 certificate;

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int AssocQueryString(int flags, int what, string about, string extra, StringBuilder answer, ref int length);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool CreateHardLink(string made, string existing, IntPtr nothing);
    [DllImport("kernel32.dll")] static extern bool SetHandleInformation(IntPtr handle, int mask, int flags);
    // Without this, the browser window would share the port and keep it busy if Kanta stopped before the window closed.
    static void KeepPrivate(TcpListener l) { SetHandleInformation(l.Server.Handle, 1, 0); }

    [STAThread]
    static int Main(string[] args)
    {
        bool serverOnly = args.Length > 0 && args[0] == "/server"; // for testing in any browser
        bool first;
        using (new Mutex(true, "Local\\KantaKaraoke", out first))
        {
            if (!first)
            {
                IntPtr window = FindWindow(null, Title);
                if (window == IntPtr.Zero) OpenWindow();
                else { if (IsIconic(window)) ShowWindow(window, 9); SetForegroundWindow(window); }
                return 0;
            }
#if PORTABLE
            if (!PortableReady()) return 1;
#endif
            TcpListener local = new TcpListener(IPAddress.Loopback, AppPort);
            local.ExclusiveAddressUse = true;
            try { local.Start(); KeepPrivate(local); }
            catch (SocketException)
            {
                MessageBox.Show("Another program is using port " + AppPort + ", which Kantahanan needs. Close it or restart Windows, then try again.", "Kantahanan");
                return 1;
            }
            Accept(local, false);
            if (serverOnly) Thread.Sleep(Timeout.Infinite);

            Process browser = OpenWindow();
            if (browser == null) return 1;
            // Stay open while the window is open. The page asks for commands constantly, so silence means it closed.
            while (true)
            {
                Thread.Sleep(500);
                lock (Gate)
                    if (browser.HasExited && polls == 0 && DateTime.UtcNow - lastPoll > TimeSpan.FromSeconds(5)) return 0;
            }
        }
    }

#if PORTABLE
    static bool PortableReady()
    {
        // The version without songs has no songbook, so look for the instruments, which every version has.
        using (Stream sounds = OpenBeside("sounds/GeneralUser-GS.sf2"))
            if (sounds == null)
            {
                MessageBox.Show("Some files are missing. Copy the whole Kantahanan-Portable folder, not only this program. If it is inside a zip file, extract everything first.", "Kantahanan");
                return false;
            }
        try
        {
            Directory.CreateDirectory(Data);
            string test = Path.Combine(Data, "test.tmp");
            File.WriteAllText(test, "");
            File.Delete(test);
            return true;
        }
        catch (Exception e)
        {
            if (!(e is IOException || e is UnauthorizedAccessException)) throw;
            MessageBox.Show("Kantahanan cannot save anything in this folder. The drive may be full or locked. Copy the Kantahanan-Portable folder to another place, such as the desktop, then open it there.", "Kantahanan");
            return false;
        }
    }
#endif

    // ---------- The browser window ----------
    // Browsers that can open a page as a program window, and the folder in Data where each keeps the library.
    static readonly Dictionary<string, string> Browsers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { "msedge.exe", "Edge" }, { "chrome.exe", "Chrome" }, { "brave.exe", "Brave" }, { "vivaldi.exe", "Vivaldi" } };

    // The program that Windows opens web links with.
    static string DefaultBrowser()
    {
        StringBuilder answer = new StringBuilder(1024);
        int length = answer.Capacity;
        return AssocQueryString(0x1000, 2, "https", "open", answer, ref length) == 0 ? answer.ToString() : ""; // 0x1000: a kind of link, 2: its program
    }
    static string FindBrowser(string folder)
    {
        string own = DefaultBrowser(), name = "";
        try { name = Path.GetFileName(own); } catch (ArgumentException) { }
        string found;
        if (Browsers.TryGetValue(name, out found) && (folder == null || found == folder) && File.Exists(own)) return own;
        string x86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        string x64 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        List<string> places = new List<string>();
        foreach (string inside in new[] { @"\Microsoft\Edge\Application\msedge.exe", @"\Google\Chrome\Application\chrome.exe",
            @"\BraveSoftware\Brave-Browser\Application\brave.exe", @"\Vivaldi\Application\vivaldi.exe" })
            foreach (string start in new[] { x86, x64, local }) places.Add(start + inside);
        return places.Find(p => (folder == null || Browsers[Path.GetFileName(p)] == folder) && File.Exists(p));
    }

    // Each browser keeps its own library. When another browser is used than last time, the library moves along.
    static string BrowserWithLibrary()
    {
        string exe = FindBrowser(null);
        if (exe == null) return null;
        string note = Path.Combine(Data, "browser.txt"), now = Browsers[Path.GetFileName(exe)], last = null;
        try { last = File.ReadAllText(note).Trim(); } catch (IOException) { }
        if (last == null || !Browsers.ContainsValue(last)) // before 3.13.0 it was Edge, or else Chrome
            last = Directory.Exists(Path.Combine(Data, "Edge")) ? "Edge" : Directory.Exists(Path.Combine(Data, "Chrome")) ? "Chrome" : now;
        try
        {
            if (last != now) CopyLibrary(Path.Combine(Data, last), Path.Combine(Data, now));
            Directory.CreateDirectory(Data);
            File.WriteAllText(note, now);
        }
        catch (Exception e)
        {
            if (!(e is IOException || e is UnauthorizedAccessException)) throw;
            // Not possible now, for example because the drive is full. Better the old browser than an empty library.
            if (last != now) exe = FindBrowser(last) ?? exe;
        }
        return exe;
    }
    // Copies songs, playlists, scores and settings. The old browser's copy stays, and what the new one had before is kept in "Before".
    static void CopyLibrary(string from, string to)
    {
        string moving = Path.Combine(to, "Moving"), before = Path.Combine(to, "Before");
        string[] parts = { "IndexedDB", "Local Storage" };
        if (!Directory.Exists(Path.Combine(from, "Default", "IndexedDB"))) return;
        if (Directory.Exists(moving)) Directory.Delete(moving, true);
        foreach (string part in parts)
            if (Directory.Exists(Path.Combine(from, "Default", part))) CopyFolder(Path.Combine(from, "Default", part), Path.Combine(moving, part), false);
        if (Directory.Exists(before)) Directory.Delete(before, true);
        Directory.CreateDirectory(before);
        Directory.CreateDirectory(Path.Combine(to, "Default"));
        foreach (string part in parts)
        {
            string place = Path.Combine(to, "Default", part);
            if (Directory.Exists(place)) Directory.Move(place, Path.Combine(before, part));
            if (Directory.Exists(Path.Combine(moving, part))) Directory.Move(Path.Combine(moving, part), place);
        }
        Directory.Delete(moving, true);
    }
    // Browsers never change a saved song file, so both can share it: that takes no time and no space.
    static void CopyFolder(string from, string to, bool share)
    {
        Directory.CreateDirectory(to);
        foreach (string file in Directory.GetFiles(from))
        {
            string name = Path.GetFileName(file), made = Path.Combine(to, name);
            if (name != "LOCK" && !(share && CreateHardLink(made, file, IntPtr.Zero))) File.Copy(file, made);
        }
        foreach (string folder in Directory.GetDirectories(from))
            CopyFolder(folder, Path.Combine(to, Path.GetFileName(folder)), share || folder.EndsWith(".indexeddb.blob"));
    }

    static Process OpenWindow()
    {
        string exe = BrowserWithLibrary();
        if (exe == null)
        {
            MessageBox.Show("Kantahanan needs Microsoft Edge or Google Chrome. Install one, then try again.", "Kantahanan");
            return null;
        }
        // A separate profile keeps the song library apart from the user's normal browsing.
        string profile = Path.Combine(Data, Browsers[Path.GetFileName(exe)]);
#if PORTABLE
        const string extra = " --disk-cache-size=50000000 --disable-component-update"; // write less, for USB drives
#else
        const string extra = "";
#endif
        return Process.Start(new ProcessStartInfo(exe,
            "--app=http://127.0.0.1:" + AppPort + "/ --user-data-dir=\"" + profile + "\" --window-size=1360,900" +
            " --no-first-run --no-default-browser-check --disable-sync --disable-background-mode" +
            " --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding" + extra)
        { UseShellExecute = false });
    }

    // ---------- Small web server ----------
    static void Accept(TcpListener listener, bool phone, bool secure = false)
    {
        Thread t = new Thread(delegate()
        {
            while (true)
            {
                TcpClient client;
                try { client = listener.AcceptTcpClient(); } catch { return; } // listener was stopped
                Thread worker = new Thread(delegate()
                {
                    using (client) { try { Serve(client, phone, secure); } catch { } } // a dropped connection is normal
                });
                worker.IsBackground = true;
                worker.Start();
            }
        });
        t.IsBackground = true;
        t.Start();
    }

    class Request
    {
        public string Method, Path, Body = "";
        public Dictionary<string, string> Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        public string Header(string name) { string v; return Headers.TryGetValue(name, out v) ? v : ""; }
    }

    static Request Read(Stream s, int maxBody)
    {
        List<byte> head = new List<byte>();
        while (true)
        {
            int b = s.ReadByte();
            if (b < 0 || head.Count > 16384) return null;
            head.Add((byte)b);
            int n = head.Count;
            if (n > 3 && head[n - 1] == 10 && head[n - 2] == 13 && head[n - 3] == 10) break;
        }
        string[] rows = Encoding.ASCII.GetString(head.ToArray()).Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries);
        string[] first = rows[0].Split(' ');
        if (first.Length != 3) return null;
        Request r = new Request { Method = first[0], Path = first[1].Split('?')[0] };
        for (int i = 1; i < rows.Length; i++)
        {
            int colon = rows[i].IndexOf(':');
            if (colon > 0) r.Headers[rows[i].Substring(0, colon)] = rows[i].Substring(colon + 1).Trim();
        }
        int length;
        if (int.TryParse(r.Header("Content-Length"), out length))
        {
            if (length < 0 || length > maxBody) return null;
            byte[] body = new byte[length];
            for (int got = 0; got < length; )
            {
                int n = s.Read(body, got, length - got);
                if (n <= 0) return null;
                got += n;
            }
            r.Body = Encoding.UTF8.GetString(body);
        }
        return r;
    }

    static void Reply(Stream s, string status, string type, byte[] body, int from, int count, string extra)
    {
        byte[] head = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + count +
            "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nConnection: close\r\n" + extra + "\r\n");
        s.Write(head, 0, head.Length);
        s.Write(body, from, count);
    }
    static void Json(Stream s, string json) { byte[] b = Encoding.UTF8.GetBytes(json); Reply(s, "200 OK", "application/json", b, 0, b.Length, ""); }
    static void Fail(Stream s, string status) { Reply(s, status, "text/plain", new byte[0], 0, 0, ""); }

    static void Serve(TcpClient client, bool phone, bool secure)
    {
        client.ReceiveTimeout = client.SendTimeout = 15000;
        using (NetworkStream s = client.GetStream())
        {
            string from = ((IPEndPoint)client.Client.RemoteEndPoint).Address.ToString();
            if (secure)
            {
                using (SslStream locked = new SslStream(s))
                {
                    locked.AuthenticateAsServer(certificate, false, SslProtocols.Tls12, false);
                    Request asked = Read(locked, 40000);
                    if (asked != null) ServePhone(locked, asked, from);
                }
                return;
            }
            Request r = Read(s, phone ? 300 : 20000000);
            if (r == null) return;
            if (phone) ServePhone(s, r, from);
            else ServeApp(s, r);
        }
    }

    // Instruments and the songbook are files beside Kantahanan.exe (or one folder up while developing). The rest is inside the .exe.
    // Only these exact names are opened, so a request can never reach any other file on the PC.
    static Stream Open(string name)
    {
        if (name == "sounds/windows.dls") // the instruments that come with Windows, as used by Windows Media Player
        {
            string dls = Path.Combine(Environment.SystemDirectory, @"drivers\gm.dls");
            return File.Exists(dls) ? File.OpenRead(dls) : null;
        }
        if (name == "sounds/GeneralUser-GS.sf2" || name == "songs/languages.json") return OpenBeside(name);
        if (name == "songs/midi.json") { OpenSongbook(); return songList == null ? null : new MemoryStream(songList); }
        Match midi = Regex.Match(name, @"\Asongs/midi/([0-9]{6})\.mid\z");
        if (midi.Success)
        {
            OpenSongbook();
            ZipArchiveEntry entry;
            if (!Songbook.TryGetValue(midi.Groups[1].Value, out entry) || entry.Length > 20000000) return null;
            MemoryStream copy = new MemoryStream();
            lock (Songbook) using (Stream from = entry.Open()) from.CopyTo(copy); // a zip can be read by one request at a time
            copy.Position = 0;
            return copy;
        }
        return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
    }

    static Stream OpenBeside(string name)
    {
        string here = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        foreach (string folder in new[] { here, Path.GetDirectoryName(here) })
        {
            if (folder == null) continue; // the program is at the top of a drive
            string path = Path.Combine(folder, name.Replace('/', '\\'));
            if (File.Exists(path)) return File.OpenRead(path);
        }
        return null;
    }

    // The songbook: thousands of MIDI songs in one zip file, named like "000007 - Title - Artist.mid".
    static readonly Dictionary<string, ZipArchiveEntry> Songbook = new Dictionary<string, ZipArchiveEntry>();
    static byte[] songList;
    static bool songbookOpened;

    static void OpenSongbook()
    {
        lock (Songbook)
        {
            if (songbookOpened) return;
            songbookOpened = true;
            Stream file = OpenBeside("Kanta-Songbook.zip");
            if (file == null) return;
            StringBuilder names = new StringBuilder();
            try
            {
                foreach (ZipArchiveEntry entry in new ZipArchive(file, ZipArchiveMode.Read).Entries)
                {
                    if (!Regex.IsMatch(entry.Name, @"\A[0-9]{6} - .*\.(mid|kar)\z", RegexOptions.IgnoreCase)) continue;
                    string digits = entry.Name.Substring(0, 6);
                    if (Songbook.ContainsKey(digits)) continue;
                    Songbook[digits] = entry;
                    names.Append(names.Length == 0 ? "[\"" : ",\"");
                    foreach (char c in entry.Name)
                        if (c < ' ' || c == '"' || c == '\\') names.Append("\\u" + ((int)c).ToString("x4")); else names.Append(c);
                    names.Append('"');
                }
            }
            catch (InvalidDataException) { Songbook.Clear(); return; } // damaged file: carry on without it
            if (names.Length > 0) songList = Encoding.UTF8.GetBytes(names + "]");
        }
    }

    static void SendFile(Stream s, Request r, string name)
    {
        byte[] data;
        using (Stream file = Open(name))
        {
            if (file == null) { Fail(s, "404 Not Found"); return; }
            using (MemoryStream m = new MemoryStream()) { file.CopyTo(m); data = m.ToArray(); }
        }
        string type = "application/octet-stream";
        if (name.EndsWith(".html")) type = "text/html; charset=utf-8";
        if (name.EndsWith(".js")) type = "text/javascript; charset=utf-8";
        if (name.EndsWith(".png")) type = "image/png";
        if (name.EndsWith(".json")) type = "application/json";
        if (name.EndsWith(".wav")) type = "audio/wav";
        if (name.EndsWith(".webmanifest")) type = "application/manifest+json";
        // Browsers ask for part of a sound file when the user moves the position slider.
        Match range = Regex.Match(r.Header("Range"), @"^bytes=(\d{1,9})-(\d{0,9})$");
        if (range.Success)
        {
            int from = int.Parse(range.Groups[1].Value), to = data.Length - 1;
            if (range.Groups[2].Value != "") to = Math.Min(to, int.Parse(range.Groups[2].Value));
            if (from > to) { Fail(s, "416 Range Not Satisfiable"); return; }
            Reply(s, "206 Partial Content", type, data, from, to - from + 1, "Accept-Ranges: bytes\r\nContent-Range: bytes " + from + "-" + to + "/" + data.Length + "\r\n");
        }
        else Reply(s, "200 OK", type, data, 0, data.Length, "Accept-Ranges: bytes\r\n");
    }

    // ---------- Requests from Kanta's own window ----------
    static void ServeApp(Stream s, Request r)
    {
        if (r.Header("Host") != "127.0.0.1:" + AppPort) { Fail(s, "403 Forbidden"); return; }
        if (!r.Path.StartsWith("/api/"))
        {
            string name = r.Path == "/" ? "index.html" : r.Path.Substring(1);
            if (name == "remote.html") Fail(s, "404 Not Found"); else SendFile(s, r, name);
            return;
        }
        // Other websites cannot send this header, so they cannot control Kanta.
        if (r.Header("X-Kanta") != "1") { Fail(s, "403 Forbidden"); return; }
        switch (r.Method + " " + r.Path)
        {
            case "GET /api/info": Json(s, "{\"app\":\"windows\"}"); break;
            case "POST /api/folder": Process.Start(AppDomain.CurrentDomain.BaseDirectory); Json(s, "true"); break; // always this folder, never one that a page names
            case "GET /api/commands": Json(s, WaitForCommands()); break;
            case "POST /api/state": lock (Gate) playerState = r.Body; Json(s, "true"); break;
            case "POST /api/library": lock (Gate) { library = r.Body; libraryVersion++; } Json(s, "true"); break;
            case "POST /api/mic/offer":
            {
                string offer;
                lock (Gate) if (!MicOffers.TryGetValue(r.Body, out offer)) offer = "";
                Json(s, "\"" + offer + "\"");
                break;
            }
            case "POST /api/mic/answer":
            {
                Match m = MicText.Match(r.Body);
                if (m.Success) lock (Gate) MicAnswers[m.Groups[1].Value] = m.Groups[2].Value;
                Json(s, "true");
                break;
            }
            case "POST /api/voice": Json(s, "{\"delay\":" + ChangeVoice(r.Body) + "}"); break;
            case "POST /api/remote": Json(s, SwitchRemote(r.Body)); break;
            default: Fail(s, "404 Not Found"); break;
        }
    }

    // A phone's number, then its introduction in base64, which needs no escaping in JSON.
    static readonly Regex MicText = new Regex(@"\A([1-9][0-9]{8}) ([A-Za-z0-9+/=]{1,39000})\z");

    // Phone browsers give the microphone only to pages that arrive encrypted (https). That needs a certificate. This PC makes its own,
    // so the phone warns once that it does not know the maker. The secret part never leaves the PC and only this Windows user can read it.
    static X509Certificate2 OwnCertificate()
    {
        string file = Path.Combine(Data, "phone-microphone.dat");
        try
        {
            X509Certificate2 old = new X509Certificate2(ProtectedData.Unprotect(File.ReadAllBytes(file), null, DataProtectionScope.CurrentUser), "");
            if (old.NotAfter > DateTime.Now.AddDays(30)) return old;
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        catch (CryptographicException) { } // made on another PC
        byte[] made;
        using (RSA key = new RSACng(2048))
        {
            CertificateRequest wish = new CertificateRequest("CN=Kantahanan on this PC", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            wish.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
            wish.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(new OidCollection { new Oid("1.3.6.1.5.5.7.3.1") }, false));
            using (X509Certificate2 c = wish.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(800))) made = c.Export(X509ContentType.Pfx, "");
        }
        try { Directory.CreateDirectory(Path.GetDirectoryName(file)); File.WriteAllBytes(file, ProtectedData.Protect(made, null, DataProtectionScope.CurrentUser)); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return new X509Certificate2(made, "");
    }

    static void OpenMicPort()
    {
        try
        {
            if (certificate == null) certificate = OwnCertificate();
            TcpListener l = new TcpListener(IPAddress.Any, MicPort);
            l.ExclusiveAddressUse = true;
            l.Start();
            KeepPrivate(l);
            micPhones = l;
            Accept(l, true, true);
        }
        catch (Exception) { micPhones = null; } // the port is busy or Windows is too old: the rest of the remote still works
    }

    // Hear myself: "off", or volume, filter, noise reduction, m and the microphone's name, s and the speaker's name,
    // for example "40 echo 1 mUSB%20Mic s".
    static int ChangeVoice(string wanted)
    {
        Match m = Regex.Match(wanted, @"\A([0-9]{1,3}) ([a-z]{1,10}) ([0-3]) m([A-Za-z0-9%._~-]{0,900}) s([A-Za-z0-9%._~-]{0,900})\z");
        if (!m.Success) { Voice.Off(); return 0; }
        return Voice.Play(Uri.UnescapeDataString(m.Groups[4].Value), Uri.UnescapeDataString(m.Groups[5].Value), Math.Min(100, int.Parse(m.Groups[1].Value)) / 100.0, m.Groups[2].Value, int.Parse(m.Groups[3].Value));
    }

    static string WaitForCommands()
    {
        lock (Gate)
        {
            polls++;
            try
            {
                if (Commands.Count == 0) Monitor.Wait(Gate, 10000);
                List<string> all = new List<string>();
                while (Commands.Count > 0) all.Add("\"" + Commands.Dequeue() + "\"");
                return "[" + string.Join(",", all.ToArray()) + "]";
            }
            finally { polls--; lastPoll = DateTime.UtcNow; }
        }
    }

    static string SwitchRemote(string wanted)
    {
        lock (Gate)
        {
            string error = "";
            if (wanted == "off" && phones != null) { phones.Stop(); phones = null; Commands.Clear(); MicOffers.Clear(); MicAnswers.Clear(); if (micPhones != null) { micPhones.Stop(); micPhones = null; } }
            if (wanted == "on" && phones == null)
            {
                byte[] random = new byte[4];
                using (RandomNumberGenerator g = RandomNumberGenerator.Create()) g.GetBytes(random);
                code = (BitConverter.ToUInt32(random, 0) % 1000000).ToString("D6");
                WrongCodes.Clear();
                TcpListener l = new TcpListener(IPAddress.Any, PhonePort);
                l.ExclusiveAddressUse = true;
                try { l.Start(); KeepPrivate(l); phones = l; Accept(l, true); OpenMicPort(); }
                catch (SocketException) { error = "Another program is using port " + PhonePort + ". Close it and try again."; }
            }
            List<string> urls = new List<string>();
            if (phones != null)
                foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    IPInterfaceProperties p = n.GetIPProperties();
                    bool routed = false;
                    foreach (GatewayIPAddressInformation g in p.GatewayAddresses)
                        if (g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)) routed = true;
                    if (!routed) continue;
                    foreach (UnicastIPAddressInformation a in p.UnicastAddresses)
                        if (a.Address.AddressFamily == AddressFamily.InterNetwork) urls.Add("\"http://" + a.Address + ":" + PhonePort + "\"");
                }
            return "{\"on\":" + (phones != null ? "true" : "false") + ",\"code\":\"" + (phones != null ? code : "") +
                "\",\"error\":\"" + error + "\",\"urls\":[" + string.Join(",", urls.ToArray()) + "]}";
        }
    }

    // ---------- Requests from phones ----------
    static void ServePhone(Stream s, Request r, string from)
    {
        if (r.Method == "GET" && r.Path == "/") { SendFile(s, r, "remote.html"); return; }
        if (r.Method == "GET" && (r.Path == "/core.js" || r.Path == "/genres.js")) { SendFile(s, r, r.Path.Substring(1)); return; }
        string status = null, answer = null;
        lock (Gate)
        {
            // After 10 wrong codes a phone must wait 10 seconds before each new try. Five quiet minutes or the right code start again from zero.
            KeyValuePair<int, DateTime> wrong;
            WrongCodes.TryGetValue(from, out wrong);
            TimeSpan since = DateTime.UtcNow - wrong.Value;
            int count = since > TimeSpan.FromMinutes(5) ? 0 : wrong.Key;
            if (phones == null) status = "403 Forbidden";
            else if (count >= 10 && since < TimeSpan.FromSeconds(10)) status = "429 Too Many Requests";
            else if (r.Header("X-Kanta-Code") != code)
            {
                if (r.Header("X-Kanta-Code") != "") WrongCodes[from] = new KeyValuePair<int, DateTime>(count + 1, DateTime.UtcNow);
                status = "403 Forbidden";
            }
            else if (r.Method == "GET" && r.Path == "/api/state") answer = "{\"version\":" + libraryVersion + ",\"player\":" + playerState + "}";
            else if (r.Method == "GET" && r.Path == "/api/library") answer = library;
            else if (r.Method == "POST" && r.Path == "/api/command" && Commands.Count < 50 && Regex.IsMatch(r.Body, @"\A[a-z]{1,10}( -?[0-9]{1,9}){0,2}( [A-Za-z0-9%._~-]{1,240})?\z"))
            {
                Commands.Enqueue(r.Body);
                Monitor.PulseAll(Gate);
                answer = "true";
            }
            else if (r.Method == "POST" && r.Path == "/api/mic" && MicText.IsMatch(r.Body) && Commands.Count < 50)
            {
                Match m = MicText.Match(r.Body);
                string who = m.Groups[1].Value;
                if (MicOffers.Count >= 30) { MicOffers.Clear(); MicAnswers.Clear(); }
                MicOffers[who] = m.Groups[2].Value;
                MicAnswers.Remove(who);
                Commands.Enqueue("mic " + who);
                Monitor.PulseAll(Gate);
                answer = "true";
            }
            else if (r.Method == "POST" && r.Path == "/api/mic/answer")
            {
                string ready;
                answer = MicAnswers.TryGetValue(r.Body, out ready) ? "\"" + ready + "\"" : "\"\"";
            }
            else status = "400 Bad Request";
            if (answer != null) WrongCodes.Remove(from);
        }
        if (answer != null) Json(s, answer); else Fail(s, status);
    }
}
