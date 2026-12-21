package br.bruno.perfil.tv;

import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.os.IBinder;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FileWriter;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.Date;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Roda o servidor do jogo (Node.js embutido) num processo separado (":node").
 * Se o servidor quebrar, só este processo cai: a tela continua aberta e mostra o erro.
 */
public class NodeService extends Service {

    static {
        System.loadLibrary("native-lib");
    }

    public native int startNodeWithArguments(String[] arguments, String logPath);

    private static boolean started = false;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (started) return START_NOT_STICKY;
        started = true;
        final File dataDir = new File(getFilesDir(), "data");
        dataDir.mkdirs();
        final File log = new File(dataDir, "node.log");
        final String ip = intent != null ? intent.getStringExtra("ip") : "";
        final boolean jitless = intent != null && intent.getBooleanExtra("jitless", false);
        // registro novo a cada início
        try (FileWriter w = new FileWriter(log, !jitless ? false : true)) {
            w.write("Início: " + new Date() + " | IP: " + ip + (jitless ? " | modo compatível" : "") + " | Android " + android.os.Build.VERSION.SDK_INT + " | " + android.os.Build.MODEL + " | " + java.util.Arrays.toString(android.os.Build.SUPPORTED_ABIS) + "\n");
        } catch (IOException ignored) { }

        Thread t = new Thread(null, () -> {
            try {
                String project = extractProject();
                append(log, "Servidor extraído em " + project);
                append(log, "Iniciando o Node" + (jitless ? " (modo compatível)" : "") + "…");
                String[] args = jitless
                        ? new String[]{"node", "--jitless", project + "/main-android.js", dataDir.getAbsolutePath(), ip == null ? "" : ip}
                        : new String[]{"node", project + "/main-android.js", dataDir.getAbsolutePath(), ip == null ? "" : ip};
                int code = startNodeWithArguments(args, log.getAbsolutePath());
                append(log, "[erro] O servidor parou (código " + code + ")");
            } catch (Throwable e) {
                StringWriter sw = new StringWriter();
                e.printStackTrace(new PrintWriter(sw));
                append(log, "[erro] Falha ao iniciar: " + sw);
            }
        }, "node", 8 * 1024 * 1024);
        t.start();
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        // encerra o Node junto com o processo do serviço
        android.os.Process.killProcess(android.os.Process.myPid());
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    static void append(File f, String s) {
        try (FileWriter w = new FileWriter(f, true)) { w.write(s + "\n"); } catch (IOException ignored) { }
    }

    private String extractProject() throws Exception {
        File dir = new File(getFilesDir(), "nodejs-project");
        File marker = new File(getFilesDir(), "nodejs-project.version");
        PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
        String version = String.valueOf(pi.lastUpdateTime);
        if (dir.exists() && marker.exists() && version.equals(readText(marker))) return dir.getAbsolutePath();
        deleteRecursive(dir);
        File base = getFilesDir();
        try (InputStream in = getAssets().open("nodejs-project.zip"); ZipInputStream zip = new ZipInputStream(in)) {
            ZipEntry e;
            byte[] buf = new byte[65536];
            while ((e = zip.getNextEntry()) != null) {
                File out = new File(base, e.getName());
                if (!out.getCanonicalPath().startsWith(base.getCanonicalPath())) continue;
                if (e.isDirectory()) { out.mkdirs(); continue; }
                out.getParentFile().mkdirs();
                try (FileOutputStream fo = new FileOutputStream(out)) {
                    int n;
                    while ((n = zip.read(buf)) > 0) fo.write(buf, 0, n);
                }
            }
        }
        try (FileOutputStream fo = new FileOutputStream(marker)) { fo.write(version.getBytes()); }
        return dir.getAbsolutePath();
    }

    static String readText(File f) {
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
}
