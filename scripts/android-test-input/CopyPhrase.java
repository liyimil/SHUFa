package local.moxi.testinput;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;

// Fixed public fixtures only. This activity is never packaged with the app.
public final class CopyPhrase extends Activity {
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (!focused || isFinishing()) return;
        String fixture = getIntent().getBooleanExtra("rare", false) ? "𠮷" : "山，水 山 書";
        getSystemService(ClipboardManager.class).setPrimaryClip(
            ClipData.newPlainText("test phrase", fixture));
        finish();
    }
}
