// Hear myself on a PC. The browser needs about a tenth of a second to bring your voice back, which disturbs singing.
// This takes the microphone straight from Windows and plays it at once. Nothing is recorded or sent anywhere.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

// The same sound as app/voice.js, which explains each step. Keep both the same.
class VoiceSound
{
    class Tone { public double B0, B1, B2, A1, A2, X, Y; }
    class Line { public int At; public double Low; public float[] Mem; public Line(double n) { Mem = new float[Math.Max(1, (int)Math.Floor(n + .5))]; } }
    class Band { public double Low, Size, Floor, Gain = 1; }
    class Kind { public object[][] Tones = new object[0][]; public double Squeeze, Echo, Room; }

    static object[] T(string kind, double frequency, double gain, double q) { return new object[] { kind, frequency, gain, q }; }
    static readonly Dictionary<string, Kind> Filters = new Dictionary<string, Kind> {
        { "natural", new Kind() },
        { "studio", new Kind { Tones = new[] { T("low", 120, -3, .7), T("bell", 350, -2, 1), T("bell", 3500, 3, .9), T("high", 9000, 3, .7) }, Squeeze = .5, Room = .08 } },
        { "echo", new Kind { Echo = .32, Room = .08 } },
        { "hall", new Kind { Room = .35 } },
        { "warm", new Kind { Tones = new[] { T("low", 220, 5, .7), T("high", 5000, -4, .7) } } },
        { "bright", new Kind { Tones = new[] { T("low", 200, -4, .7), T("high", 4500, 5, .7) } } },
        { "radio", new Kind { Tones = new[] { T("above", 400, 0, .7), T("below", 3200, 0, .7), T("bell", 1500, 5, 1) }, Squeeze = .8 } } };
    static readonly double[][] Noises = { null, new[] { .003, 2, .35 }, new[] { .006, 3, .12 }, new[] { .01, 4, .04 } };
    static readonly int[] RoomSizes = { 1557, 1617, 1491, 1422, 225, 556 };

    readonly double rate, fast, slow, down, rise;
    readonly double[] cut = new double[3];
    readonly Line echo;
    readonly Line[][] rooms = new Line[2][];
    double level, now, press;
    string filter;
    int noise = -1;
    Kind kind;
    Tone[] tones;
    Tone hum;
    Band[] bands;
    public double Left, Right;

    public VoiceSound(double rate)
    {
        this.rate = rate;
        fast = Ease(.003); slow = Ease(.1); down = Ease(.2); rise = Math.Pow(10, .1 / 20 / rate);
        double[] edges = { 300, 1200, 4500 };
        for (int i = 0; i < 3; i++) cut[i] = 1 - Math.Exp(-2 * Math.PI * edges[i] / rate);
        echo = new Line(rate * .28);
        for (int side = 0; side < 2; side++)
            rooms[side] = Array.ConvertAll(RoomSizes, n => new Line((n + 23 * side) * rate / 44100));
        Set(0, "natural", 0);
    }

    double Ease(double seconds) { return 1 - Math.Exp(-1 / (seconds * rate)); }
    static double Small(double x) { return Math.Abs(x) < 1e-15 ? 0 : x; }

    public void Set(double newLevel, string newFilter, int newNoise)
    {
        level = newLevel;
        if (newFilter != filter)
        {
            filter = newFilter;
            if (!Filters.TryGetValue(filter, out kind)) kind = Filters["natural"];
            tones = Array.ConvertAll(kind.Tones, t => MakeTone((string)t[0], (double)t[1], (double)t[2], (double)t[3]));
        }
        if (newNoise != noise)
        {
            noise = newNoise;
            hum = MakeTone("above", 90, 0, .7);
            bands = new Band[4];
            for (int i = 0; i < 4; i++) bands[i] = new Band { Floor = noise > 0 ? Noises[noise][0] : 0 };
        }
    }

    Tone MakeTone(string kind, double frequency, double gain, double q)
    {
        double w = 2 * Math.PI * frequency / rate, c = Math.Cos(w), s = Math.Sin(w) / (2 * q), a = Math.Pow(10, gain / 40), r = 2 * Math.Sqrt(a) * s;
        double[] b;
        if (kind == "bell") b = new[] { 1 + s * a, -2 * c, 1 - s * a, 1 + s / a, -2 * c, 1 - s / a };
        else if (kind == "above") b = new[] { (1 + c) / 2, -1 - c, (1 + c) / 2, 1 + s, -2 * c, 1 - s };
        else if (kind == "below") b = new[] { (1 - c) / 2, 1 - c, (1 - c) / 2, 1 + s, -2 * c, 1 - s };
        else
        {
            int d = kind == "low" ? 1 : -1;
            b = new[] { a * (a + 1 - d * (a - 1) * c + r), d * 2 * a * (a - 1 - d * (a + 1) * c), a * (a + 1 - d * (a - 1) * c - r),
                a + 1 + d * (a - 1) * c + r, -d * 2 * (a - 1 + d * (a + 1) * c), a + 1 + d * (a - 1) * c - r };
        }
        return new Tone { B0 = b[0] / b[3], B1 = b[1] / b[3], B2 = b[2] / b[3], A1 = b[4] / b[3], A2 = b[5] / b[3] };
    }

