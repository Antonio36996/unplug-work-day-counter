// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
package io.github.antonio36996.unplug;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Talks to an Unplug server, optionally through Cloudflare Access. Plain Java on purpose, so it can
 * be tested without a phone.
 */
final class Server {
    static final class Failure extends Exception {
        /** @param code a translation key of the web interface */
        Failure(String code) { super(code); }
    }

    static final class Reply {
        /** 0 when there was no answer; then the body is a translation key. */
        final int status;
        final String body;
        Reply(int status, String body) { this.status = status; this.body = body; }
    }

    private static final int TIMEOUT = 10_000;
    private static final int MAX_BODY = 4 * 1024 * 1024;

    final String url;
    final String password;
    final String clientId;
    final String clientSecret;
    /** The session from the last sign-in, or empty. */
    String cookie;
    /** How the server tells this phone from the others. */
    final String deviceId;
    final String deviceName;
    /** Somebody has just typed the password, so a phone removed from the server is welcome again. */
    boolean link;

    Server(String url, String password, String clientId, String clientSecret, String cookie, String deviceId, String deviceName) {
        this.url = url;
        this.password = password;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.cookie = cookie;
        this.deviceId = deviceId;
        this.deviceName = deviceName;
    }

    /** Clean up what was typed: only the origin is kept, and https is assumed. */
    static String origin(String typed) throws Failure {
        String text = typed.trim();
        if (!text.contains("://")) text = "https://" + text;
        URI uri;
        try {
            uri = new URI(text);
        } catch (java.net.URISyntaxException e) {
            throw new Failure("err.url");
        }
        String scheme = String.valueOf(uri.getScheme()).toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        if (host == null || uri.getUserInfo() != null || !(scheme.equals("https") || scheme.equals("http"))) throw new Failure("err.url");
        host = host.toLowerCase(Locale.ROOT);
        if (scheme.equals("http") && !isPrivate(host)) throw new Failure("err.https");
        return scheme + "://" + host + (uri.getPort() < 0 ? "" : ":" + uri.getPort());
    }

    /** Addresses that never leave a home network or a VPN, where plain HTTP is tolerable. */
    static boolean isPrivate(String host) {
        if (host.equals("localhost") || host.endsWith(".local") || host.endsWith(".lan") || host.endsWith(".home.arpa")) return true;
        if (!host.matches("\\d{1,3}(\\.\\d{1,3}){3}")) return false;
        String[] parts = host.split("\\.");
        int a = Integer.parseInt(parts[0]);
        int b = Integer.parseInt(parts[1]);
        return a == 10 || a == 127 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b < 32) || (a == 100 && b >= 64 && b < 128);
    }

    /** POST /api/sync, signing in first when there is no session or it has ended. */
    Reply sync(String body) {
        try {
            if (cookie.isEmpty()) {
                Reply login = login();
                if (login.status != 200) return login;
            }
            Reply reply = post("/api/sync", body);
            if (reply.status != 401 || !reply.body.contains("\"err.session\"")) return reply;
            Reply login = login();
            return login.status == 200 ? post("/api/sync", body) : login;
        } catch (IOException | RuntimeException e) {
            return new Reply(0, "err.network");
        }
    }

    /** Leave the server's list of phones. If it cannot be reached, it can still be removed there. */
    void goodbye() {
        try {
            if (!cookie.isEmpty()) post("/api/logout", "{}");
        } catch (IOException | RuntimeException e) { /* nothing to do */ }
    }

    private Reply login() throws IOException {
        cookie = "";
        Reply reply = post("/api/login", "{\"password\":" + quote(password)
                + ",\"device\":{\"id\":" + quote(deviceId) + ",\"name\":" + quote(deviceName) + "},\"link\":" + link + "}");
        if (reply.status == 200) link = false;
        // anything else that answers 200 without a session is not an Unplug server
        return reply.status == 200 && cookie.isEmpty() ? new Reply(404, "") : reply;
    }

    private Reply post(String path, String body) throws IOException {
        HttpURLConnection http = (HttpURLConnection) URI.create(url + path).toURL().openConnection();
        try {
            http.setConnectTimeout(TIMEOUT);
            http.setReadTimeout(TIMEOUT);
            http.setInstanceFollowRedirects(false); // Access redirects to its login page; never send secrets there
            http.setUseCaches(false);
            http.setRequestMethod("POST");
            http.setDoOutput(true);
            http.setRequestProperty("Content-Type", "application/json");
            http.setRequestProperty("Accept", "application/json");
            http.setRequestProperty("User-Agent", "Unplug-Android");
            if (!clientId.isEmpty()) {
                http.setRequestProperty("CF-Access-Client-Id", clientId);
                http.setRequestProperty("CF-Access-Client-Secret", clientSecret);
            }
            if (!cookie.isEmpty()) http.setRequestProperty("Cookie", cookie);
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            http.getOutputStream().write(bytes); // buffered: in streaming mode a 401 loses its body
            int status = http.getResponseCode();
            for (Map.Entry<String, List<String>> header : http.getHeaderFields().entrySet()) {
                if (!"Set-Cookie".equalsIgnoreCase(header.getKey())) continue;
                for (String value : header.getValue()) if (value.startsWith("unplug_session=")) cookie = value.split(";", 2)[0];
            }
            InputStream in = status >= 400 ? http.getErrorStream() : http.getInputStream();
            return new Reply(status, in == null ? "" : read(in));
        } finally {
            http.disconnect();
        }
    }

    private static String read(InputStream in) throws IOException {
        try (InputStream source = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            for (int n; (n = source.read(buffer)) > 0; ) {
                out.write(buffer, 0, n);
                if (out.size() > MAX_BODY) throw new IOException("too big");
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    static String quote(String text) {
        StringBuilder out = new StringBuilder("\"");
        for (char c : text.toCharArray()) {
            if (c == '"' || c == '\\') out.append('\\').append(c);
            else if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
            else out.append(c);
        }
        return out.append('"').toString();
    }
}
