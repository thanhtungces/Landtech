package com.tunglandtech.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String APP_URL = "https://" + APP_HOST + "/index.html";
    private static final String EXT_PREFIX = "/__ext__/";
    private static final int REQ_FILE = 1001;
    private static final int REQ_LOC = 1002;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private Uri pendingExternalUri;
    private String pendingExternalName;
    private long lastBackPress = 0;

    // Chunked save state
    private OutputStream chunkOut;
    private Uri chunkUri;
    private String chunkName;
    private String chunkMime;
    private Uri lastSavedUri;
    private String lastSavedMime;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    String path = uri.getPath();
                    if (path == null || path.isEmpty() || "/".equals(path)) {
                        path = "/index.html";
                    }
                    if (path.startsWith(EXT_PREFIX) && pendingExternalUri != null) {
                        try {
                            InputStream is = getContentResolver().openInputStream(pendingExternalUri);
                            if (is != null) {
                                return new WebResourceResponse("application/octet-stream", null, is);
                            }
                        } catch (Exception ignored) { }
                    }
                    String assetPath = "www" + path;
                    try {
                        InputStream is = getAssets().open(assetPath);
                        String mime = guessMime(path);
                        String enc = mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript") || mime.contains("xml") ? "UTF-8" : null;
                        Map<String, String> headers = new HashMap<>();
                        headers.put("Access-Control-Allow-Origin", "*");
                        headers.put("Cache-Control", path.startsWith("/data/") ? "no-cache" : "public, max-age=3600");
                        return new WebResourceResponse(mime, enc, 200, "OK", headers, is);
                    } catch (IOException e) {
                        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null,
                                new ByteArrayInputStream("Not Found".getBytes()));
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                if (APP_HOST.equalsIgnoreCase(uri.getHost())) return false;
                openExternalUrl(uri.toString());
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                deliverPendingExternalFile();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = cb;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(Intent.createChooser(intent, "Chọn file bản đồ"), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    requestPermissions(new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                    }, REQ_LOC);
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView.HitTestResult hit = view.getHitTestResult();
                if (hit != null && hit.getExtra() != null) {
                    openExternalUrl(hit.getExtra());
                    return false;
                }
                WebView temp = new WebView(MainActivity.this);
                temp.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                        if (req.getUrl() != null) openExternalUrl(req.getUrl().toString());
                        v.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(temp);
                resultMsg.sendToTarget();
                return true;
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                return super.onConsoleMessage(cm);
            }
        });

        handleIncomingIntent(getIntent());
        webView.loadUrl(APP_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
        deliverPendingExternalFile();
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
            pendingExternalUri = intent.getData();
            pendingExternalName = queryDisplayName(pendingExternalUri);
        }
    }

    private void deliverPendingExternalFile() {
        if (pendingExternalUri == null || webView == null) return;
        final String name = pendingExternalName != null ? pendingExternalName : "file.dat";
        final String safeName = name.replace("\\", "\\\\").replace("'", "\\'");
        final String extUrl = "https://" + APP_HOST + EXT_PREFIX + Uri.encode(name);
        webView.post(() -> webView.evaluateJavascript(
                "if(window.openExternalFile){window.openExternalFile('" + safeName + "','" + extUrl + "');}", null));
    }

    private String queryDisplayName(Uri uri) {
        String name = null;
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) name = c.getString(0);
        } catch (Exception ignored) { }
        if (name == null) {
            String last = uri.getLastPathSegment();
            name = last != null ? last : "file.dat";
        }
        return name;
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void openExternalUrl(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(i);
        } catch (Exception e) {
            runOnUiThread(() -> Toast.makeText(this, "Không mở được liên kết", Toast.LENGTH_SHORT).show());
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_LOC && pendingGeoCallback != null) {
            boolean granted = hasLocationPermission();
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){" +
                "var q=document.getElementById('qaPage');" +
                "if(q && !q.classList.contains('hidden')){" +
                "  var b=document.getElementById('qaBack');" +
                "  if(b){b.click();return 'handled';}" +
                "  if(window.LandQA && LandQA.close){LandQA.close();return 'handled';}" +
                "}" +
                "var sh=document.getElementById('sheet');" +
                "if(sh && !sh.classList.contains('hidden')){" +
                "  var c=document.getElementById('sheetClose');if(c)c.click();return 'handled';" +
                "}" +
                "return 'none';})()",
                val -> {
                    if (val != null && val.contains("handled")) return;
                    long now = System.currentTimeMillis();
                    if (now - lastBackPress < 2000) {
                        finish();
                    } else {
                        lastBackPress = now;
                        Toast.makeText(MainActivity.this, "Bấm Quay lại lần nữa để thoát", Toast.LENGTH_SHORT).show();
                    }
                });
    }

    private static String guessMime(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".pdf")) return "application/pdf";
        return "application/octet-stream";
    }

    private Uri createDownloadOutput(String name, String mime) throws IOException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
            cv.put(MediaStore.Downloads.MIME_TYPE, mime != null ? mime : "application/octet-stream");
            cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/LandTech");
            ContentResolver cr = getContentResolver();
            Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) throw new IOException("Không tạo được file trong Downloads");
            chunkOut = cr.openOutputStream(uri);
            return uri;
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "LandTech");
            if (!dir.exists()) dir.mkdirs();
            File f = new File(dir, name);
            chunkOut = new FileOutputStream(f);
            return Uri.fromFile(f);
        }
    }

    public class Bridge {
        @JavascriptInterface
        public String saveFile(String name, String mime, String b64) {
            try {
                byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                Uri uri = createDownloadOutput(name, mime);
                try (OutputStream os = chunkOut) {
                    chunkOut = null;
                    os.write(bytes);
                }
                lastSavedUri = uri;
                lastSavedMime = mime != null ? mime : "*/*";
                return "Đã lưu vào Downloads/LandTech/" + name;
            } catch (Exception e) {
                return "Lỗi lưu file: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public String saveStart(String name, String mime) {
            try {
                if (chunkOut != null) {
                    try { chunkOut.close(); } catch (Exception ignored) { }
                    chunkOut = null;
                }
                chunkName = name;
                chunkMime = mime != null ? mime : "application/octet-stream";
                chunkUri = createDownloadOutput(name, chunkMime);
                return "ok";
            } catch (Exception e) {
                return "Lỗi tạo file: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public String saveAppend(String b64) {
            try {
                if (chunkOut == null) return "Chưa mở file để ghi";
                byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                chunkOut.write(bytes);
                return "ok";
            } catch (Exception e) {
                return "Lỗi ghi file: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public String saveFinish() {
            try {
                if (chunkOut != null) {
                    chunkOut.flush();
                    chunkOut.close();
                    chunkOut = null;
                }
                lastSavedUri = chunkUri;
                lastSavedMime = chunkMime;
                return "Đã lưu vào Downloads/LandTech/" + chunkName;
            } catch (Exception e) {
                return "Lỗi đóng file: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public void shareLast() {
            if (lastSavedUri == null) return;
            runOnUiThread(() -> {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType(lastSavedMime != null ? lastSavedMime : "*/*");
                    send.putExtra(Intent.EXTRA_STREAM, lastSavedUri);
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(send, "Chia sẻ file"));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Không chia sẻ được file", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public String navigate(double lat, double lng, String mode) {
            String m = "d";
            if ("l".equals(mode)) m = "l";
            else if ("w".equals(mode)) m = "w";
            try {
                Uri gmm = Uri.parse("google.navigation:q=" + lat + "," + lng + "&mode=" + m);
                Intent mapIntent = new Intent(Intent.ACTION_VIEW, gmm);
                mapIntent.setPackage("com.google.android.apps.maps");
                startActivity(mapIntent);
                return "ok";
            } catch (Exception e) {
                String tm = "l".equals(mode) ? "two-wheeler" : "w".equals(mode) ? "walking" : "driving";
                openExternalUrl("https://www.google.com/maps/dir/?api=1&destination=" + lat + "," + lng + "&travelmode=" + tm);
                return "web";
            }
        }
    }
}
