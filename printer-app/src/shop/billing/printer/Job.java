package shop.billing.printer;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Sends one bill over an open connection and waits for the printer to say it finished. The same talk as print-helper/helper.mjs.
 *  No Android in here, so it can be tested on a computer (printer-app/test). */
final class Job {
  enum Result { OK, SENT, PAPER, COVER, UNSURE, OFF }
  // SENT = the printer never answers questions over this connection, but took everything. OFF = nothing was sent

  static Result send(InputStream in, OutputStream out, byte[] bill, boolean mustAnswer, long statusMs, long doneMs, long quietMs) throws IOException, InterruptedException {
    while (in.available() > 0) in.read(); // leftovers
    out.write(new byte[] {0x10, 4, 2, 0x10, 4, 4}); out.flush(); // cover? paper?
    byte[] s = listen(in, statusMs, 2, null);
    boolean talks = s.length >= 2;
    if (!talks && mustAnswer) return Result.OFF; // it answered on this line before, so the line is dead
    if (talks && (s[1] & 0x60) != 0) return Result.PAPER;
    if (talks && (s[0] & 0x04) != 0) return Result.COVER;
    byte[] id = String.valueOf(1000 + (int) (Math.random() * 9000)).getBytes("US-ASCII");
    try {
      for (int i = 0; i < bill.length; i += 1024) out.write(bill, i, Math.min(1024, bill.length - i));
      out.write(new byte[] {0x1d, 0x28, 0x48, 6, 0, 48, 48}); out.write(id); out.flush(); // "say this number when you get here"
      if (contains(listen(in, talks ? doneMs : quietMs, Integer.MAX_VALUE, id), id)) return Result.OK;
    } catch (IOException e) { return Result.UNSURE; } // part of it may be on paper: never send it again by itself
    return talks ? Result.UNSURE : Result.SENT;
  }

  private static byte[] listen(InputStream in, long ms, int enough, byte[] until) throws IOException, InterruptedException {
    ByteArrayOutputStream heard = new ByteArrayOutputStream();
    for (long end = System.nanoTime() + ms * 1_000_000; System.nanoTime() < end; Thread.sleep(20)) {
      while (in.available() > 0) heard.write(in.read());
      if (heard.size() >= enough || (until != null && contains(heard.toByteArray(), until))) break;
    }
    return heard.toByteArray();
  }

  private static boolean contains(byte[] all, byte[] part) {
    outer: for (int i = 0; i + part.length <= all.length; i++) {
      for (int j = 0; j < part.length; j++) if (all[i + j] != part[j]) continue outer;
      return true;
    }
    return false;
  }
}
