// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
package io.github.antonio36996.unplug;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.AtomicFile;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Shows the same interface as the web version, from inside the app, and lends it what a page cannot do. */
public final class MainActivity extends Activity {
    /** Answered from the assets; no request to it ever reaches the network. */
    private static final String HOST = "localhost";
    private static final String CSP = "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
    private static final int PICK_FILE = 1;
    private static final int SAVE_FILE = 2;

    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private WebView web;
    private Vault vault;
    private AtomicFile stateFile;
    private volatile Server server;
    private volatile Server candidate;
    private ValueCallback<Uri[]> picking;
    private int savingId;
    private AtomicFile savingFile; // on disk, because Android may end the app while the file picker is open
    private String look; // auto, light, dark or oled, as chosen in the page

    @Override
    protected void onCreate(Bundle saved) {
        look = Widget.preferences(this).getString("look", "auto");
        setTheme(isDark() ? R.style.Dark : R.style.Light);
        super.onCreate(saved);
        vault = new Vault(this);
        server = vault.load();
        stateFile = new AtomicFile(new File(getFilesDir(), "state.json"));
        savingFile = new AtomicFile(new File(getFilesDir(), "saving.json"));

        web = new WebView(this);
        web.setDefaultFocusHighlightEnabled(false);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setTextZoom(100);
        web.setWebViewClient(new Assets());
        web.setWebChromeClient(new Dialogs());
        web.addJavascriptInterface(new Bridge(), "UnplugAndroid");
        setContentView(web);
        paint();
        web.loadUrl("https://" + HOST + "/");
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.evaluateJavascript("window.unplugResume && unplugResume()", null);
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        network.shutdown();
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(d => d ? (d.close(''), true) : false)(document.querySelector('dialog[open]'))", closed -> {
            if ("true".equals(closed)) return;
            if (web.canGoBack()) web.goBack();
            else finish();
        });
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        paint();
        Widget.refresh(this);
        web.evaluateJavascript("window.unplugNight && unplugNight(" + isNight() + ")", null);
    }

    private boolean isNight() {
        return Widget.isNight(this);
    }

    private boolean isDark() {
        return look.equals("auto") ? isNight() : !look.equals("light");
    }

    /** Everything around the page: system bars, background, and the dialogs opened from now on. */
    private void paint() {
        boolean dark = isDark();
        int rack = getColor(look.equals("oled") ? R.color.rack_oled : dark ? R.color.rack_dark : R.color.rack);
        setTheme(dark ? R.style.Dark : R.style.Light);
        web.setBackgroundColor(rack);
        getWindow().setBackgroundDrawable(new ColorDrawable(rack));
        getWindow().setStatusBarColor(rack);
        getWindow().setNavigationBarColor(dark ? rack : getColor(R.color.panel));
        getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
    }

    private void reply(int id, int status, String body) {
        runOnUiThread(() -> {
            if (!isDestroyed()) web.evaluateJavascript("unplugReply(" + id + "," + status + "," + JSONObject.quote(body) + ")", null);
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == PICK_FILE && picking != null) {
            picking.onReceiveValue(uri == null ? null : new Uri[] {uri});
            picking = null;
        } else if (request == SAVE_FILE) {
            if (uri == null || save(uri)) reply(savingId, 200, "{}"); // null: cancelled
            else if (savingId != 0) reply(savingId, 0, "err.file");
            else Toast.makeText(this, R.string.save_failed, Toast.LENGTH_LONG).show(); // a new page, which asked for nothing
            savingId = 0;
            savingFile.delete();
        }
    }

    /** Never leaves an empty file behind that looks like a backup. */
    private boolean save(Uri uri) {
        try {
            byte[] text = savingFile.readFully();
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                out.write(text);
            }
            return true;
        } catch (IOException | RuntimeException e) {
            try {
                DocumentsContract.deleteDocument(getContentResolver(), uri);
            } catch (IOException | RuntimeException ignored) {
                // some places do not let us delete
            }
            return false;
        }
    }

    private static void write(AtomicFile file, String text) throws IOException {
        FileOutputStream out = file.startWrite();
        try {
            out.write(text.getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException e) {
            file.failWrite(out);
            throw e;
        }
    }

    /** What the page can ask for. Called on a WebView thread. */
    private final class Bridge {
        @JavascriptInterface
        public String load() {
            try {
                return new String(stateFile.readFully(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                return "";
            }
        }

        @JavascriptInterface
        public void save(String json) throws IOException {
            write(stateFile, json);
        }

        @JavascriptInterface
        public void widgets(String json) throws IOException {
            Widget.save(MainActivity.this, json);
        }

        @JavascriptInterface
        public boolean night() {
            return isNight();
        }

        @JavascriptInterface
        public void look(String choice) {
            runOnUiThread(() -> {
                if (choice.equals(look)) return;
                look = choice;
                Widget.preferences(MainActivity.this).edit().putString("look", choice).apply();
                paint();
                Widget.refresh(MainActivity.this);
            });
        }

        @JavascriptInterface
        public String server() throws JSONException {
            Server s = server;
            return s == null ? "" : new JSONObject().put("url", s.url).put("clientId", s.clientId).toString();
        }

        @JavascriptInterface
        public void sync(int id, String body) {
            network.execute(() -> {
                Server s = server;
                if (s == null) {
                    reply(id, 0, "err.network");
                    return;
                }
                String session = s.cookie;
                Server.Reply answer = s.sync(body);
                if (!s.cookie.equals(session) && s == server) store(s);
                reply(id, answer.status, answer.body);
            });
        }

        @JavascriptInterface
        public void tryServer(int id, String url, String password, String clientId, String clientSecret) {
            network.execute(() -> {
                try {
                    String origin = Server.origin(url);
                    Server old = server;
                    boolean same = old != null && old.url.equals(origin); // saved secrets are never sent to another address
                    if (password.isEmpty() && !same) throw new Server.Failure("err.password");
                    String access = clientId.trim();
                    String secret = access.isEmpty() ? "" : clientSecret.trim();
                    if (!access.isEmpty() && secret.isEmpty() && same) secret = old.clientSecret;
                    if (access.isEmpty() != secret.isEmpty() || !printable(access + secret)) throw new Server.Failure("err.access");
                    Server next = new Server(origin, password.isEmpty() ? old.password : password, access, secret, "",
                            vault.deviceId(), Vault.deviceName());
                    next.link = !password.isEmpty();
                    Server.Reply answer = next.sync("{}");
                    if (answer.status != 200) {
                        reply(id, answer.status, answer.body);
                        return;
                    }
                    candidate = next;
                    reply(id, 200, new JSONObject(answer.body).put("url", origin).toString());
                } catch (Server.Failure e) {
                    reply(id, 0, e.getMessage());
                } catch (JSONException e) {
                    reply(id, 404, "");
                }
            });
        }

        @JavascriptInterface
        public void keepServer() {
            server = candidate;
            store(server);
        }

        /** The connection worked, but in the end it is not wanted. */
        @JavascriptInterface
        public void dropServer() {
            Server unwanted = candidate;
            candidate = null;
            if (unwanted != null) network.execute(unwanted::goodbye);
        }

        @JavascriptInterface
        public void forgetServer() {
            Server old = server;
            server = null;
            candidate = null;
            vault.clear();
            if (old != null) network.execute(old::goodbye);
        }

        @JavascriptInterface
        public void saveFile(int id, String name, String text) {
            runOnUiThread(() -> {
                savingId = id;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                try {
                    write(savingFile, text);
                    startActivityForResult(intent, SAVE_FILE);
                } catch (IOException | ActivityNotFoundException e) {
                    savingFile.delete();
                    reply(id, 0, "err.file");
                }
            });
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Unplug", text)));
        }

        /** If the keystore fails, the server works until the app closes and then has to be typed again. */
        private void store(Server s) {
            try {
                vault.save(s);
            } catch (Exception e) {
                android.util.Log.w("Unplug", "Could not save the server", e);
            }
        }

        private boolean printable(String text) {
            return text.chars().allMatch(c -> c > 0x20 && c < 0x7f);
        }
    }

    private final class Assets extends WebViewClient {
        private final Map<String, String> types = new HashMap<>();

        Assets() {
            types.put("html", "text/html");
            types.put("css", "text/css");
            types.put("js", "text/javascript");
            types.put("svg", "image/svg+xml");
            types.put("png", "image/png");
            types.put("ttf", "font/ttf");
            types.put("webmanifest", "application/manifest+json");
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if ("data".equals(uri.getScheme()) || "blob".equals(uri.getScheme())) return null;
            String path = uri.getPath();
            if (path == null || path.equals("/")) path = "/index.html";
            String type = types.get(path.substring(path.lastIndexOf('.') + 1));
            if (HOST.equals(uri.getHost()) && type != null) {
                try {
                    return answer(200, "OK", type, getAssets().open(path.substring(1)));
                } catch (IOException e) { /* not found, below */ }
            }
            return answer(404, "Not Found", "text/plain", new ByteArrayInputStream(new byte[0]));
        }

        private WebResourceResponse answer(int status, String reason, String type, InputStream body) {
            Map<String, String> headers = new HashMap<>();
            headers.put("Content-Security-Policy", CSP);
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, status, reason, headers, body);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (HOST.equals(uri.getHost())) return false;
            if (request.hasGesture() && "https".equals(uri.getScheme())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException e) { /* no browser */ }
            }
            return true;
        }
    }

    private final class Dialogs extends WebChromeClient {
        @Override
        public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            new AlertDialog.Builder(MainActivity.this).setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                    .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel()).show();
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = callback;
            try {
                // any type: many file managers do not know what a .csv or a .json is
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_FILE);
            } catch (ActivityNotFoundException e) {
                picking = null;
                return false;
            }
            return true;
        }
    }
}
