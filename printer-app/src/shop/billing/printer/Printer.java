package shop.billing.printer;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.UUID;

/** The shop's printer: chosen once, by Bluetooth or Wi-Fi. One bill at a time, whichever screen sends it. */
final class Printer {
  private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
  /** Connecting by Bluetooth takes seconds, so the line stays open for the next bill, but not for ever: other tablets need the printer too. */
  private static final long KEEP_MS = 120_000;
  private static final Handler LATER = new Handler(Looper.getMainLooper());
  private static final Runnable HANG_UP = () -> new Thread(Printer::close).start();
  private static BluetoothSocket line;
  private static String lineTo = "";

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("printer", Context.MODE_PRIVATE); }
  static BluetoothAdapter adapter(Context c) { BluetoothManager m = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE); return m == null ? null : m.getAdapter(); }

  static synchronized void close() {
    if (line != null) try { line.close(); } catch (IOException e) { /* closing */ }
    line = null;
  }

  /** Slow: not on the screen's thread. OFF always means nothing was sent. */
  static synchronized Job.Result print(Context c, byte[] bill) {
    LATER.removeCallbacks(HANG_UP);
    String mac = prefs(c).getString("mac", ""), ip = prefs(c).getString("ip", "");
    Job.Result r = Job.Result.OFF;
    if (!mac.isEmpty()) {
      if (line != null && lineTo.equals(mac)) r = bluetooth(bill, true); // still open from the last bill
      if (r == Job.Result.OFF) { close(); line = connect(c, mac); lineTo = mac; if (line != null) r = bluetooth(bill, false); }
    }
    if (r == Job.Result.OFF && !ip.isEmpty()) try (Socket s = new Socket()) {
      s.connect(new InetSocketAddress(ip, 9100), 5000);
      r = Job.send(s.getInputStream(), s.getOutputStream(), bill, false, 3000, 20_000, 3000);
    } catch (IOException | InterruptedException e) { /* not reached */ }
    return r;
  }

  private static Job.Result bluetooth(byte[] bill, boolean used) {
    Job.Result r = Job.Result.OFF;
    try { r = Job.send(line.getInputStream(), line.getOutputStream(), bill, used, 1500, 20_000, 3000); } catch (IOException | InterruptedException e) { /* Job.send hides failures after the bill started as UNSURE */ }
    // Only a printer that answers can prove the line still works next time.
    if (r == Job.Result.OK || r == Job.Result.PAPER || r == Job.Result.COVER) LATER.postDelayed(HANG_UP, KEEP_MS);
    else { if (r == Job.Result.SENT) try { Thread.sleep(300); } catch (InterruptedException e) { /* closing anyway */ } close(); }
    return r;
  }

  /** Printers differ in how they accept a connection, so the usual ways are tried in turn. Nothing is printed by trying. */
  private static BluetoothSocket connect(Context c, String mac) {
    BluetoothAdapter a = adapter(c);
    if (a == null || !a.isEnabled()) return null;
    BluetoothDevice d = a.getRemoteDevice(mac);
    int good = prefs(c).getInt("way", 0); // the way that worked last time goes first
    for (int i = 0; i < 4; i++) {
      int way = i == 0 ? good : i <= good ? i - 1 : i;
      BluetoothSocket s = null;
      try {
        if (way == 0) s = d.createRfcommSocketToServiceRecord(SPP);
        else if (way == 1) s = d.createInsecureRfcommSocketToServiceRecord(SPP);
        else s = (BluetoothSocket) d.getClass().getMethod("createRfcommSocket", int.class).invoke(d, way == 2 ? 1 : 6); // straight to a channel; the KP307 slip says "SPP(6)"
        s.connect();
        prefs(c).edit().putInt("way", way).apply();
        return s;
      } catch (Exception e) {
        if (s != null) try { s.close(); } catch (IOException x) { /* closing */ }
        try { Thread.sleep(400); } catch (InterruptedException x) { return null; }
      }
    }
    return null;
  }
}
