// Installs Kanta for the current Windows user. No administrator rights needed.
// The same program is kept as Uninstall.exe and removes Kanta when run with /uninstall.
// Add /quiet to either to skip the questions.
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Kantahanan Karaoke Setup")]
[assembly: AssemblyProduct("Kantahanan Karaoke")]
[assembly: AssemblyCompany("Lawrence Blasco and Mesias Buenafe")]
[assembly: AssemblyVersion("3.15.1.0")]

static class Setup
{
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Kanta";
    static readonly string Local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string Folder = Path.Combine(Local, @"Programs\Kanta");
    static readonly string App = Path.Combine(Folder, "Kantahanan.exe"), Remover = Path.Combine(Folder, "Uninstall.exe");
    static readonly string OldApp = Path.Combine(Folder, "Kanta.exe"); // its name before version 3.15.1
    static readonly string Songs = Path.Combine(Folder, "songs"); // the language list used for genres
    static readonly string Sounds = Path.Combine(Folder, "sounds"); // instruments for MIDI songs
    static readonly string Songbook = Path.Combine(Folder, "Kanta-Songbook.zip");
    static readonly string List = Path.Combine(Folder, "Kantahanan-Songbook.pdf"); // all songs with their numbers, to read or print
    static readonly string Data = Path.Combine(Local, "Kanta");
    static readonly string MenuLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Kantahanan Karaoke.lnk");
    static readonly string DeskLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Kantahanan Karaoke.lnk");
    static readonly string ListLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Kantahanan Songbook (PDF).lnk");
    // The app was called Kanta before version 3. Its folder and library keep that name, so that updates find the saved songs.
    static readonly string[] OldLinks = { MenuLink.Replace("Kantahanan", "Kanta"), DeskLink.Replace("Kantahanan", "Kanta") };

    [System.Runtime.InteropServices.DllImport("shell32.dll")] static extern void SHChangeNotify(int what, uint flags, IntPtr first, IntPtr second);

