package app.kanta.karaoke;

import android.Manifest;
import android.app.Activity;
import android.app.UiModeManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;

// Kanta's window: a full-size web view that shows the same app as on Windows.
public final class MainActivity extends Activity {
    private static final int FILES = 1, MICROPHONE = 2, OLDEST_WEBVIEW = 97;
    private static Server server; // lives as long as the app, also when the window is made again
    private FrameLayout frame;
    private WebView web;
    private View fullScreen;
    private WebChromeClient.CustomViewCallback fullScreenDone;
    private ValueCallback<Uri[]> chosen;
    private PermissionRequest microphone;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        frame = new FrameLayout(this);
        setContentView(frame);
        UiModeManager mode = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        boolean tv = mode.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION || getIntent().hasCategory(Intent.CATEGORY_LEANBACK_LAUNCHER);
        try { if (server == null) server = new Server(getApplicationContext().getAssets(), getCacheDir(), getFilesDir(), tv); }
        catch (IOException e) { explain("Another app is using port " + Server.APP_PORT + ", which Kantahanan needs. Restart this device, then try again."); return; }
        try { web = new WebView(this); }
        catch (RuntimeException e) { explain("Kantahanan needs Android System WebView. Install or enable it in the Play Store, then open Kantahanan again."); return; }
        if (version() < OLDEST_WEBVIEW) { explain("Android System WebView is too old for Kantahanan. Update it in the Play Store, then open Kantahanan again."); return; }
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // the queue starts songs by itself
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setBackgroundColor(getColor(R.color.night));
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Extras());
        frame.addView(web);
        web.requestFocus();
        CookieManager.getInstance().setCookie(Server.HOME, "kanta=" + server.secret + "; HttpOnly; SameSite=Strict", ok -> { if (web != null) web.loadUrl(Server.HOME); });
    }

    private int version() {
        PackageInfo p = Build.VERSION.SDK_INT >= 26 ? WebView.getCurrentWebViewPackage() : null;
        String name = p != null ? p.versionName : web.getSettings().getUserAgentString().replaceFirst(".*Chrome/", "");
        try { return Integer.parseInt(name.split("\\.")[0]); } catch (NumberFormatException e) { return OLDEST_WEBVIEW; }
    }

    private void explain(String text) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextSize(20);
        t.setPadding(60, 60, 60, 60);
        frame.addView(t);
    }

    private final class Pages extends WebViewClient {
        // Kanta's own page stays here. Links to YouTube open in the YouTube app or the browser.
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {
            Uri to = r.getUrl();
            if (!r.isForMainFrame() || to.toString().startsWith(Server.HOME)) return false;
            if ("https".equals(to.getScheme()) || "http".equals(to.getScheme()))
                try { startActivity(new Intent(Intent.ACTION_VIEW, to)); }
                catch (ActivityNotFoundException e) { Toast.makeText(MainActivity.this, "No app on this device can open that link.", Toast.LENGTH_LONG).show(); }
            return true;
        }
        // Android may stop the page when memory runs out. Open it again instead of closing the app.
        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == web) { closeWeb(); recreate(); }
            return true;
        }
    }

    private final class Extras extends WebChromeClient {
        @Override public void onShowCustomView(View view, CustomViewCallback done) {
            if (fullScreen != null) { done.onCustomViewHidden(); return; }
            fullScreen = view;
            fullScreenDone = done;
            frame.addView(view);
            frame.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
        @Override public void onHideCustomView() {
            if (fullScreen == null) return;
            frame.removeView(fullScreen);
            fullScreen = null;
            frame.setSystemUiVisibility(0);
            fullScreenDone.onCustomViewHidden();
            web.requestFocus();
        }
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> done, FileChooserParams params) {
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*") // lyrics files have no type of their own
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            chosen = done;
            try { startActivityForResult(pick, FILES); }
            catch (ActivityNotFoundException e) {
                chosen = null;
                Toast.makeText(MainActivity.this, "This device has no app for choosing files.", Toast.LENGTH_LONG).show();
                return false;
            }
            return true;
        }
        // Only Kanta's own page may listen, and only to the microphone.
        @Override public void onPermissionRequest(PermissionRequest r) {
            boolean ours = r.getOrigin().toString().startsWith(Server.HOME.substring(0, Server.HOME.length() - 1));
            if (!ours || r.getResources().length != 1 || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0])) { r.deny(); return; }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
            microphone = r;
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MICROPHONE);
        }
        @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (microphone == r) microphone = null; }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request != FILES || chosen == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                files = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) files = new Uri[] { data.getData() };
        }
        chosen.onReceiveValue(files);
        chosen = null;
    }

    @Override public void onRequestPermissionsResult(int request, String[] names, int[] answers) {
        if (request != MICROPHONE || microphone == null) return;
        if (answers.length > 0 && answers[0] == PackageManager.PERMISSION_GRANTED) microphone.grant(microphone.getResources()); else microphone.deny();
        microphone = null;
    }

    // The page closes a dialog or the stage first. With nothing left to close, Back leaves Kanta.
    @Override public void onBackPressed() {
        if (web == null) super.onBackPressed();
        else if (fullScreen != null) web.evaluateJavascript("document.exitFullscreen()", null);
        else web.evaluateJavascript("goBack()", done -> { if (!"true".equals(done)) { leave(); moveTaskToBack(true); } });
    }

    // Leaving Kanta pauses the song and turns the microphone off. Android can report onStop late, so Home and Back do this at once.
    private void leave() { if (web != null && chosen == null && microphone == null) web.evaluateJavascript("leaveApp()", null); }
    @Override protected void onUserLeaveHint() { super.onUserLeaveHint(); leave(); }
    @Override protected void onStop() { super.onStop(); leave(); }

    private void closeWeb() {
        frame.removeAllViews();
        fullScreen = null;
        WebView old = web;
        web = null;
        if (old != null) old.destroy();
    }
    @Override protected void onDestroy() { closeWeb(); super.onDestroy(); }
}
