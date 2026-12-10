package app.hazri.staff;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Hazri in its own window. It needs no browser on the phone, so there is nothing to "open in
 * Chrome", no bookmark and no desktop mode, and the sign-in is stored inside the app.
 * Only the Hazri site is ever shown here; every other link opens outside.
 */
public class MainActivity extends Activity {
    /** The oldest web component the site was tested on (Android 9 as shipped). See apps/hazri/vite.config.ts. */
    private static final int OLDEST_ENGINE = 66;
    private static final int ASK_LOCATION = 1;
    private static final String ENGINE = "com.google.android.webview";
    private static final String CHROME = "com.android.chrome";

    private FrameLayout root;
    private WebView web;
    private View message;
    private boolean failed;
    private volatile boolean siteDown; // set when SiteLoader has neither internet nor a saved page
    private SiteLoader site;
    private String waitingOrigin;
    private GeolocationPermissions.Callback waitingCallback;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#F6F1E8"));
        setContentView(root);
        // Android 7.0 and older do not know the authority that signs our site's certificate.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) site = new SiteLoader(this);
        start(getIntent());
    }

    private void start(Intent intent) {
        try {
            web = new WebView(this);
        } catch (RuntimeException e) {
            // The system web component is missing, switched off, or being updated right now.
            showUpdate();
            return;
        }
        int engine = engineVersion(web.getSettings().getUserAgentString());
        if (engine > 0 && engine < OLDEST_ENGINE && !getResources().getBoolean(R.bool.debug_web)) {
            web.destroy();
            web = null;
            showUpdate();
            return;
        }
        setUp(web);
        root.addView(web, match());
        web.loadUrl(startUrl(intent));
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setUp(WebView view) {
        WebView.setWebContentsDebuggingEnabled(getResources().getBoolean(R.bool.debug_web));
        view.setBackgroundColor(Color.parseColor("#F6F1E8"));
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setUserAgentString(s.getUserAgentString() + " HazriApp/2");
        view.addJavascriptInterface(new PhoneStore(this), "HazriPhone");
        view.setWebViewClient(new Client());
        view.setWebChromeClient(new Chrome());
    }

    private String startUrl(Intent intent) {
        Uri link = intent == null ? null : intent.getData();
        return link != null && isOurs(link) ? link.toString() : BuildConfig.APP_URL + "/";
    }

    static boolean isOurs(Uri uri) {
        return "https".equals(uri.getScheme()) && BuildConfig.APP_HOST.equals(uri.getHost());
    }

    private static int engineVersion(String userAgent) {
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(userAgent == null ? "" : userAgent);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    // A join link opened while Hazri is already running.
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (web != null && intent.getData() != null && isOurs(intent.getData())) {
            web.loadUrl(intent.getData().toString());
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        if (web != null && failed) retry();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web != null && !failed && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    // ---- Location: asked once, only for the Hazri site ------------------------------------------

    private boolean hasLocation() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M
            || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != ASK_LOCATION || waitingCallback == null) return;
        waitingCallback.invoke(waitingOrigin, hasLocation(), false);
        waitingCallback = null;
    }

    private class Chrome extends WebChromeClient {
        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (!isOurs(Uri.parse(origin))) {
                callback.invoke(origin, false, false);
            } else if (hasLocation()) {
                callback.invoke(origin, true, false);
            } else {
                waitingOrigin = origin;
                waitingCallback = callback;
                requestPermissions(new String[] {
                    Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION
                }, ASK_LOCATION);
            }
        }
    }

    // ---- Pages ----------------------------------------------------------------------------------

    private class Client extends WebViewClient {
        @Override
        @SuppressWarnings("deprecation") // the newer form does not exist on Android 5 and 6
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            Uri uri = Uri.parse(url);
            if (isOurs(uri)) return false;
            String scheme = uri.getScheme();
            if ("https".equals(scheme) || "tel".equals(scheme) || "mailto".equals(scheme) || "whatsapp".equals(scheme)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException e) {
                    // Nothing on this phone opens it; stay where we are.
                }
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (site == null || !isOurs(request.getUrl()) || !"GET".equals(request.getMethod())) return null;
            WebResourceResponse answer = site.load(request.getUrl(), request.isForMainFrame());
            if (request.isForMainFrame()) siteDown = answer.getStatusCode() == 503;
            return answer;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap icon) {
            failed = false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (siteDown) showOffline();
            else if (!failed) clearMessage();
        }

        // Called on every Android version for the page itself (not for pictures and scripts).
        @Override
        @SuppressWarnings("deprecation")
        public void onReceivedError(WebView view, int code, String description, String url) {
            showOffline();
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) showOffline();
        }

        // Low memory: Android may stop the page's process. Start it again instead of crashing.
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            root.removeView(view);
            view.destroy();
            web = null;
            start(null);
            return true;
        }
    }

    private void retry() {
        String url = web.getUrl();
        boolean ours = url != null && isOurs(Uri.parse(url));
        web.loadUrl(ours ? url : BuildConfig.APP_URL + "/");
    }

    // ---- Messages -------------------------------------------------------------------------------

    private void showOffline() {
        failed = true;
        show(getString(R.string.offline_title), getString(R.string.offline_text), getString(R.string.try_again),
            new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (web != null) retry();
                }
            });
    }

    private void showUpdate() {
        show(getString(R.string.update_title), getString(R.string.update_text), getString(R.string.update_button),
            new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    openStore();
                }
            });
    }

    /** Android 7 to 9 use Chrome as the web component; the others use Android System WebView. */
    private void openStore() {
        boolean chrome = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && Build.VERSION.SDK_INT <= Build.VERSION_CODES.P;
        String id = chrome ? CHROME : ENGINE;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id)));
        } catch (ActivityNotFoundException e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + id)));
            } catch (ActivityNotFoundException none) {
                // No store and no browser: the text on the screen says what to do.
            }
        }
    }

    private void clearMessage() {
        if (message != null) root.removeView(message);
        message = null;
    }

    private void show(String title, String text, String button, View.OnClickListener action) {
        clearMessage();
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(pad, pad, pad, pad);
        box.setBackgroundColor(Color.parseColor("#F6F1E8"));
        box.setClickable(true);
        box.addView(label(title, 22, "#1F1A17"));
        TextView body = label(text, 17, "#5C5148");
        body.setPadding(0, pad / 2, 0, pad);
        box.addView(body);
        Button go = new Button(this);
        go.setText(button);
        go.setAllCaps(false);
        go.setTextSize(18);
        go.setTextColor(Color.WHITE);
        go.setBackgroundColor(Color.parseColor("#1F1A17"));
        go.setOnClickListener(action);
        box.addView(go, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, pad * 7 / 3));
        message = box;
        root.addView(box, match());
    }

    private TextView label(String text, int size, String color) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(Color.parseColor(color));
        view.setGravity(Gravity.CENTER);
        return view;
    }

    private static FrameLayout.LayoutParams match() {
        return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }
}