    static double Ring(Tone t, double x)
    {
        double y = t.B0 * x + t.X;
        t.X = Small(t.B1 * x - t.A1 * y + t.Y);
        t.Y = Small(t.B2 * x - t.A2 * y);
        return y;
    }

    double Quiet(double x)
    {
        double most = Noises[noise][0], above = Noises[noise][1], left = Noises[noise][2];
        double rest = Ring(hum, x), sum = 0;
        for (int i = 0; i < 4; i++)
        {
            Band b = bands[i];
            double part = rest;
            if (i < 3) { b.Low = Small(b.Low + cut[i] * (rest - b.Low)); part = b.Low; rest -= part; }
            double size = Math.Abs(part);
            b.Size = Small(b.Size + (size > b.Size ? fast : slow) * (size - b.Size));
            b.Floor = b.Size < b.Floor ? b.Floor + down * (b.Size - b.Floor) : Math.Min(most, b.Floor * rise + 1e-9);
            double r = b.Size / (b.Floor * above + 1e-9), want = r >= 1 ? 1 : Math.Max(left, r * r);
            b.Gain += (want > b.Gain ? fast : slow) * (want - b.Gain);
            sum += part * b.Gain;
        }
        return sum;
    }

    static double Room(Line[] lines, double x)
    {
        double y = 0;
        for (int i = 0; i < 4; i++)
        {
            Line l = lines[i];
            double old = l.Mem[l.At];
            l.Low = Small(old * .75 + l.Low * .25);
            l.Mem[l.At] = (float)(x + l.Low * .8);
            l.At = (l.At + 1) % l.Mem.Length;
            y += old;
        }
        y *= .25;
        for (int i = 4; i < 6; i++)
        {
            Line l = lines[i];
            double old = l.Mem[l.At];
            l.Mem[l.At] = (float)Small(y + old * .5);
            l.At = (l.At + 1) % l.Mem.Length;
            y = old - y * .5;
        }
        return y;
    }

    // One moment of sound in; the result is in Left and Right.
    public void Step(double x)
    {
        if (noise > 0) x = Quiet(x);
        foreach (Tone t in tones) x = Ring(t, x);
        if (kind.Squeeze > 0)
        {
            double size = Math.Abs(x);
            press = Small(press + (size > press ? fast : slow) * (size - press));
            x *= 1.6 * (press > .08 ? Math.Pow(.08 / press, kind.Squeeze) : 1);
        }
        double wet = x;
        if (kind.Echo > 0)
        {
            double old = echo.Mem[echo.At];
            echo.Low = Small(echo.Low + .35 * (old - echo.Low));
            echo.Mem[echo.At] = (float)(x + echo.Low * .4);
            echo.At = (echo.At + 1) % echo.Mem.Length;
            wet += echo.Low * kind.Echo * 1.6;
        }
        now += fast * (level - now);
        Left = Limit((wet + (kind.Room > 0 ? Room(rooms[0], x) * kind.Room * 2 : 0)) * now);
        Right = Limit((wet + (kind.Room > 0 ? Room(rooms[1], x) * kind.Room * 2 : 0)) * now);
    }

    static double Limit(double y)
    {
        double loud = Math.Abs(y);
        return loud > .7 ? Math.Sign(y) * (.7 + .3 * Math.Tanh((loud - .7) / .3)) : y;
    }
}

