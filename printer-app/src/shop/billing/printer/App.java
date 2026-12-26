package shop.billing.printer;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/** The whole billing software in one app: the billing website, with printing by Bluetooth or Wi-Fi built in (lib/native.ts is the other side). */
public class App extends Activity {
  static final int VERSION = 2; // same as android:versionCode; the website offers an update when it knows a newer one
  private static final int FILES = 1, PRINT = 2;
  private String site;
  private WebView web;
  private boolean fromCache;               // no internet: the kept copy was tried
  private ValueCallback<Uri[]> picking;
  private Uri photo;
  private String printing;                 // the bill now on the printer screen (first time, or something to choose)

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    site = getString(R.string.site);
    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(Color.rgb(22, 56, 50));
    root.setOnApplyWindowInsetsListener((v, in) -> { // clear of the clock, the camera hole and the keyboard
      if (Build.VERSION.SDK_INT >= 30) {
        Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(i.left, i.top, i.right, i.bottom);
        return WindowInsets.CONSUMED;
      }
      v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
      return in.consumeSystemWindowInsets();
    });
    setContentView(root);
    web = new WebView(this);
    root.addView(web);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setUserAgentString(s.getUserAgentString() + " BillingApp/" + VERSION);
    web.addJavascriptInterface(new Bridge(), "BillingApp"); // safe: only our own site is ever opened in here, see mine()
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (mine(r.getUrl()) && !String.valueOf(r.getUrl().getPath()).endsWith(".apk")) return false;
        if (r.isForMainFrame()) outside(r.getUrl()); // WhatsApp, Google sign-in, phone numbers, updates
        return true;
      }
      private boolean failed;
      @Override public void onPageStarted(WebView v, String url, Bitmap icon) { failed = false; if (!url.startsWith("data:") && !url.startsWith("about:") && !mine(Uri.parse(url))) v.stopLoading(); }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        if (!r.isForMainFrame()) return;
        failed = true;
        if (!fromCache) { fromCache = true; s.setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK); v.loadUrl(site); return; }
        v.loadDataWithBaseURL(site, "<meta name=viewport content='width=device-width'><body style='font:20px sans-serif;text-align:center;padding:20vh 24px'><h2>No internet<br>इंटरनेट नाही</h2>"
          + "<p>Check the Wi-Fi, then try again.<br>Wi-Fi पाहा आणि पुन्हा प्रयत्न करा.</p><button style='font-size:22px;padding:16px 32px' onclick='BillingApp.reload()'>Try again  पुन्हा प्रयत्न</button>", "text/html", "utf-8", null);
      }
      @Override public void onPageFinished(WebView v, String url) { if (!failed && mine(Uri.parse(url))) { fromCache = false; s.setCacheMode(WebSettings.LOAD_DEFAULT); } }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; } // out of memory: open again instead of closing
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) { pick(done, p); return true; }
    });
    if (!login(getIntent())) web.loadUrl(site);
  }

  private boolean mine(Uri u) { Uri s = Uri.parse(site); return s.getScheme().equals(u.getScheme()) && s.getAuthority().equals(u.getAuthority()); }

  private void outside(Uri u) {
    if ("intent".equals(u.getScheme()) || "file".equals(u.getScheme()) || "content".equals(u.getScheme()) || "javascript".equals(u.getScheme())) return;
    try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { /* no app for it */ }
  }

  // ---- Google sign-in happens in Chrome (Google does not allow it inside apps) and comes back as billinglogin:<our number>:<tokens>

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); login(i); }

  private boolean login(Intent i) {
    String d = i == null ? null : i.getDataString(), head = "billinglogin:", want = Printer.prefs(this).getString("login", "");
    if (d == null || !d.startsWith(head) || want.isEmpty() || !d.startsWith(want + ":", head.length())) return false; // not asked for by us
    Printer.prefs(this).edit().remove("login").apply();
    web.loadUrl("about:blank"); // a change of only the # part would not load the page again
    web.postDelayed(() -> web.loadUrl(site + "/#" + Uri.decode(d.substring(head.length() + want.length() + 1))), 100);
    return true;
  }

  // ---- pictures

  private void pick(ValueCallback<Uri[]> done, WebChromeClient.FileChooserParams p) {
    if (picking != null) picking.onReceiveValue(null);
    picking = done;
    Intent choose = Intent.createChooser(p.createIntent(), null);
    try {
      photo = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values("photo-" + System.currentTimeMillis() + ".jpg", "image/jpeg"));
      Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
      camera.setClipData(ClipData.newRawUri("", photo));
      choose.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {camera});
    } catch (RuntimeException e) { photo = null; } // no camera choice then
    try { startActivityForResult(choose, FILES); } catch (ActivityNotFoundException e) { picking = null; done.onReceiveValue(null); }
  }

  private static ContentValues values(String name, String type) {
    ContentValues v = new ContentValues();
    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name); v.put(MediaStore.MediaColumns.MIME_TYPE, type);
    return v;
  }

  @Override protected void onActivityResult(int code, int result, Intent data) {
    if (code == PRINT) { answer(printing, result == RESULT_OK ? "ok" : "off"); return; }
    if (code != FILES || picking == null) return;
    Uri[] got = WebChromeClient.FileChooserParams.parseResult(result, data);
    boolean shot = result == RESULT_OK && (got == null || got.length == 0) && photo != null;
    if (shot) got = new Uri[] {photo};
    else if (photo != null) try { getContentResolver().delete(photo, null, null); } catch (RuntimeException e) { /* an empty entry stays */ }
    picking.onReceiveValue(got); picking = null; photo = null;
  }

  // ---- what the website can ask for

  private void answer(String id, String result) { web.evaluateJavascript("window.billingAnswer&&billingAnswer(" + JSONObject.quote(id) + "," + JSONObject.quote(result) + ")", null); }

  private final class Bridge {
    @JavascriptInterface public int version() { return VERSION; }

    /** {"name": …} of the chosen printer, or {}. */
    @JavascriptInterface public String printer() {
      SharedPreferences p = Printer.prefs(App.this);
      String name = p.getString("mac", "").isEmpty() ? p.getString("ip", "") : p.getString("name", "");
      try { return new JSONObject().put("name", name).put("wifi", p.getString("mac", "").isEmpty() && !name.isEmpty()).toString(); } catch (JSONException e) { return "{}"; }
    }

    @JavascriptInterface public void print(String id, String base64) {
      byte[] bill;
      try { bill = Base64.decode(base64, Base64.DEFAULT); } catch (IllegalArgumentException e) { return; }
      if (!ready()) { runOnUiThread(() -> { printing = id; Main.waiting = bill; startActivityForResult(new Intent(App.this, Main.class).putExtra("app", true), PRINT); }); return; }
      new Thread(() -> {
        Job.Result r = Printer.print(App.this, bill);
        runOnUiThread(() -> { if (!isDestroyed()) answer(id, r == Job.Result.SENT ? "ok" : r.name().toLowerCase()); });
      }).start();
    }

    /** The screen where the printer is chosen: Bluetooth or Wi-Fi. */
    @JavascriptInterface public void choosePrinter(String id) { runOnUiThread(() -> { printing = id; Main.waiting = null; startActivityForResult(new Intent(App.this, Main.class).putExtra("app", true), PRINT); }); }

    /** Keeps the file in Downloads and opens the share list. */
    @JavascriptInterface public boolean share(String name, String type, String base64) {
      try {
        Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values(name, type));
        if (u == null) return false;
        try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(Base64.decode(base64, Base64.DEFAULT)); }
        Intent send = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(name, u));
        runOnUiThread(() -> startActivity(Intent.createChooser(send, name)));
        return true;
      } catch (IOException | RuntimeException e) { return false; }
    }

    /** Android's own print screen: this page, or the given one. */
    @JavascriptInterface public void paper(String title, String html) {
      runOnUiThread(() -> {
        if (html.isEmpty()) { toPaper(web, title); return; }
        WebView w = new WebView(App.this);
        w.setWebViewClient(new WebViewClient() { @Override public void onPageFinished(WebView v, String url) { toPaper(v, title); } });
        w.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
      });
    }

    /** A number that proves the sign-in coming back from Chrome was started here. */
    @JavascriptInterface public String startLogin() { String n = UUID.randomUUID().toString(); Printer.prefs(App.this).edit().putString("login", n).apply(); return n; }

    @JavascriptInterface public void reload() { runOnUiThread(() -> { fromCache = false; web.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT); web.loadUrl(site); }); }
  }

  private void toPaper(WebView w, String title) { getSystemService(PrintManager.class).print(title, w.createPrintDocumentAdapter(title), new PrintAttributes.Builder().build()); }

  /** A printer is chosen and may be used. If not, the printer screen sorts it out. */
  private boolean ready() {
    SharedPreferences p = Printer.prefs(this);
    if (!p.getString("ip", "").isEmpty()) return true;
    return !p.getString("mac", "").isEmpty() && (Build.VERSION.SDK_INT < 31 || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED)
      && Printer.adapter(this) != null && Printer.adapter(this).isEnabled();
  }

  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
