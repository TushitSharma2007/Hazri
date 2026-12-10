package app.hazri.staff;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.util.Collections;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;

/**
 * Fetches the Hazri site on Android 7.1 and older. Their built-in list of certificate
 * authorities predates the one that signs our site, so the web component refuses it. Here the
 * certificate is still fully checked (chain, dates and host name), against the phone's list
 * plus the four roots in res/raw. Files are kept on the phone, so the app also opens offline.
 */
final class SiteLoader {
    private static final int[] ROOTS = {
        R.raw.isrg_root_x1, R.raw.isrg_root_x2, R.raw.gts_root_r1, R.raw.gts_root_r4
    };
    private static final long KEEP_MS = 45L * 24 * 60 * 60 * 1000;

    private final Context context;
    private final File folder;
    private SSLSocketFactory sockets;

    SiteLoader(Context context) {
        this.context = context.getApplicationContext();
        this.folder = new File(this.context.getFilesDir(), "site");
        folder.mkdirs();
        File[] files = folder.listFiles();
        if (files != null) {
            for (File f : files) {
                if (System.currentTimeMillis() - f.lastModified() > KEEP_MS) f.delete();
            }
        }
    }

    /** Runs on a web component thread, never the main one. */
    WebResourceResponse load(Uri uri, boolean page) {
        String path = uri.getPath() == null ? "/" : uri.getPath();
        // Every screen is the same page; the address only matters inside it.
        if (page) path = "/";
        File saved = new File(folder, path.replaceAll("[^A-Za-z0-9._-]", "_"));
        boolean fixed = path.startsWith("/assets/"); // the name changes when the content does
        if (fixed && saved.exists()) {
            byte[] kept = read(saved);
            if (kept != null) {
                saved.setLastModified(System.currentTimeMillis());
                return answer(path, kept);
            }
        }
        byte[] fresh = fetch(path, page);
        if (fresh != null) {
            write(saved, fresh);
            return answer(path, fresh);
        }
        byte[] old = saved.exists() ? read(saved) : null;
        if (old != null) return answer(path, old);
        return new WebResourceResponse("text/plain", "utf-8", 503, "Offline",
            Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private byte[] fetch(String path, boolean page) {
        HttpsURLConnection http = null;
        try {
            http = (HttpsURLConnection) new URL(BuildConfig.APP_URL + path).openConnection();
            http.setSSLSocketFactory(sockets());
            http.setConnectTimeout(8000);
            http.setReadTimeout(15000);
            http.setInstanceFollowRedirects(false);
            if (http.getResponseCode() != 200) return null;
            // The host answers unknown addresses with the start page; never save that as a script.
            String type = http.getContentType();
            if (!page && type != null && type.startsWith("text/html")) return null;
            try (InputStream in = http.getInputStream()) {
                return readAll(in);
            }
        } catch (IOException | GeneralSecurityException e) {
            return null;
        } finally {
            if (http != null) http.disconnect();
        }
    }

    private synchronized SSLSocketFactory sockets() throws GeneralSecurityException, IOException {
        if (sockets != null) return sockets;
        KeyStore trusted = KeyStore.getInstance(KeyStore.getDefaultType());
        trusted.load(null, null);
        KeyStore phone = KeyStore.getInstance("AndroidCAStore");
        phone.load(null, null);
        for (String alias : Collections.list(phone.aliases())) {
            // Only what the phone shipped with, not certificates somebody added to it later.
            if (alias.startsWith("system:")) trusted.setCertificateEntry(alias, phone.getCertificate(alias));
        }
        CertificateFactory factory = CertificateFactory.getInstance("X.509");
        for (int id : ROOTS) {
            try (InputStream in = context.getResources().openRawResource(id)) {
                Certificate root = factory.generateCertificate(in);
                trusted.setCertificateEntry("hazri-" + id, root);
            }
        }
        TrustManagerFactory managers = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        managers.init(trusted);
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(null, managers.getTrustManagers(), null);
        sockets = tls.getSocketFactory();
        return sockets;
    }

    private static WebResourceResponse answer(String path, byte[] body) {
        return new WebResourceResponse(type(path), "utf-8", 200, "OK",
            Collections.<String, String>emptyMap(), new ByteArrayInputStream(body));
    }

    private static String type(String path) {
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        return "text/html";
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[16384];
        for (int n; (n = in.read(part)) > 0; ) out.write(part, 0, n);
        return out.toByteArray();
    }

    private static byte[] read(File file) {
        try (InputStream in = new FileInputStream(file)) {
            return readAll(in);
        } catch (IOException e) {
            return null;
        }
    }

    /** Written beside and renamed, so a phone that switches off midway keeps the old copy. */
    private static void write(File file, byte[] body) {
        File part = new File(file.getPath() + "." + Thread.currentThread().getId() + ".part");
        try (FileOutputStream out = new FileOutputStream(part)) {
            out.write(body);
            out.getFD().sync();
        } catch (IOException e) {
            part.delete();
            return;
        }
        if (!part.renameTo(file)) part.delete();
    }
}