    [STAThread]
    static int Main(string[] args)
    {
        bool quiet = Array.IndexOf(args, "/quiet") >= 0;
        Application.EnableVisualStyles();
        try { return Array.IndexOf(args, "/uninstall") >= 0 ? Uninstall(quiet) : Install(quiet); }
        catch (Exception e)
        {
            if (!quiet) MessageBox.Show("Something went wrong: " + e.Message, "Kantahanan", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static bool Closed(bool quiet)
    {
        while (true)
        {
            Mutex running;
            if (!Mutex.TryOpenExisting("Local\\KantaKaraoke", out running)) return true;
            running.Dispose();
            if (quiet || MessageBox.Show("Kantahanan is open. Close it, wait a few seconds, then press Retry.", "Kantahanan", MessageBoxButtons.RetryCancel) != DialogResult.Retry) return false;
        }
    }

    static void Link(string path, string target, string about)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link = shell.CreateShortcut(path);
        link.TargetPath = target;
        link.WorkingDirectory = Folder;
        link.Description = about;
        link.Save();
    }

    // The build adds the songbook to the end of this installer, followed by its length (8 bytes) and the mark "KANTABK1".
    // Returns that length, or 0 for an installer built without MIDI songs; a songbook installed earlier then stays.
    static long SongbookLength(FileStream me)
    {
        BinaryReader end = new BinaryReader(me);
        me.Seek(-16, SeekOrigin.End);
        long length = end.ReadInt64();
        if (System.Text.Encoding.ASCII.GetString(end.ReadBytes(8)) == "KANTABK1") return length;
#if SONGBOOK
        throw new IOException("This installer is incomplete. Copy or download it again.");
#else
        return 0;
#endif
    }

    static void CopySongbook(FileStream me, long left)
    {
        me.Seek(-16 - left, SeekOrigin.End);
        using (FileStream to = File.Create(Songbook + ".new"))
        {
            byte[] part = new byte[1 << 20];
            while (left > 0)
            {
                int n = me.Read(part, 0, (int)Math.Min(left, part.Length));
                to.Write(part, 0, n);
                left -= n;
            }
        }
        // Replace the old songbook only when the new one is complete.
        File.Delete(Songbook);
        File.Move(Songbook + ".new", Songbook);
    }

    static int Install(bool quiet)
    {
        if (!quiet && MessageBox.Show("Install Kantahanan Karaoke on this PC?\n\nIt is installed for your Windows account only, with shortcuts on the desktop and Start menu. Updating keeps your songs.",
            "Kantahanan Setup", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 2;
        if (!Closed(quiet)) return 2;
        FileStream me = File.OpenRead(Assembly.GetExecutingAssembly().Location);
        long book = SongbookLength(me);
        Directory.CreateDirectory(Folder);
        using (Stream from = Assembly.GetExecutingAssembly().GetManifestResourceStream("Kantahanan.exe"))
        using (Stream to = File.Create(App)) from.CopyTo(to);
        if (Directory.Exists(Songs)) Directory.Delete(Songs, true);
        if (Directory.Exists(Sounds)) Directory.Delete(Sounds, true);
        using (Stream from = Assembly.GetExecutingAssembly().GetManifestResourceStream("songs.zip"))
        using (ZipArchive zip = new ZipArchive(from)) zip.ExtractToDirectory(Folder);
        if (book > 0) CopySongbook(me, book);
        me.Dispose();
        // The uninstaller is a small copy of this program without the songs.
        using (Stream from = Assembly.GetExecutingAssembly().GetManifestResourceStream("Uninstall.exe"))
        using (Stream to = File.Create(Remover)) from.CopyTo(to);
#if SONGBOOK
        try
        {
            using (Stream from = Assembly.GetExecutingAssembly().GetManifestResourceStream("songbook.pdf"))
            using (Stream to = File.Create(List)) from.CopyTo(to);
        }
        catch (IOException) { } // someone is reading the old one: keep it
        Link(ListLink, List, "All Kantahanan songs with their numbers");
#endif
        Link(MenuLink, App, "Kantahanan Karaoke");
        Link(DeskLink, App, "Kantahanan Karaoke");
        foreach (string old in OldLinks) File.Delete(old);
        File.Delete(OldApp); // the shortcuts open the new one now
        SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); // Windows remembers icons, so ask it to read them again
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key))
        {
            k.SetValue("DisplayName", "Kantahanan Karaoke");
            k.SetValue("DisplayVersion", "3.15.1");
            k.SetValue("Publisher", "Lawrence Blasco and Mesias Buenafe");
            k.SetValue("DisplayIcon", App);
            k.SetValue("InstallLocation", Folder);
            k.SetValue("UninstallString", "\"" + Remover + "\" /uninstall");
            k.SetValue("QuietUninstallString", "\"" + Remover + "\" /uninstall /quiet");
            k.SetValue("NoModify", 1);
            k.SetValue("NoRepair", 1);
        }
        if (!quiet && MessageBox.Show("Kantahanan is installed. Open it now?", "Kantahanan Setup", MessageBoxButtons.YesNo) == DialogResult.Yes) Process.Start(App);
        return 0;
    }

    static int Uninstall(bool quiet)
    {
        if (!quiet && MessageBox.Show("Remove Kantahanan Karaoke from this PC?", "Kantahanan", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 2;
        if (!Closed(quiet)) return 2;
        // A quiet uninstall always keeps the song library.
        if (!quiet && Directory.Exists(Data) && MessageBox.Show("Also delete your Kantahanan library, playlists and scores?\n\nChoose No to keep them for next time. Your original song files are never touched.",
            "Kantahanan", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes) Directory.Delete(Data, true);
        File.Delete(App);
        File.Delete(OldApp);
        File.Delete(Songbook);
        if (Directory.Exists(Songs)) Directory.Delete(Songs, true);
        if (Directory.Exists(Sounds)) Directory.Delete(Sounds, true);
        File.Delete(MenuLink);
        File.Delete(DeskLink);
        File.Delete(ListLink);
        try { File.Delete(List); } catch (IOException) { } // open in a PDF reader
        foreach (string old in OldLinks) File.Delete(old);
        Registry.CurrentUser.DeleteSubKeyTree(Key, false);
        // A running program cannot delete itself, so ask Windows to do it in three seconds.
        Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 4 127.0.0.1 >nul & del \"" + Remover + "\" & rmdir \"" + Folder + "\"")
        { CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
        if (!quiet) MessageBox.Show("Kantahanan was removed.", "Kantahanan");
        return 0;
    }
}
