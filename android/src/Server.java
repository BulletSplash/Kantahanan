package app.kanta.karaoke;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.FileInputStream;
import java.io.RandomAccessFile;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.security.auth.x500.X500Principal;

// The Android version of windows/Kanta.cs. It does two jobs:
//  1. Serve the app files to Kanta's own window, on 127.0.0.1:47821.
//  2. When the user turns on "Phone remote", listen on port 47822 for phones that know the code.
final class Server {
    static final int APP_PORT = 47821, PHONE_PORT = 47822, MIC_PORT = 47823; // Songs are saved per address, so APP_PORT must never change.
    static final String HOME = "http://127.0.0.1:" + APP_PORT + "/";
    // Other apps on the device can reach 127.0.0.1 too. Only Kanta's own window gets this secret, as a cookie.
    final String secret = Long.toHexString(new SecureRandom().nextLong()) + Long.toHexString(new SecureRandom().nextLong());
    private final AssetManager assets;
    private final File soundFolder, songbookBeside; // a songbook copied next to the app, for devices with little space
    private final boolean tv;
    private final ExecutorService appWork = Executors.newCachedThreadPool(), phoneWork = Executors.newFixedThreadPool(16);

    private final Object gate = new Object(); // protects everything below
    private final ArrayDeque<String> commands = new ArrayDeque<>();
    /** For each phone address: how many wrong codes in a row, and when the last one came (in milliseconds). */
    private final Map<String, long[]> wrongCodes = new HashMap<>();
    private String playerState = "null", library = "[]", code = "";
    private int libraryVersion;
    private ServerSocket phones, micPhones;
    // Phones as microphones. The voice goes straight from the phone to the page (WebRTC); only the introduction passes through here.
    private final Map<String, String> micOffers = new HashMap<>(), micAnswers = new HashMap<>();
    /** A phone's number, then its introduction in base64, which needs no escaping in JSON. */
    private static final Pattern MIC_TEXT = Pattern.compile("([1-9][0-9]{8}) ([A-Za-z0-9+/=]{1,39000})");

    private boolean songbookOpened;
    private Songbook songbook;
    private AssetFileDescriptor songbookFile; // kept, because closing it would close the songbook

