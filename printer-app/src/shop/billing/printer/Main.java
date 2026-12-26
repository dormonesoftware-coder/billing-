package shop.billing.printer;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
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
import java.util.ArrayList;
import java.util.List;

/** Prints the bill that the billing website hands over (billprint:base64,...), by Bluetooth or Wi-Fi, then goes back to it.
 *  Also the screen where the printer is chosen, for the billing app itself (App). */
public class Main extends Activity {
  static byte[] waiting; // the bill from our own billing screen (App); from Chrome it comes in the link
  private SharedPreferences prefs;
  private LinearLayout page;
  private byte[] bill; // null = opened from its icon
  private boolean fromApp;
  private boolean choosing; // the settings are on screen

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    prefs = Printer.prefs(this);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    setFinishOnTouchOutside(false);
    page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setPadding(dp(24), dp(24), dp(24), dp(24));
    page.setMinimumWidth(dp(320));
    ScrollView scroll = new ScrollView(this);
    scroll.addView(page);
    setContentView(scroll);
    fromApp = getIntent().getBooleanExtra("app", false);
    if (fromApp) { bill = waiting; waiting = null; } else bill = read(getIntent());
    // Reopened from the recent apps list: that bill was already handled, so do not print it again by itself.
    boolean again = saved != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
    if (bill == null) { settings(null); if (saved == null && !allowed() && !prefs.getBoolean("asked", false)) { prefs.edit().putBoolean("asked", true).apply(); requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, 1); } }
    else if (again) trouble("This bill was sent before.\nहे बिल आधीच पाठवले आहे."); else start();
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
    BluetoothAdapter bt = Printer.adapter(this);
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
      String problem = run(job);
      runOnUiThread(() -> {
        if (isDestroyed()) return;
        if (problem != null) { trouble(problem); return; }
        Toast.makeText(this, "Printed ✓ प्रिंट झाले", Toast.LENGTH_SHORT).show();
        setResult(RESULT_OK);
        leave();
      });
    }).start();
  }

  /** Null when it printed, or what to tell the person. */
  private String run(byte[] job) {
    switch (Printer.print(this, job)) {
      case OFF: return "The printer did not answer. Switch it on, keep it near, then print again.\nप्रिंटर सापडला नाही. तो चालू करा, जवळ ठेवा आणि पुन्हा प्रिंट करा.";
      case PAPER: return "The printer is out of paper.\nप्रिंटरमधील कागद संपला आहे.";
      case COVER: return "The printer's lid is open.\nप्रिंटरचे झाकण उघडे आहे.";
      case UNSURE: return "Look at the paper first. Print again only if the bill is not there.\nआधी कागद पाहा. बिल आले नसेल तरच पुन्हा प्रिंट करा.";
      default: return null;
    }
  }

  // ---- printers

  private boolean allowed() { return Build.VERSION.SDK_INT < 31 || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED; }
  private List<BluetoothDevice> paired() { return allowed() && Printer.adapter(this) != null ? new ArrayList<>(Printer.adapter(this).getBondedDevices()) : new ArrayList<>(); }
  private static String name(BluetoothDevice d) { String n = d.getName(); return n == null ? d.getAddress() : n; }
  private static boolean looksLikePrinter(BluetoothDevice d) {
    BluetoothClass c = d.getBluetoothClass();
    return (c != null && c.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING) || name(d).toLowerCase().matches(".*(print|psf|kp\\d|pos|rpp|mtp).*");
  }
  private void choose(BluetoothDevice d) { prefs.edit().putString("mac", d.getAddress()).putString("name", name(d)).remove("way").apply(); }

  // ---- screens

  /** Back to billing. Opened from Chrome, nothing of this app may be left in between. */
  private void leave() { if (fromApp) finish(); else finishAffinity(); }

  private void trouble(String message) {
    page.removeAllViews();
    choosing = false;
    text(message, 20, Color.rgb(153, 27, 27));
    button("Print again  पुन्हा प्रिंट", v -> start());
    button("Change printer  प्रिंटर बदला", v -> settings(null));
    button("Close  बंद करा", v -> leave());
  }

  private void settings(String message) {
    page.removeAllViews();
    choosing = true;
    text("Bill printer  बिल प्रिंटर", 24, Color.BLACK);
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
    button("Close  बंद करा", v -> leave());
  }

  private void device(BluetoothDevice d, String mac) { button((d.getAddress().equals(mac) ? "✓ " : "") + name(d), v -> { choose(d); chosen(); }); }

  /** A printer was picked: print the waiting bill, or a short test line. */
  private void chosen() {
    if (bill == null) bill = "\u001b@Printer OK\n\n\n\u001dVB\0".getBytes();
    start();
  }

  @Override protected void onRestart() { super.onRestart(); if (choosing) settings(null); } // back from pairing

  private void text(String s, int size, int color) { TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setTextColor(color); t.setPadding(0, dp(8), 0, dp(8)); page.addView(t); }
  private void button(String s, View.OnClickListener go) { Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setTextSize(18); b.setMinHeight(dp(60)); b.setOnClickListener(go); page.addView(b); }
  private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
}
