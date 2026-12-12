package app.timemanger.android;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugins must be registered before super.onCreate().
        registerPlugin(PythonCorePlugin.class);
        registerPlugin(NotificationCapturePlugin.class);
        registerPlugin(LocalRemindersPlugin.class);
        registerPlugin(FileSavePlugin.class);
        registerPlugin(AiProbePlugin.class);
        registerPlugin(LocalAiPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Android Back goes back one screen inside the app; on the first screen it leaves the app as usual.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web != null && web.canGoBack()) {
                    web.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
    }
}
