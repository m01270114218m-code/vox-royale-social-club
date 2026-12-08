package com.sadachat.app;

import android.content.Context;
import android.net.Uri;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ConcurrentHashMap;

/** Persistent, atomic cache for remotely uploaded media used by native Android renderers. */
final class NativeAssetCache {
    private static final ConcurrentHashMap<String, Object> KEY_LOCKS = new ConcurrentHashMap<>();
    // Bound the private native-media cache so long sessions cannot grow app storage forever.
    private static final long MAX_CACHE_BYTES = 512L * 1024L * 1024L;
    private NativeAssetCache() {}

    static File resolve(Context context, String source) throws IOException {
        Uri uri = Uri.parse(source);
        if ("file".equalsIgnoreCase(uri.getScheme())) return new File(uri.getPath());
        if (!"http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme())) {
            throw new IOException("Unsupported native asset URI");
        }

        String canonical = canonicalKey(uri);
        String extension = extension(uri.getLastPathSegment());
        File directory = new File(context.getFilesDir(), "vox-asset-cache");
        if (!directory.exists() && !directory.mkdirs()) throw new IOException("Cannot create private asset cache");
        File target = new File(directory, sha256(canonical) + extension);
        if (target.isFile() && target.length() > 0) { target.setLastModified(System.currentTimeMillis()); return target; }
        Object keyLock = KEY_LOCKS.computeIfAbsent(target.getAbsolutePath(), ignored -> new Object());
        synchronized (keyLock) {
            if (target.isFile() && target.length() > 0) { target.setLastModified(System.currentTimeMillis()); return target; }
            File downloaded = downloadAtomically(source, directory, target);
            trimCache(directory, target);
            return downloaded;
        }
    }

    private static void trimCache(File directory, File keep) {
        File[] files = directory.listFiles();
        if (files == null) return;
        long total = 0;
        java.util.ArrayList<File> candidates = new java.util.ArrayList<>();
        for (File file : files) {
            if (!file.isFile() || file.getName().endsWith(".part")) continue;
            total += file.length();
            if (!file.equals(keep)) candidates.add(file);
        }
        if (total <= MAX_CACHE_BYTES) return;
        candidates.sort((a, b) -> Long.compare(a.lastModified(), b.lastModified()));
        for (File file : candidates) {
            if (total <= MAX_CACHE_BYTES) break;
            long size = file.length();
            if (file.delete()) total -= size;
        }
    }

    private static File downloadAtomically(String source, File directory, File target) throws IOException {
        File temporary = new File(directory, target.getName() + ".part");
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(source).openConnection();
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(60000);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestProperty("Accept", "*/*");
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("Asset download failed: HTTP " + status);
            long expectedLength = connection.getContentLengthLong();
            try (InputStream input = connection.getInputStream();
                 FileOutputStream output = new FileOutputStream(temporary)) {
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                output.getFD().sync();
            }
            if (!temporary.isFile() || temporary.length() == 0) throw new IOException("Downloaded asset is empty");
            if (expectedLength > 0 && temporary.length() != expectedLength) {
                throw new IOException("Downloaded asset is incomplete: expected " + expectedLength
                        + " bytes, received " + temporary.length());
            }
            // The committed file is never opened for writing. A completed temporary
            // file is atomically renamed into its version-specific cache key.
            if (target.exists() && !target.delete()) throw new IOException("Cannot replace incomplete cached asset");
            if (!temporary.renameTo(target)) throw new IOException("Cannot commit cached asset");
            return target;
        } catch (IOException error) {
            // Keep any previously committed cache entry intact when a refresh fails.
            throw error;
        } finally {
            if (connection != null) connection.disconnect();
            if (temporary.exists()) temporary.delete();
        }
    }

    private static String canonicalKey(Uri uri) {
        String version = uri.getQueryParameter("voxv");
        if (version == null) version = uri.getQueryParameter("v");
        java.util.List<String> parts = uri.getPathSegments();
        int objectIndex = parts.indexOf("object");
        // Normalize /object/sign|public|authenticated/<bucket>/<path> so the
        // same Storage object shares one cache entry regardless of URL type,
        // temporary signature token, or the screen that references it.
        if (objectIndex >= 0 && parts.size() > objectIndex + 2) {
            String access = parts.get(objectIndex + 1);
            if ("sign".equals(access) || "public".equals(access) || "authenticated".equals(access)) {
                String bucket = parts.get(objectIndex + 2);
                StringBuilder object = new StringBuilder();
                for (int i = objectIndex + 3; i < parts.size(); i++) {
                    if (object.length() > 0) object.append('/');
                    object.append(parts.get(i));
                }
                return uri.getScheme() + "://" + uri.getAuthority()
                        + "/storage-cache/" + bucket + "/" + object
                        + (version == null ? "" : "?v=" + version);
            }
        }
        return uri.getScheme() + "://" + uri.getAuthority() + uri.getPath()
                + (version == null ? "" : "?v=" + version);
    }

    private static String extension(String name) {
        if (name == null) return ".media";
        int dot = name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return ".media";
        String value = name.substring(dot).toLowerCase();
        return value.matches("\\.[a-z0-9]{1,8}") ? value : ".media";
    }

    private static String sha256(String value) throws IOException {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes("UTF-8"));
            StringBuilder result = new StringBuilder();
            for (byte item : digest) result.append(String.format("%02x", item));
            return result.toString();
        } catch (Exception error) {
            throw new IOException("Cannot hash asset cache key", error);
        }
    }
}
