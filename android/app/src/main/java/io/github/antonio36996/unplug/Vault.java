// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
package io.github.antonio36996.unplug;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.Locale;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Keeps the server settings encrypted with a key that never leaves the phone's keystore. */
final class Vault {
    private static final String KEY = "server";
    private static final int IV = 12;
    private final SharedPreferences prefs;

    Vault(Context context) {
        prefs = context.getSharedPreferences("vault", Context.MODE_PRIVATE);
    }

    /** The saved server, or null when there is none or it can no longer be read. */
    Server load() {
        String saved = prefs.getString(KEY, null);
        if (saved == null) return null;
        try {
            byte[] bytes = Base64.decode(saved, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, bytes, 0, IV));
            JSONObject json = new JSONObject(new String(cipher.doFinal(bytes, IV, bytes.length - IV), StandardCharsets.UTF_8));
            return new Server(json.getString("url"), json.getString("password"), json.getString("clientId"), json.getString("clientSecret"),
                    json.optString("deviceId").equals(deviceId()) ? json.getString("cookie") : "", // sign in again to introduce this phone
                    deviceId(), deviceName());
        } catch (Exception e) {
            return null;
        }
    }

    void save(Server server) throws Exception {
        String json = new JSONObject().put("url", server.url).put("password", server.password).put("clientId", server.clientId)
                .put("clientSecret", server.clientSecret).put("cookie", server.cookie).put("deviceId", server.deviceId).toString();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] secret = cipher.doFinal(json.getBytes(StandardCharsets.UTF_8));
        byte[] bytes = Arrays.copyOf(cipher.getIV(), IV + secret.length);
        System.arraycopy(secret, 0, bytes, IV, secret.length);
        prefs.edit().putString(KEY, Base64.encodeToString(bytes, Base64.NO_WRAP)).commit();
    }

    /** Random, made up once per installation, and only told to the server you connect. */
    synchronized String deviceId() {
        String id = prefs.getString("device", null);
        if (id == null) {
            id = UUID.randomUUID().toString();
            prefs.edit().putString("device", id).commit();
        }
        return id;
    }

    static String deviceName() {
        return Build.MODEL.toLowerCase(Locale.ROOT).startsWith(Build.MANUFACTURER.toLowerCase(Locale.ROOT)) ? Build.MODEL : Build.MANUFACTURER + " " + Build.MODEL;
    }

    void clear() {
        prefs.edit().remove(KEY).commit();
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey) store.getKey(KEY, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return generator.generateKey();
    }
}
