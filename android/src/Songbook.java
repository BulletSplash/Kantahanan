package app.kanta.karaoke;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.zip.Inflater;
import java.util.zip.InflaterInputStream;

// Thousands of MIDI songs in one zip file, named like "000007 - Title - Artist.mid".
// The zip lies inside the installed app, so it is read in place: nothing is unpacked or copied.
final class Songbook {
    private static final int MAX_SONG = 20000000;
    private static final Pattern NAME = Pattern.compile("[0-9]{6} - .*\\.(mid|kar)", Pattern.CASE_INSENSITIVE);
    private final FileChannel file;
    private final long start;
    private final Map<String, long[]> songs = new HashMap<>(); // number -> position, packed size, full size, method
    final byte[] names; // JSON list of the file names

    Songbook(FileChannel file, long start, long length) throws IOException {
        this.file = file;
        this.start = start;
        // The table of contents is found through a short record at the end of the zip.
        int tail = (int) Math.min(length, 65557);
        ByteBuffer end = read(length - tail, tail);
        int at = tail - 22;
        while (at >= 0 && end.getInt(at) != 0x06054b50) at--;
        if (at < 0) throw new IOException("not a zip");
        int count = end.getShort(at + 10) & 0xffff;
        long size = end.getInt(at + 12) & 0xffffffffL, from = end.getInt(at + 16) & 0xffffffffL;
        if (size > 50000000 || from + size > length) throw new IOException("damaged zip");
        ByteBuffer table = read(from, (int) size);
        StringBuilder json = new StringBuilder("[");
        for (int p = 0, i = 0; i < count; i++) {
            if (table.getInt(p) != 0x02014b50) throw new IOException("damaged zip");
            int nameLength = table.getShort(p + 28) & 0xffff;
            String name = new String(table.array(), p + 46, nameLength, StandardCharsets.UTF_8);
            if (NAME.matcher(name).matches() && !songs.containsKey(name.substring(0, 6))) {
                songs.put(name.substring(0, 6), new long[] { table.getInt(p + 42) & 0xffffffffL, table.getInt(p + 20) & 0xffffffffL,
                    table.getInt(p + 24) & 0xffffffffL, table.getShort(p + 10) });
                json.append(json.length() == 1 ? "\"" : ",\"");
                for (char c : name.toCharArray())
                    if (c < ' ' || c == '"' || c == '\\') json.append(String.format("\\u%04x", (int) c)); else json.append(c);
                json.append('"');
            }
            p += 46 + nameLength + (table.getShort(p + 30) & 0xffff) + (table.getShort(p + 32) & 0xffff);
        }
        names = json.append(']').toString().getBytes(StandardCharsets.UTF_8);
    }

    private ByteBuffer read(long at, int size) throws IOException {
        ByteBuffer b = ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN);
        while (b.hasRemaining()) if (file.read(b, start + at + b.position()) < 0) throw new IOException("the zip ends too early");
        b.flip();
        return b;
    }

    // Returns the bytes of one song, or null if there is no such song.
    byte[] open(String number) throws IOException {
        long[] song = songs.get(number);
        if (song == null || song[1] > MAX_SONG || song[2] > MAX_SONG) return null;
        ByteBuffer head = read(song[0], 30);
        byte[] packed = read(song[0] + 30 + (head.getShort(26) & 0xffff) + (head.getShort(28) & 0xffff), (int) song[1]).array();
        if (song[3] == 0) return packed;
        if (song[3] != 8) return null;
        Inflater inflater = new Inflater(true);
        try (InputStream in = new InflaterInputStream(new ByteArrayInputStream(packed), inflater)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream((int) song[2]);
            byte[] part = new byte[16384];
            for (int n; out.size() <= MAX_SONG && (n = in.read(part)) > 0; ) out.write(part, 0, n);
            return out.toByteArray();
        } finally { inflater.end(); }
    }
}
