package shop.billing.printer;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Prints the bill that the billing website hands over (billprint:base64,...), by Bluetooth or Wi-Fi, then goes back to it.
 *  Opened from its own icon it shows the printer settings. */
public class Main extends Activity {
  private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
  private static final String SITE = "https://billing-teal-sigma.vercel.app";
  private static final Object ONE_AT_A_TIME = new Object();
  private SharedPreferences prefs;
  private LinearLayout page;
  private byte[] bill; // null = opened from its icon
  private boolean choosing; // the settings are on screen

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    prefs = getSharedPreferences("printer", MODE_PRIVATE);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    setFinishOnTouchOutside(false);
    page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setPadding(dp(24), dp(24), dp(24), dp(24));
    page.setMinimumWidth(dp(320));
    ScrollView scroll = new ScrollView(this);
    scroll.addView(page);
    setContentView(scroll);
    bill = read(getIntent());
    // Reopened from the recent apps list: that bill was already handled, so do not print it again by itself.
    boolean again = saved != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
    if (bill == null) settings(null); else if (again) trouble("This bill was sent before.\nहे बिल आधीच पाठवले आहे."); else start();
  }

  private static byte[] read(Intent i) {
    String d = i == null ? null : i.getDataString(), head = "billprint:base64,";
    if (d == null || !d.startsWith(head) || d.length() > 900_000) return null;
    try { byte[] b = Base64.decode(d.substring(head.length()), Base64.DEFAULT); return b.length == 0 ? null : b; } catch (IllegalArgumentException e) { return null; }
  }

  // ---- printing

  /** Bluetooth allowed and on, a printer chosen (by itself when only one is paired), then print. */
  private void start() {
    boolean wifi = !prefs.getString("ip", "").isEmpty();
    if (prefs.getString("mac", "").isEmpty() && wifi) { print(); return; }
    if (!allowed()) { requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, 1); return; }
    BluetoothAdapter bt = adapter();
    if (bt == null || !bt.isEnabled()) {
      if (wifi) { print(); return; }
      if (bt == null) { settings("This device has no Bluetooth.\nया डिव्हाइसमध्ये Bluetooth नाही."); return; }
      startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), 2);
      return;
    }
    if (prefs.getString("mac", "").isEmpty()) {
      List<BluetoothDevice> printers = new ArrayList<>();
      for (BluetoothDevice d : paired()) if (looksLikePrinter(d)) printers.add(d);
      if (printers.size() != 1) { settings(paired().isEmpty() ? "Pair the printer in Bluetooth settings first.\nआधी Bluetooth सेटिंगमध्ये प्रिंटर जोडा." : "Tap your printer below.\nखाली तुमचा प्रिंटर निवडा."); return; }
      choose(printers.get(0));
    }
    print();
  }

  @Override public void onRequestPermissionsResult(int code, String[] what, int[] given) {
    if (given.length > 0 && given[0] == PackageManager.PERMISSION_GRANTED) { if (bill != null) start(); else settings(null); }
    else settings("Tap Allow for nearby devices, or the printer cannot be reached.\nप्रिंटरसाठी Nearby devices ला Allow द्या.");
  }

  @Override protected void onActivityResult(int code, int result, Intent data) {
    if (code == 2 && result == RESULT_OK && bill != null) start();
    else if (code == 2) settings("Bluetooth is off.\nBluetooth बंद आहे.");
  }

  private void print() {
    final byte[] job = bill;
    final String mac = prefs.getString("mac", ""), ip = prefs.getString("ip", "");
    page.removeAllViews();
    choosing = false;
    text("Printing…  प्रिंट होत आहे…", 24, Color.BLACK);
    text(mac.isEmpty() ? ip : prefs.getString("name", ""), 16, Color.DKGRAY);
    new Thread(() -> {
      String problem;
      synchronized (ONE_AT_A_TIME) { problem = run(job, mac, ip); }
      runOnUiThread(() -> {
        if (isDestroyed()) return;
        if (problem != null) { trouble(problem); return; }
        Toast.makeText(this, "Printed ✓ प्रिंट झाले", Toast.LENGTH_SHORT).show();
        finishAffinity(); // back to billing, with nothing of this app left in between
      });
    }).start();
  }

  /** Null when it printed, or what to tell the person. */
  private String run(byte[] job, String mac, String ip) {
    Job.Result r = null;
    if (!mac.isEmpty()) try (BluetoothSocket s = connect(mac)) {
      if (s != null) { r = Job.send(s.getInputStream(), s.getOutputStream(), job, 1500, 20_000, 3000); Thread.sleep(300); }
    } catch (IOException | InterruptedException | SecurityException e) { /* nothing was sent yet: Job.send hides later failures as UNSURE */ }
    if (r == null && !ip.isEmpty()) try (Socket s = new Socket()) {
      s.connect(new InetSocketAddress(ip, 9100), 5000);
      r = Job.send(s.getInputStream(), s.getOutputStream(), job, 3000, 20_000, 3000);
    } catch (IOException | InterruptedException e) { /* not reached */ }
    if (r == null) return "The printer did not answer. Switch it on, keep it near, then print again.\nप्रिंटर सापडला नाही. तो चालू करा, जवळ ठेवा आणि पुन्हा प्रिंट करा.";
    switch (r) {
      case PAPER: return "The printer is out of paper.\nप्रिंटरमधील कागद संपला आहे.";
      case COVER: return "The printer's lid is open.\nप्रिंटरचे झाकण उघडे आहे.";
      case UNSURE: return "Look at the paper first. Print again only if the bill is not there.\nआधी कागद पाहा. बिल आले नसेल तरच पुन्हा प्रिंट करा.";
      default: return null;
    }
  }

  /** Printers differ in how they accept a connection, so the usual ways are tried in turn. Nothing is printed by trying. */
  private BluetoothSocket connect(String mac) {
    BluetoothDevice d = adapter().getRemoteDevice(mac);
    for (int way = 0; way < 4; way++) {
      BluetoothSocket s = null;
      try {
        if (way == 0) s = d.createRfcommSocketToServiceRecord(SPP);
        else if (way == 1) s = d.createInsecureRfcommSocketToServiceRecord(SPP);
        else s = (BluetoothSocket) d.getClass().getMethod("createRfcommSocket", int.class).invoke(d, way == 2 ? 1 : 6); // straight to a channel; the KP307 slip says "SPP(6)"
        s.connect();
        return s;
      } catch (Exception e) {
        if (s != null) try { s.close(); } catch (IOException x) { /* closing */ }
        try { Thread.sleep(400); } catch (InterruptedException x) { return null; }
      }
    }
    return null;
  }

  // ---- printers

  private BluetoothAdapter adapter() { BluetoothManager m = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE); return m == null ? null : m.getAdapter(); }
  private boolean allowed() { return Build.VERSION.SDK_INT < 31 || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED; }
  private List<BluetoothDevice> paired() { return allowed() && adapter() != null ? new ArrayList<>(adapter().getBondedDevices()) : new ArrayList<>(); }
  private static String name(BluetoothDevice d) { String n = d.getName(); return n == null ? d.getAddress() : n; }
  private static boolean looksLikePrinter(BluetoothDevice d) {
    BluetoothClass c = d.getBluetoothClass();
    return (c != null && c.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING) || name(d).toLowerCase().matches(".*(print|psf|kp\\d|pos|rpp|mtp).*");
  }
  private void choose(BluetoothDevice d) { prefs.edit().putString("mac", d.getAddress()).putString("name", name(d)).apply(); }

  // ---- screens

  private void trouble(String message) {
    page.removeAllViews();
    choosing = false;
    text(message, 20, Color.rgb(153, 27, 27));
    button("Print again  पुन्हा प्रिंट", v -> start());
    button("Change printer  प्रिंटर बदला", v -> settings(null));
    button("Close  बंद करा", v -> finishAffinity());
  }

  private void settings(String message) {
    page.removeAllViews();
    choosing = true;
    text("Billing Printer", 24, Color.BLACK);
    if (message != null) text(message, 18, Color.rgb(153, 27, 27));
    if (!allowed()) button("Allow Bluetooth  परवानगी द्या", v -> {
      if (prefs.getBoolean("asked", false) && !shouldShowRequestPermissionRationale(Manifest.permission.BLUETOOTH_CONNECT)) startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
      else { prefs.edit().putBoolean("asked", true).apply(); requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, 1); }
    });
    String mac = prefs.getString("mac", "");
    text("Bluetooth", 18, Color.DKGRAY);
    for (BluetoothDevice d : paired()) if (looksLikePrinter(d)) device(d, mac);
    for (BluetoothDevice d : paired()) if (!looksLikePrinter(d) && prefs.getBoolean("all", false)) device(d, mac);
    if (!prefs.getBoolean("all", false)) button("Show all devices  सर्व डिव्हाइस", v -> { prefs.edit().putBoolean("all", true).apply(); settings(null); });
    button("Pair a new printer  नवीन प्रिंटर जोडा", v -> startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)));
    text("Wi-Fi", 18, Color.DKGRAY);
    EditText ip = new EditText(this);
    ip.setHint("192.168.0.198"); ip.setText(prefs.getString("ip", "")); ip.setTextSize(20);
    ip.setInputType(InputType.TYPE_CLASS_PHONE); ip.setSingleLine();
    page.addView(ip);
    button("Use Wi-Fi  Wi-Fi वापरा", v -> {
      String a = ip.getText().toString().trim();
      if (!a.matches("(10\\.\\d{1,3}|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d{1,3}\\.\\d{1,3}")) { settings("That is not a printer address.\nहा प्रिंटरचा पत्ता नाही."); return; }
      prefs.edit().putString("ip", a).remove("mac").remove("name").apply(); chosen();
    });
    if (bill == null) button("Open billing  बिलिंग उघडा", v -> { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(SITE))); finish(); });
  }

  private void device(BluetoothDevice d, String mac) { button((d.getAddress().equals(mac) ? "✓ " : "") + name(d), v -> { choose(d); chosen(); }); }

  /** A printer was picked: print the waiting bill, or a short test line. */
  private void chosen() {
    if (bill == null) bill = "\u001b@Billing Printer: OK\n\n\n\u001dVB\0".getBytes();
    start();
  }

  @Override protected void onRestart() { super.onRestart(); if (choosing) settings(null); } // back from pairing

  private void text(String s, int size, int color) { TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setTextColor(color); t.setPadding(0, dp(8), 0, dp(8)); page.addView(t); }
  private void button(String s, View.OnClickListener go) { Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setTextSize(18); b.setMinHeight(dp(60)); b.setOnClickListener(go); page.addView(b); }
  private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
}
