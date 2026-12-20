package app.timemanger.android;

import android.os.Bundle;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugins must be registered before super.onCreate().
        // Saved state means Android killed the app in the background and is bringing it back: reopen the last screen.
        AppStatePlugin.setRestoredFromKill(savedInstanceState != null);
        registerPlugin(AppStatePlugin.class);
        registerPlugin(PythonCorePlugin.class);
        registerPlugin(NotificationCapturePlugin.class);
        registerPlugin(LocalRemindersPlugin.class);
        registerPlugin(FileSavePlugin.class);
        registerPlugin(AiProbePlugin.class);
        registerLocalAiIfBuilt();
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Laptop builds: when the laptop cannot be reached, show a plain page that says what to check and comes back by
        // itself, instead of Android's raw "Webpage not available" (docs/phone/pre-install-qa.md).
        final String serverUrl = getBridge() != null ? getBridge().getServerUrl() : null;
        if (serverUrl != null) {
            getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request.isForMainFrame()) {
                        String html = OfflinePage.INSTANCE.html(serverUrl, java.util.Locale.getDefault().getLanguage());
                        view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
                        return;
                    }
                    super.onReceivedError(view, request, error);
                }
            });
        }

        // Android Back first closes an open dialog or menu (like Escape, so nothing typed is lost to a page change),
        // then goes back one screen inside the app; on the first screen it leaves the app as usual.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web == null) {
                    leaveApp();
                    return;
                }
                web.evaluateJavascript(CLOSE_TOP_LAYER_JS, closed -> {
                    if ("true".equals(closed)) return;
                    if (web.canGoBack()) web.goBack();
                    else leaveApp();
                });
            }

            private void leaveApp() {
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }

    /**
     * Closes the top layer of the web app, if any, and answers true. Open menus and popovers (Radix) close on Escape;
     * a modal dialog element gets a cancel event, which the app's Dialog turns into its own close (packages/ui dialog.tsx).
     */
    static final String CLOSE_TOP_LAYER_JS =
        "(function(){"
            + "if(document.querySelector('[role=menu][data-state=open],[role=listbox][data-state=open],[data-radix-popper-content-wrapper]')){"
            + "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',keyCode:27,bubbles:true,cancelable:true}));"
            + "return true;}"
            + "var d=document.querySelectorAll('dialog[open]');"
            + "if(d.length){var t=d[d.length-1];if(t.dispatchEvent(new Event('cancel',{cancelable:true})))t.close();return true;}"
            + "return false;})()";

    /** The on-device ASTA prototype is only in builds made with -PtmLocalAi=true (ASTA is on hold for the phone version). */
    @SuppressWarnings("unchecked")
    private void registerLocalAiIfBuilt() {
        try {
            registerPlugin((Class<? extends Plugin>) Class.forName("app.timemanger.android.LocalAiPlugin"));
        } catch (ClassNotFoundException ignored) {
            // Not in this build.
        }
    }
}
