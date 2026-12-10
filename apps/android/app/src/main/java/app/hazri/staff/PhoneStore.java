package app.hazri.staff;

import android.annotation.SuppressLint;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

/**
 * The sign-in and the phone's registration, kept in the app's private storage. The page's own
 * storage is written a few seconds late, so swiping the app away could lose a new sign-in;
 * this is on disk before the page continues. Used by packages/db/src/storage.ts.
 */
final class PhoneStore {
    private final Context context;
    private final SharedPreferences store;

    PhoneStore(Context context) {
        this.context = context.getApplicationContext();
        this.store = this.context.getSharedPreferences("hazri", Context.MODE_PRIVATE);
    }

    @JavascriptInterface
    public String getItem(String key) {
        return store.getString(key, null);
    }

    @JavascriptInterface
    @SuppressLint("ApplySharedPref") // commit, not apply: it must be on disk when this returns
    public void setItem(String key, String value) {
        store.edit().putString(key, value).commit();
    }

    @JavascriptInterface
    @SuppressLint("ApplySharedPref")
    public void removeItem(String key) {
        store.edit().remove(key).commit();
    }

    @JavascriptInterface
    public void copy(String text) {
        ClipboardManager clipboard = (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("Hazri", text));
    }
}