static class Voice
{
    // ---------- Windows sound (WASAPI). The order of the methods must stay as Windows defines it. ----------
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IEnumerator { void EnumAudioEndpoints(int flow, int state, out ICollection all); void GetDefaultAudioEndpoint(int flow, int role, out IDevice device); void GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IDevice device); }
    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICollection { void GetCount(out int count); void Item(int index, out IDevice device); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice { void Activate(ref Guid type, int context, IntPtr options, [MarshalAs(UnmanagedType.IUnknown)] out object made); void OpenPropertyStore(int access, out IProperties properties); void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id); }
    [StructLayout(LayoutKind.Sequential)] struct PropertyKey { public Guid Group; public int Id; }
    [StructLayout(LayoutKind.Sequential)] struct PropertyValue { public short Type, A, B, C; public IntPtr Data, More; }
    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IProperties { void GetCount(out int count); void GetAt(int index, out PropertyKey key); void GetValue(ref PropertyKey key, out PropertyValue value); }
    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IClient
    {
        void Initialize(int share, uint flags, long duration, long period, ref Format format, IntPtr session);
        void GetBufferSize(out int frames); void GetStreamLatency(out long latency); void GetCurrentPadding(out int frames);
        void IsFormatSupported(int share, ref Format format, IntPtr closest); void GetMixFormat(out IntPtr format); void GetDevicePeriod(out long usual, out long least);
        void Start(); void Stop(); void Reset(); void SetEventHandle(IntPtr handle);
        void GetService(ref Guid type, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }
    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICapture { void GetBuffer(out IntPtr data, out int frames, out int flags, out long position, out long time); void ReleaseBuffer(int frames); void GetNextPacketSize(out int frames); }
    [ComImport, Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IRender { void GetBuffer(int frames, out IntPtr data); void ReleaseBuffer(int frames, int flags); }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct Format { public short Tag, Channels; public int Rate, BytesPerSecond; public short Block, Bits, Extra; }
    [DllImport("avrt.dll", CharSet = CharSet.Unicode)] static extern IntPtr AvSetMmThreadCharacteristics(string task, ref int index);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropertyValue value);

    const int Rate = 48000, Step = 480; // Windows hands out sound every 10 milliseconds
    const uint Convert = 0x80000000 | 0x08000000, ByEvent = 0x00040000, Loopback = 0x00020000;

    class Settings { public double Level; public string Filter; public int Noise; }
    class Session { public string Microphone, Speaker; public volatile bool Stop; public volatile int Delay; public readonly ManualResetEvent Ready = new ManualResetEvent(false); }
    static readonly object Gate = new object();
    static Session session;
    static volatile Settings settings;
    // For tests only: play one output device into another, so that no microphone is needed.
    internal static string TestFrom = null, TestTo = null;

    // Starts or changes the sound. Returns about how many milliseconds late the voice is, or 0 if it could not start.
    public static int Play(string microphone, string speaker, double level, string filter, int noise)
    {
        Session mine;
        lock (Gate)
        {
            settings = new Settings { Level = level, Filter = filter, Noise = noise };
            if (session == null || session.Stop || session.Microphone != microphone || session.Speaker != speaker)
            {
                Off();
                session = new Session { Microphone = microphone, Speaker = speaker };
                Session made = session;
                Thread t = new Thread(delegate() { Work(made); }) { IsBackground = true, Priority = ThreadPriority.Highest };
                t.SetApartmentState(ApartmentState.MTA);
                t.Start();
            }
            mine = session;
        }
        mine.Ready.WaitOne(3000);
        if (mine.Delay == 0) mine.Stop = true; // too late: the browser does it instead
        return mine.Delay;
    }

    public static void Off() { lock (Gate) { if (session != null) session.Stop = true; session = null; } }

    static void Work(Session mine)
    {
        int task = 0;
        try { AvSetMmThreadCharacteristics("Pro Audio", ref task); } catch (DllNotFoundException) { }
        while (!mine.Stop)
        {
            try { Run(mine); }
            catch (Exception) { if (mine.Delay == 0) mine.Stop = true; } // it never worked on this PC
            mine.Ready.Set();
            if (!mine.Stop) Thread.Sleep(700); // a device was unplugged or changed: try again
        }
    }

    static string NameOf(IDevice device)
    {
        IProperties all;
        PropertyValue value;
        PropertyKey name = new PropertyKey { Group = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), Id = 14 };
        device.OpenPropertyStore(0, out all);
        all.GetValue(ref name, out value);
        string text = Marshal.PtrToStringUni(value.Data) ?? "";
        PropVariantClear(ref value);
        return text;
    }

    // The browser shows the same name as Windows, sometimes with more text around it.
    // Flow is 1 for microphones and 0 for speakers. Without a match it is the device that Windows uses.
    static IDevice Find(IEnumerator devices, int flow, string label)
    {
        ICollection all;
        int count;
        IDevice device;
        devices.EnumAudioEndpoints(flow, 1, out all);
        all.GetCount(out count);
        for (int i = 0; i < count; i++)
        {
            all.Item(i, out device);
            string name = NameOf(device);
            if (name != "" && label.Contains(name)) return device;
        }
        devices.GetDefaultAudioEndpoint(flow, 0, out device);
        return device;
    }

    static IClient Open(IDevice device, short channels, uint flags, EventWaitHandle wake)
    {
        Guid type = typeof(IClient).GUID;
        object made;
        device.Activate(ref type, 23, IntPtr.Zero, out made);
        IClient client = (IClient)made;
        Format f = new Format { Tag = 3, Channels = channels, Rate = Rate, Bits = 32, Block = (short)(4 * channels), BytesPerSecond = Rate * 4 * channels };
        client.Initialize(0, Convert | ByEvent | flags, 0, 0, ref f, IntPtr.Zero);
        client.SetEventHandle(wake.SafeWaitHandle.DangerousGetHandle());
        return client;
    }

    static void Run(Session mine)
    {
        IEnumerator devices = (IEnumerator)new Enumerator();
        IDevice from, to;
        if (TestFrom != null) { devices.GetDevice(TestFrom, out from); devices.GetDevice(TestTo, out to); }
        else { from = Find(devices, 1, mine.Microphone); to = Find(devices, 0, mine.Speaker); }
        string output, current;
        to.GetId(out output);
        using (AutoResetEvent heard = new AutoResetEvent(false), wanted = new AutoResetEvent(false))
        {
            IClient input = Open(from, 1, TestFrom != null ? Loopback : 0, heard), speaker = Open(to, 2, 0, wanted);
            object service;
            Guid type = typeof(ICapture).GUID;
            input.GetService(ref type, out service);
            ICapture capture = (ICapture)service;
            type = typeof(IRender).GUID;
            speaker.GetService(ref type, out service);
            IRender render = (IRender)service;
            int size;
            speaker.GetBufferSize(out size);
            int full = Math.Min(size, 2 * Step);
            VoiceSound sound = new VoiceSound(Rate);
            Settings used = null;
            // Sound waits here between the microphone and the speaker. Their clocks differ a little, so a growing wait is
            // shortened by reading very slightly faster, which nobody can hear.
            float[] wait = new float[16384], part = new float[Math.Max(size, Rate)], ready = new float[2 * size];
            const int Mask = 16383;
            long written = 0, checks = 0;
            double read = 0, least = 1e9, speed = 1;
            long latency;
            speaker.GetStreamLatency(out latency);
            try
            {
                input.Start();
                speaker.Start();
                while (!mine.Stop)
                {
                    if (!wanted.WaitOne(2000)) throw new InvalidOperationException("The speaker stopped.");
                    Settings s = settings;
                    if (s != used) { used = s; sound.Set(s.Level, s.Filter, s.Noise); }
                    int frames, flags;
                    capture.GetNextPacketSize(out frames);
                    while (frames > 0)
                    {
                        IntPtr data;
                        long a, b;
                        capture.GetBuffer(out data, out frames, out flags, out a, out b);
                        int n = Math.Min(frames, part.Length);
                        if ((flags & 2) != 0) Array.Clear(part, 0, n); else Marshal.Copy(data, part, 0, n);
                        for (int i = 0; i < n; i++) wait[(int)(written++ & Mask)] = part[i];
                        capture.ReleaseBuffer(frames);
                        capture.GetNextPacketSize(out frames);
                    }
                    if (written - read > 5 * Step) read = written - Step; // after a hiccup, skip to the newest sound
                    int filled;
                    speaker.GetCurrentPadding(out filled);
                    int room = full - filled;
                    if (room > 0)
                    {
                        for (int i = 0; i < room; i++)
                        {
                            double x = 0;
                            long at = (long)read;
                            if (at + 1 < written)
                            {
                                double f = read - at;
                                x = wait[(int)(at & Mask)] * (1 - f) + wait[(int)((at + 1) & Mask)] * f;
                                read += speed;
                            }
                            sound.Step(x);
                            ready[2 * i] = (float)sound.Left;
                            ready[2 * i + 1] = (float)sound.Right;
                        }
                        IntPtr target;
                        render.GetBuffer(room, out target);
                        Marshal.Copy(ready, 0, target, 2 * room);
                        render.ReleaseBuffer(room, 0);
                    }
                    least = Math.Min(least, written - read);
                    if (++checks % 100 == 0) // once a second
                    {
                        speed = least > 100 ? 1.003 : 1;
                        mine.Delay = Math.Max(1, (int)((least + Step + full) * 1000 / Rate + latency / 10000));
                        least = 1e9;
                        mine.Ready.Set();
                        IDevice best;
                        if (TestFrom == null && mine.Speaker == "" && checks % 200 == 0)
                        {
                            devices.GetDefaultAudioEndpoint(0, 0, out best);
                            best.GetId(out current);
                            if (current != output) return; // headphones were plugged in: move the sound there
                        }
                    }
                }
            }
            finally
            {
                try { input.Stop(); speaker.Stop(); } catch (COMException) { }
                foreach (object o in new object[] { capture, render, input, speaker }) Marshal.ReleaseComObject(o);
            }
        }
    }
}
