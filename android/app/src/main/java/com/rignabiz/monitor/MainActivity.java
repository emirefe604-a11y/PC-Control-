package com.rignabiz.monitor;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * RigNabız mobil istemcisi: PC'de çalışan panelin (örn. http://192.168.1.20:47832)
 * tam ekran WebView içinde açılmasını sağlar. Adres ilk açılışta sorulur ve saklanır.
 */
public class MainActivity extends Activity {
    private static final String PREFS = "rignabiz";
    private static final String KEY_URL = "server_url";
    private static final String KEY_MAC = "pc_mac";
    private static final String KEY_BROADCAST = "pc_broadcast";
    private static final Pattern MAC_RE = Pattern.compile("^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$");
    private static final Pattern IP_RE = Pattern.compile("^\\d{1,3}(\\.\\d{1,3}){3}$");
    private static final String CONNECT_PAGE = "file:///android_asset/connect.html";

    private WebView webView;
    private String serverUrl = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUserAgentString(settings.getUserAgentString() + " RigNabizApp/1.0");

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(view, request.getUrl());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && !request.getUrl().toString().startsWith("file:")) {
                    showConnectPage(true);
                }
            }
        });

        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        serverUrl = prefs.getString(KEY_URL, "");

        if (serverUrl.isEmpty()) {
            showConnectPage(false);
        } else {
            webView.loadUrl(serverUrl);
        }
        handleExternalIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleExternalIntent(intent);
    }

    /** Tarayıcıdan gelen rignabiz://wake: yalnızca telefonda KAYITLI PC'yi uyandırır (dışarıdan MAC kabul edilmez). */
    private void handleExternalIntent(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null || !"rignabiz".equals(data.getScheme()) || !"wake".equals(data.getHost())) return;
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String mac = prefs.getString(KEY_MAC, "");
        String bc = prefs.getString(KEY_BROADCAST, "");
        if (mac.isEmpty()) {
            // Kayıtlı MAC yoksa sayfadan gelen değer yalnızca ilk kayıt için kullanılır
            String q = data.getQueryParameter("mac");
            if (q != null && MAC_RE.matcher(q.trim()).matches()) {
                mac = q.trim();
                String qb = data.getQueryParameter("bc");
                if (qb != null && IP_RE.matcher(qb.trim()).matches()) bc = qb.trim();
            }
        }
        wakePc(mac, bc);
    }

    private boolean handleUrl(WebView view, Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();

        if ("rignabiz".equals(scheme)) {
            String action = uri.getHost() == null ? "" : uri.getHost();
            if ("connect".equals(action)) {
                // Yalnızca uygulamanın kendi bağlantı sayfasından adres kabul edilir
                String current = view.getUrl() == null ? "" : view.getUrl();
                String target = uri.getQueryParameter("url");
                if (current.startsWith(CONNECT_PAGE) && target != null
                        && (target.startsWith("http://") || target.startsWith("https://"))) {
                    serverUrl = target;
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_URL, target).apply();
                    view.loadUrl(target);
                }
            } else if ("change-server".equals(action)) {
                showConnectPage(false);
            } else if ("wake".equals(action)) {
                // PC kapalıyken panel çalışmaz; uyandırma paketi doğrudan telefondan gönderilir
                String current = view.getUrl() == null ? "" : view.getUrl();
                if (current.startsWith(CONNECT_PAGE) || (!serverUrl.isEmpty() && current.startsWith(serverUrl))) {
                    wakePc(uri.getQueryParameter("mac"), uri.getQueryParameter("bc"));
                }
            } else if ("save-mac".equals(action)) {
                // Bağlı olduğumuz panelden PC'nin MAC adresi saklanır (kapalıyken uyandırmak için)
                String current = view.getUrl() == null ? "" : view.getUrl();
                if (!serverUrl.isEmpty() && current.startsWith(serverUrl)) {
                    saveWakeTarget(uri.getQueryParameter("mac"), uri.getQueryParameter("bc"));
                }
            }
            return true;
        }

        if ("http".equals(scheme) || "https".equals(scheme) || "file".equals(scheme)) {
            return false;
        }

        // steam:// gibi diğer şemalar: telefonda ilgili uygulama varsa aç
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            // açacak uygulama yok
        }
        return true;
    }

    private void saveWakeTarget(String mac, String broadcast) {
        if (mac == null || !MAC_RE.matcher(mac.trim()).matches()) return;
        SharedPreferences.Editor ed = getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_MAC, mac.trim());
        if (broadcast != null && IP_RE.matcher(broadcast.trim()).matches()) {
            ed.putString(KEY_BROADCAST, broadcast.trim());
        }
        ed.apply();
    }

    private void wakePc(String mac, String broadcast) {
        if (mac == null || !MAC_RE.matcher(mac.trim()).matches()) {
            Toast.makeText(this, "Geçersiz MAC adresi (ör. AA:BB:CC:DD:EE:FF)", Toast.LENGTH_LONG).show();
            return;
        }
        final String macClean = mac.trim();
        final String bc = broadcast != null && IP_RE.matcher(broadcast.trim()).matches() ? broadcast.trim() : "";
        saveWakeTarget(macClean, bc);

        new Thread(() -> {
            boolean ok = false;
            try {
                String hex = macClean.replace(":", "").replace("-", "");
                byte[] macBytes = new byte[6];
                for (int i = 0; i < 6; i++) {
                    macBytes[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
                }
                byte[] packet = new byte[6 + 16 * 6];
                for (int i = 0; i < 6; i++) packet[i] = (byte) 0xFF;
                for (int i = 0; i < 16; i++) System.arraycopy(macBytes, 0, packet, 6 + i * 6, 6);

                Set<String> targets = new LinkedHashSet<>();
                if (!bc.isEmpty()) targets.add(bc);
                targets.add("255.255.255.255");

                try (DatagramSocket socket = new DatagramSocket()) {
                    socket.setBroadcast(true);
                    for (int round = 0; round < 3; round++) {
                        for (String target : targets) {
                            for (int port : new int[] {9, 7}) {
                                socket.send(new DatagramPacket(packet, packet.length, InetAddress.getByName(target), port));
                            }
                        }
                        Thread.sleep(150);
                    }
                    ok = true;
                }
            } catch (Exception ignored) {
                // ağ yok / izin yok
            }
            final boolean sent = ok;
            runOnUiThread(() -> Toast.makeText(this,
                    sent ? "Uyandırma paketi gönderildi. PC açılınca 1-2 dk sonra tekrar bağlanın."
                         : "Paket gönderilemedi. Telefonun PC ile aynı Wi-Fi'de olduğundan emin olun.",
                    Toast.LENGTH_LONG).show());
        }).start();
    }

    private void showConnectPage(boolean error) {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String url = CONNECT_PAGE + "?url=" + Uri.encode(serverUrl)
                + "&mac=" + Uri.encode(prefs.getString(KEY_MAC, ""))
                + "&bc=" + Uri.encode(prefs.getString(KEY_BROADCAST, ""))
                + (error ? "&error=1" : "");
        webView.loadUrl(url);
    }

    @Override
    public void onBackPressed() {
        String current = webView.getUrl() == null ? "" : webView.getUrl();
        if (webView.canGoBack() && !current.startsWith("file:")) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
