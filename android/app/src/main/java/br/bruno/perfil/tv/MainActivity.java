package br.bruno.perfil.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.Inet4Address;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Tela única do app: liga o servidor do jogo (Node.js embutido) e mostra o telão num WebView.
 * O anfitrião controla pelo celular; o controle remoto abre o menu (OK ou Menu).
 */
public class MainActivity extends Activity {

    private WebView web;
    private TextView status;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private File dataDir;
    private long startedAt;
    private boolean loaded = false;
    private boolean triedJitless = false;
    private int logOffset = 0;
    private long lastBack = 0;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#120a2a"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#120a2a"));
        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(24);
        status.setGravity(Gravity.CENTER);
        status.setText("🎲 Iniciando o Perfil Festa…");
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        root.addView(status, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.setWebViewClient(new WebViewClient() {
            @android.annotation.TargetApi(26)
            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                NodeService.append(new File(dataDir, "app-crash.txt"), "A tela (WebView) travou. crash=" + detail.didCrash());
                recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                request.deny(); // a TV não usa microfone nem câmera
            }
        });
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);

        dataDir = new File(getFilesDir(), "data");
        dataDir.mkdirs();
        final File crash = new File(dataDir, "app-crash.txt");
        Thread.setDefaultUncaughtExceptionHandler((th, ex) -> {
            java.io.StringWriter sw = new java.io.StringWriter();
            ex.printStackTrace(new java.io.PrintWriter(sw));
            NodeService.append(crash, new java.util.Date() + "\n" + sw);
            android.os.Process.killProcess(android.os.Process.myPid());
            System.exit(1);
        });
        // erro da última vez? mostra antes de continuar
        if (crash.exists()) {
            status.setText("⚠️ O app fechou na última vez. Tire uma foto desta tela e mande para o suporte:\n\n" + tail(NodeService.readText(crash), 14));
            crash.delete();
        }

        if (!isNodeRunning()) {
            new File(dataDir, "runtime.json").delete();
            Intent it = new Intent(this, NodeService.class);
            it.putExtra("ip", localIp());
            startService(it);
        }
        startedAt = System.currentTimeMillis();
        pollRuntime();
    }

    /** Espera o servidor escrever runtime.json (porta e token) e abre o telão. */
    private void pollRuntime() {
        if (loaded) return;
        File f = new File(dataDir, "runtime.json");
        if (f.exists()) {
            try {
                StringBuilder sb = new StringBuilder();
                BufferedReader r = new BufferedReader(new FileReader(f));
                String line;
                while ((line = r.readLine()) != null) sb.append(line);
                r.close();
                JSONObject j = new JSONObject(sb.toString());
                String url = "http://127.0.0.1:" + j.getInt("port") + "/screen?token=" + j.getString("token") + "&tv=1";
                loaded = true;
                web.loadUrl(url);
                handler.postDelayed(() -> { status.setVisibility(View.GONE); web.requestFocus(); }, 1200);
                return;
            } catch (Exception ignored) { /* arquivo ainda sendo escrito */ }
        }
        long waited = System.currentTimeMillis() - startedAt;
        String log = NodeService.readText(new File(dataDir, "node.log"));
        String recent = log.length() > logOffset ? log.substring(logOffset) : "";
        boolean failed = recent.contains("[erro]") || (waited > 8000 && !isNodeRunning());
        // 1ª falha: tenta de novo no modo compatível (sem JIT)
        if (failed && !triedJitless) {
            triedJitless = true;
            logOffset = log.length();
            NodeService.append(new File(dataDir, "node.log"), "[aviso] O servidor caiu sem mensagem. Tentando no modo compatível…");
            new File(dataDir, "runtime.json").delete();
            Intent it = new Intent(this, NodeService.class);
            it.putExtra("ip", localIp());
            it.putExtra("jitless", true);
            startService(it);
            startedAt = System.currentTimeMillis();
            status.setText("🎲 Iniciando o Perfil Festa (modo compatível)…");
            handler.postDelayed(this::pollRuntime, 500);
            return;
        }
        if (failed) log = log + "\n--- Registro do Android ---\n" + androidLog();
        if (failed || waited > 20000) {
            status.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
            status.setTextSize(15);
            status.setPadding(40, 40, 40, 40);
            status.setText((failed ? "⚠️ O servidor do jogo não iniciou." : "🎲 Ainda iniciando…")
                    + " Tire uma foto desta tela e mande para o suporte.\n\n" + tail(log, 34));
        }
        if (waited > 180000) return;
        if (failed) { status.setTextSize(12); return; } // mostra o erro e para de atualizar
        handler.postDelayed(this::pollRuntime, 400);
    }

    /** Copia o servidor (assets/nodejs-project.zip) para o armazenamento do app quando o app é instalado ou atualizado. */
    private static String tail(String s, int lines) {
        String[] parts = s.split("\n");
        StringBuilder sb = new StringBuilder();
        for (int i = Math.max(0, parts.length - lines); i < parts.length; i++) sb.append(parts[i]).append('\n');
        return sb.toString();
    }

    /** Linhas do registro do Android (logcat) deste app: mostram o motivo de uma queda do Node. */
    private String androidLog() {
        try {
            Process p = Runtime.getRuntime().exec(new String[]{"logcat", "-d", "-t", "600", "-v", "brief"});
            java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(p.getInputStream()));
            java.util.ArrayList<String> keep = new java.util.ArrayList<>();
            String line;
            while ((line = r.readLine()) != null) {
                if (line.contains("PERFIL-NODE") || line.contains("libc") || line.contains("linker") || line.contains("DEBUG")
                        || line.contains("AndroidRuntime") || line.startsWith("F/") || line.contains("Fatal") || line.contains("node")) keep.add(line);
            }
            StringBuilder sb = new StringBuilder();
            for (int i = Math.max(0, keep.size() - 16); i < keep.size(); i++) sb.append(keep.get(i)).append('\n');
            return sb.length() > 0 ? sb.toString() : "(sem registros)";
        } catch (Exception e) { return "(não foi possível ler: " + e.getMessage() + ")"; }
    }

    private boolean isNodeRunning() {
        android.app.ActivityManager am = (android.app.ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
        java.util.List<android.app.ActivityManager.RunningAppProcessInfo> list = am.getRunningAppProcesses();
        if (list != null) for (android.app.ActivityManager.RunningAppProcessInfo p : list) {
            if (p.processName != null && p.processName.endsWith(":node")) return true;
        }
        return false;
    }

    private static String readText(File f) {
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int n = in.read(b);
            return new String(b, 0, Math.max(0, n));
        } catch (IOException e) { return ""; }
    }

    private static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteRecursive(k);
        f.delete();
    }

    /** IP da TV na rede (o Node do Android nem sempre consegue ler as interfaces). */
    private String localIp() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            Network n = cm.getActiveNetwork();
            if (n != null) {
                LinkProperties lp = cm.getLinkProperties(n);
                if (lp != null) for (LinkAddress a : lp.getLinkAddresses()) {
                    if (a.getAddress() instanceof Inet4Address && !a.getAddress().isLoopbackAddress()) return a.getAddress().getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            int ip = wm.getConnectionInfo().getIpAddress();
            if (ip != 0) return (ip & 0xff) + "." + (ip >> 8 & 0xff) + "." + (ip >> 16 & 0xff) + "." + (ip >> 24 & 0xff);
        } catch (Exception ignored) { }
        return "";
    }

    private void js(String code) {
        if (loaded) web.evaluateJavascript(code, null);
    }

    /** Teclas de mídia e Menu do controle remoto vão direto para o telão. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getAction() == KeyEvent.ACTION_DOWN && loaded) {
            switch (e.getKeyCode()) {
                case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                case KeyEvent.KEYCODE_MEDIA_PLAY:
                case KeyEvent.KEYCODE_MEDIA_PAUSE:
                    js("window.tvKey && tvKey('MediaPlayPause')"); return true;
                case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                case KeyEvent.KEYCODE_MEDIA_NEXT:
                    js("window.tvKey && tvKey('MediaFastForward')"); return true;
                case KeyEvent.KEYCODE_MEDIA_REWIND:
                case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                    js("window.tvKey && tvKey('MediaRewind')"); return true;
                case KeyEvent.KEYCODE_MENU:
                    js("window.tvKey && tvKey('Menu')"); return true;
            }
        }
        return super.dispatchKeyEvent(e);
    }

    /** Voltar: fecha o menu do telão; apertando duas vezes, sai do app. */
    @Override
    public void onBackPressed() {
        if (!loaded) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.tvBack ? tvBack() : false", value -> {
            if ("true".equals(value)) return;
            long now = System.currentTimeMillis();
            if (now - lastBack < 2500) {
                stopService(new Intent(this, NodeService.class)); // encerra o servidor
                finishAffinity();
                System.exit(0);
            } else {
                lastBack = now;
                Toast.makeText(this, "Aperte Voltar de novo para sair do jogo", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }
}