    Server(AssetManager assets, File cache, File beside, boolean tv) throws IOException {
        this.assets = assets;
        songbookBeside = new File(beside, "Kanta-Songbook.zip");
        soundFolder = new File(cache, "sounds");
        soundFolder.mkdirs();
        File[] old = soundFolder.listFiles();
        if (old != null) for (File f : old) f.delete(); // left behind when Kanta was closed
        this.tv = tv;
        ServerSocket local = new ServerSocket();
        local.setReuseAddress(true);
        local.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), APP_PORT));
        accept(local, false);
    }

    private void accept(final ServerSocket listener, final boolean phone) {
        Thread t = new Thread(() -> {
            while (!listener.isClosed()) {
                try {
                    Socket s = listener.accept();
                    try { (phone ? phoneWork : appWork).execute(() -> serve(s, phone)); }
                    catch (RejectedExecutionException e) { s.close(); }
                } catch (IOException e) { /* a broken connection, or the remote was turned off */ }
            }
        });
        t.setDaemon(true);
        t.start();
    }

    private static final class Request {
        String method, path;
        byte[] data = new byte[0];
        String body() { return new String(data, StandardCharsets.UTF_8); }
        final Map<String, String> headers = new HashMap<>();
        String header(String name) { String v = headers.get(name.toLowerCase(Locale.ROOT)); return v == null ? "" : v; }
    }

    private static Request read(InputStream in, int maxBody) throws IOException {
        StringBuilder head = new StringBuilder();
        while (head.length() < 4 || head.charAt(head.length() - 1) != '\n' || head.charAt(head.length() - 2) != '\r' || head.charAt(head.length() - 3) != '\n') {
            int b = in.read();
            if (b < 0 || head.length() > 16384) return null;
            head.append((char) b);
        }
        String[] rows = head.toString().split("\r\n"), first = rows[0].split(" ");
        if (first.length != 3) return null;
        Request r = new Request();
        r.method = first[0];
        r.path = first[1].split("\\?", 2)[0];
        for (int i = 1; i < rows.length; i++) {
            int colon = rows[i].indexOf(':');
            if (colon > 0) r.headers.put(rows[i].substring(0, colon).toLowerCase(Locale.ROOT), rows[i].substring(colon + 1).trim());
        }
        if (r.header("Content-Length").matches("[0-9]{1,9}")) {
            int length = Integer.parseInt(r.header("Content-Length"));
            if (length > maxBody) return null;
            byte[] body = new byte[length];
            for (int got = 0; got < length; ) {
                int n = in.read(body, got, length - got);
                if (n <= 0) return null;
                got += n;
            }
            r.data = body;
        }
        return r;
    }

    private static void head(OutputStream out, String status, String type, long count, String extra) throws IOException {
        out.write(("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + count +
            "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nConnection: close\r\n" + extra + "\r\n").getBytes(StandardCharsets.US_ASCII));
    }
    private static void json(OutputStream out, String text) throws IOException {
        byte[] b = text.getBytes(StandardCharsets.UTF_8);
        head(out, "200 OK", "application/json", b.length, "");
        out.write(b);
    }
    private static void fail(OutputStream out, String status) throws IOException { head(out, status, "text/plain", 0, ""); }

    private void serve(Socket client, boolean phone) {
        try (Socket s = client) {
            s.setSoTimeout(15000);
            OutputStream out = s.getOutputStream();
            Request r = read(new BufferedInputStream(s.getInputStream()), phone ? s instanceof SSLSocket ? 40000 : 300 : 20000000);
            if (r == null) return;
            if (phone) {
                if (addresses().contains(s.getLocalAddress().getHostAddress())) servePhone(out, r, s.getInetAddress().getHostAddress());
            } else serveApp(out, r);
            out.flush();
        } catch (IOException e) { /* the other side went away */ }
    }

    // ---------- Files ----------
    private Songbook songbook() {
        synchronized (commands) {
            if (!songbookOpened) {
                songbookOpened = true;
                try {
                    songbookFile = assets.openFd("Kanta-Songbook.zip");
                    songbook = new Songbook(new FileInputStream(songbookFile.getFileDescriptor()).getChannel(), songbookFile.getStartOffset(), songbookFile.getLength());
                } catch (IOException | RuntimeException e) { songbook = null; } // not included, or damaged
                if (songbook == null) try {
                    songbook = new Songbook(new FileInputStream(songbookBeside).getChannel(), 0, songbookBeside.length());
                } catch (IOException | RuntimeException e) { songbook = null; } // carry on without it
            }
            return songbook;
        }
    }

    private static final Pattern MIDI = Pattern.compile("songs/midi/([0-9]{6})\\.mid"), RANGE = Pattern.compile("bytes=([0-9]{1,9})-([0-9]{0,9})"),
        SOUND = Pattern.compile("sound/([0-9]{1,9})\\.wav"), ADD_SOUND = Pattern.compile("/api/sound/([0-9]{1,9})/([0-9]{1,9})");

    private InputStream open(String name) throws IOException {
        Matcher midi = MIDI.matcher(name);
        if (name.equals("songs/midi.json") || midi.matches()) {
            Songbook book = songbook();
            byte[] data = book == null ? null : name.endsWith(".json") ? book.names : book.open(midi.group(1));
            return data == null ? null : new ByteArrayInputStream(data);
        }
        // Everything else is a file stored inside the app. The strict pattern keeps requests to those.
        if (!name.matches("((sounds|songs)/)?[A-Za-z0-9-]+\\.(html|js|json|png|wav|webmanifest|sf2|txt)")) return null;
        try { return assets.open(name); } catch (IOException e) { return null; }
    }

    private static final String[][] TYPES = { { ".html", "text/html; charset=utf-8" }, { ".js", "text/javascript; charset=utf-8" }, { ".png", "image/png" },
        { ".json", "application/json" }, { ".txt", "text/plain; charset=utf-8" }, { ".wav", "audio/wav" }, { ".webmanifest", "application/manifest+json" } };

    private void sendFile(OutputStream out, Request r, String name) throws IOException {
        try (InputStream file = open(name)) {
            if (file == null) { fail(out, "404 Not Found"); return; }
            String type = "application/octet-stream";
            for (String[] t : TYPES) if (name.endsWith(t[0])) type = t[1];
            int size = file.available(), from = 0, to = size - 1; // exact here, because the build stores files unpacked
            // The player asks for part of a sound file when the user moves the position slider.
            Matcher range = RANGE.matcher(r.header("Range"));
            if (range.matches()) {
                from = Integer.parseInt(range.group(1));
                if (!range.group(2).isEmpty()) to = Math.min(to, Integer.parseInt(range.group(2)));
                if (from > to) { fail(out, "416 Range Not Satisfiable"); return; }
                head(out, "206 Partial Content", type, to - from + 1, "Accept-Ranges: bytes\r\nContent-Range: bytes " + from + "-" + to + "/" + size + "\r\n");
            } else head(out, "200 OK", type, size, "Accept-Ranges: bytes\r\n");
            for (long skip = from; skip > 0; ) { long n = file.skip(skip); if (n <= 0) return; skip -= n; }
            byte[] part = new byte[65536];
            for (int left = to - from + 1, n; left > 0 && (n = file.read(part, 0, Math.min(left, part.length))) > 0; left -= n) out.write(part, 0, n);
        }
    }

    // ---------- Songs that are still being made ----------
    // The page makes a song's sound bit by bit and sends it here. The player can already listen to the part that is ready.
    private static final class Sound {
        File file;
        long size, ready;
        boolean dropped;
    }
    private final Map<Integer, Sound> sounds = new HashMap<>(); // also used as the lock

    private void drop(int id) {
        synchronized (sounds) {
            Sound s = sounds.remove(id);
            if (s == null) return;
            s.dropped = true;
            s.file.delete();
            sounds.notifyAll();
        }
    }
    private void dropAll() {
        synchronized (sounds) { for (Integer id : new ArrayList<>(sounds.keySet())) drop(id); }
    }

    // Adds the next bytes of a sound of the given size. Size 0 means the sound is no longer needed.
    private boolean addSound(int id, long size, byte[] data) {
        if (size == 0) { drop(id); return true; }
        synchronized (sounds) {
            Sound s = sounds.get(id);
            if (s == null) {
                s = new Sound();
                s.file = new File(soundFolder, id + ".wav");
                s.size = size;
                sounds.put(id, s);
            }
            if (s.size != size || s.ready + data.length > size) return false;
            try (RandomAccessFile f = new RandomAccessFile(s.file, "rw")) { f.seek(s.ready); f.write(data); }
            catch (IOException e) { drop(id); return false; } // usually: the device is full
            s.ready += data.length;
            sounds.notifyAll();
            return true;
        }
    }

    private void sendSound(OutputStream out, Request r, int id) throws IOException {
        Sound s;
        synchronized (sounds) { s = sounds.get(id); }
        if (s == null) { fail(out, "404 Not Found"); return; }
        try (RandomAccessFile file = new RandomAccessFile(s.file, "r")) {
            long at = 0, to = s.size - 1;
            Matcher range = RANGE.matcher(r.header("Range"));
            if (range.matches()) {
                at = Integer.parseInt(range.group(1));
                if (!range.group(2).isEmpty()) to = Math.min(to, Integer.parseInt(range.group(2)));
                if (at > to) { fail(out, "416 Range Not Satisfiable"); return; }
                head(out, "206 Partial Content", "audio/wav", to - at + 1, "Accept-Ranges: bytes\r\nContent-Range: bytes " + at + "-" + to + "/" + s.size + "\r\n");
            } else head(out, "200 OK", "audio/wav", s.size, "Accept-Ranges: bytes\r\n");
            out.flush();
            file.seek(at);
            byte[] part = new byte[65536];
            while (at <= to) {
                long ready;
                synchronized (sounds) {
                    while (s.ready <= at && !s.dropped) try { sounds.wait(); } catch (InterruptedException e) { return; }
                    if (s.dropped) return;
                    ready = s.ready;
                }
                int n = file.read(part, 0, (int) Math.min(part.length, Math.min(ready, to + 1) - at));
                if (n <= 0) return;
                out.write(part, 0, n);
                at += n;
            }
        }
    }

    // ---------- Requests from Kanta's own window ----------
    private void serveApp(OutputStream out, Request r) throws IOException {
        boolean ours = false;
        for (String cookie : r.header("Cookie").split("; *")) if (cookie.equals("kanta=" + secret)) ours = true;
        if (!ours || !r.header("Host").equals("127.0.0.1:" + APP_PORT)) { fail(out, "403 Forbidden"); return; }
        if (!r.path.startsWith("/api/")) {
            String name = r.path.equals("/") ? "index.html" : r.path.substring(1);
            if (name.equals("index.html")) dropAll(); // the page starts afresh
            Matcher sound = SOUND.matcher(name);
            if (sound.matches()) sendSound(out, r, Integer.parseInt(sound.group(1)));
            else if (name.equals("remote.html")) fail(out, "404 Not Found"); else sendFile(out, r, name);
            return;
        }
        // Other websites, such as an embedded YouTube page, cannot send this header.
        if (!r.header("X-Kanta").equals("1")) { fail(out, "403 Forbidden"); return; }
        Matcher add = ADD_SOUND.matcher(r.path);
        if (r.method.equals("POST") && add.matches()) {
            if (addSound(Integer.parseInt(add.group(1)), Long.parseLong(add.group(2)), r.data)) json(out, "true"); else fail(out, "507 Insufficient Storage");
            return;
        }
        switch (r.method + " " + r.path) {
            case "GET /api/info": json(out, "{\"app\":\"android\",\"tv\":" + tv + "}"); break;
            case "GET /api/commands": json(out, waitForCommands()); break;
            case "POST /api/state": synchronized (gate) { playerState = r.body(); } json(out, "true"); break;
            case "POST /api/library": synchronized (gate) { library = r.body(); libraryVersion++; } json(out, "true"); break;
            case "POST /api/mic/offer": {
                String offer;
                synchronized (gate) { offer = micOffers.get(r.body()); }
                json(out, "\"" + (offer == null ? "" : offer) + "\"");
                break;
            }
            case "POST /api/mic/answer": {
                Matcher m = MIC_TEXT.matcher(r.body());
                if (m.matches()) synchronized (gate) { micAnswers.put(m.group(1), m.group(2)); }
                json(out, "true");
                break;
            }
            case "POST /api/remote": json(out, switchRemote(r.body())); break;
            default: fail(out, "404 Not Found");
        }
    }

    private String waitForCommands() {
        synchronized (gate) {
            if (commands.isEmpty()) try { gate.wait(10000); } catch (InterruptedException e) { return "[]"; }
            StringBuilder all = new StringBuilder("[");
            while (!commands.isEmpty()) all.append(all.length() == 1 ? "\"" : ",\"").append(commands.remove()).append('"');
            return all.append(']').toString();
        }
    }

    // This device's addresses on Wi-Fi or a network cable. Mobile data and VPN connections are left out.
    private static List<String> addresses() {
        List<String> found = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint() || !n.getName().matches("(wlan|eth|ap|swlan|softap|br|en).*")) continue;
                for (InterfaceAddress a : n.getInterfaceAddresses())
                    if (a.getAddress() instanceof Inet4Address && !a.getAddress().isLinkLocalAddress()) found.add(a.getAddress().getHostAddress());
            }
        } catch (IOException e) { /* no network */ }
        return found;
    }

    // Phone browsers give the microphone only to pages that arrive encrypted (https). That needs a certificate. This device makes its own,
    // so the phone warns once that it does not know the maker. Android keeps the secret part and never shows it, not even to this app.
    private static SSLContext encryption() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        String name = "phone-microphone";
        if (!store.containsAlias(name)) {
            KeyPairGenerator maker = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
            maker.initialize(new KeyGenParameterSpec.Builder(name, KeyProperties.PURPOSE_SIGN)
                .setCertificateSubject(new X500Principal("CN=Kantahanan on this device"))
                .setDigests(KeyProperties.DIGEST_NONE, KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA384, KeyProperties.DIGEST_SHA512).build());
            maker.generateKeyPair();
        }
        KeyManagerFactory keys = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        keys.init(store, null);
        SSLContext c = SSLContext.getInstance("TLS");
        c.init(keys.getKeyManagers(), null, null);
        return c;
    }

    private void openMicPort() {
        try {
            ServerSocket l = encryption().getServerSocketFactory().createServerSocket();
            l.setReuseAddress(true);
            l.bind(new InetSocketAddress(MIC_PORT));
            micPhones = l;
            accept(l, true);
        } catch (GeneralSecurityException | IOException | RuntimeException e) { micPhones = null; } // the rest of the remote still works
    }

    private String switchRemote(String wanted) {
        synchronized (gate) {
            String error = "";
            if (wanted.equals("off") && phones != null) {
                try { phones.close(); } catch (IOException e) { /* already closed */ }
                phones = null;
                commands.clear();
                micOffers.clear();
                micAnswers.clear();
                if (micPhones != null) try { micPhones.close(); } catch (IOException e) { /* already closed */ }
                micPhones = null;
            }
            if (wanted.equals("on") && phones == null) {
                code = String.format(Locale.ROOT, "%06d", new SecureRandom().nextInt(1000000));
                wrongCodes.clear();
                try {
                    ServerSocket l = new ServerSocket();
                    l.setReuseAddress(true);
                    l.bind(new InetSocketAddress(PHONE_PORT));
                    phones = l;
                    accept(l, true);
                    openMicPort();
                } catch (IOException e) { error = "Another app is using port " + PHONE_PORT + ". Close it and try again."; }
            }
            StringBuilder urls = new StringBuilder();
            if (phones != null) for (String a : addresses()) urls.append(urls.length() == 0 ? "\"" : ",\"").append("http://").append(a).append(':').append(PHONE_PORT).append('"');
            return "{\"on\":" + (phones != null) + ",\"code\":\"" + (phones != null ? code : "") + "\",\"error\":\"" + error + "\",\"urls\":[" + urls + "]}";
        }
    }

    // ---------- Requests from phones ----------
    private void servePhone(OutputStream out, Request r, String from) throws IOException {
        if (r.method.equals("GET") && r.path.equals("/")) { sendFile(out, r, "remote.html"); return; }
        if (r.method.equals("GET") && (r.path.equals("/core.js") || r.path.equals("/genres.js"))) { sendFile(out, r, r.path.substring(1)); return; }
        String status = null, answer = null;
        synchronized (gate) {
            long now = System.nanoTime() / 1000000;
            // After 10 wrong codes a phone must wait 10 seconds before each new try. Five quiet minutes or the right code start again from zero.
            long[] wrong = wrongCodes.get(from);
            long count = wrong == null || now - wrong[1] > 300000 ? 0 : wrong[0];
            if (phones == null) status = "403 Forbidden";
            else if (count >= 10 && now - wrong[1] < 10000) status = "429 Too Many Requests";
            else if (!r.header("X-Kanta-Code").equals(code)) {
                if (!r.header("X-Kanta-Code").isEmpty()) wrongCodes.put(from, new long[] {count + 1, now});
                status = "403 Forbidden";
            }
            else if (r.method.equals("GET") && r.path.equals("/api/state")) answer = "{\"version\":" + libraryVersion + ",\"player\":" + playerState + "}";
            else if (r.method.equals("GET") && r.path.equals("/api/library")) answer = library;
            else if (r.method.equals("POST") && r.path.equals("/api/command") && commands.size() < 50 && r.body().matches("[a-z]{1,10}( -?[0-9]{1,9}){0,2}( [A-Za-z0-9%._~-]{1,240})?")) {
                commands.add(r.body());
                gate.notifyAll();
                answer = "true";
            }
            else if (r.method.equals("POST") && r.path.equals("/api/mic") && MIC_TEXT.matcher(r.body()).matches() && commands.size() < 50) {
                Matcher m = MIC_TEXT.matcher(r.body());
                m.matches();
                if (micOffers.size() >= 30) { micOffers.clear(); micAnswers.clear(); }
                micOffers.put(m.group(1), m.group(2));
                micAnswers.remove(m.group(1));
                commands.add("mic " + m.group(1));
                gate.notifyAll();
                answer = "true";
            }
            else if (r.method.equals("POST") && r.path.equals("/api/mic/answer")) {
                String ready = micAnswers.get(r.body());
                answer = "\"" + (ready == null ? "" : ready) + "\"";
            }
            else status = "400 Bad Request";
            if (answer != null) wrongCodes.remove(from);
        }
        if (answer != null) json(out, answer); else fail(out, status);
    }
}
