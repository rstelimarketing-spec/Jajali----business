package com.jajali.business;

import android.Manifest;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.core.app.ActivityCompat;

import com.getcapacitor.BridgeActivity;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private NativeBridge nb;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        List<String> perms = new ArrayList<>();
        perms.add(Manifest.permission.CALL_PHONE);
        perms.add(Manifest.permission.READ_CALL_LOG);
        perms.add(Manifest.permission.READ_PHONE_STATE);
        perms.add(Manifest.permission.READ_CONTACTS);
        if (Build.VERSION.SDK_INT >= 33) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        ActivityCompat.requestPermissions(this, perms.toArray(new String[0]), 1);

        final WebView w = getBridge().getWebView();
        nb = new NativeBridge(this, w);
        w.addJavascriptInterface(nb, "Native");
        w.post(() -> w.reload());
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 11 && nb != null) {
            nb.resumePending();
        }
    }

    @Override
    public void onDestroy() {
        if (nb != null) {
            nb.destroy();
        }
        super.onDestroy();
    }
}
