package com.sadachat.app;

import android.graphics.Color;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.Bitmap;
import android.graphics.Picture;
import android.graphics.Movie;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.PictureDrawable;
import android.graphics.Rect;
import android.graphics.Outline;
import android.net.Uri;
import android.net.http.HttpResponseCache;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.View;
import android.view.ViewGroup;
import android.view.LayoutInflater;
import android.view.ViewOutlineProvider;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;

import androidx.annotation.NonNull;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;

import com.caverock.androidsvg.SVG;
import com.bumptech.glide.Glide;
import com.bumptech.glide.load.engine.DiskCacheStrategy;
import com.bumptech.glide.request.target.CustomTarget;
import com.bumptech.glide.request.target.Target;
import com.bumptech.glide.request.transition.Transition;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.opensource.svgaplayer.SVGACallback;
import com.opensource.svgaplayer.SVGAImageView;
import com.opensource.svgaplayer.SVGAParser;
import com.opensource.svgaplayer.SVGAVideoEntity;

import java.lang.reflect.Field;
import java.net.URL;
import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

@CapacitorPlugin(name = "NativeMedia")
public class NativeMediaPlugin extends Plugin {
    private final Map<String, MediaSlot> slots = new HashMap<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private FrameLayout overlayHost;

    @Override
    public void load() {
        super.load();
        try {
            if (HttpResponseCache.getInstalled() == null) {
                HttpResponseCache.install(new File(getContext().getCacheDir(), "native-media-http-cache"), 128L * 1024L * 1024L);
            }
        } catch (Exception ignored) {
            // Local APK snapshots and Glide's own cache remain available if HTTP cache cannot be installed.
        }
    }

    private static final class MediaSlot {
        String id;
        String kind;
        String source;
        String mime;
        boolean loop;
        boolean controls;
        boolean muted;
        boolean readySent;
        int repeatsRemaining;
        float speed;
        double introSkip;
        FrameLayout frame;
        View mediaView;
        ExoPlayer player;
        PlayerView playerView;
        ImageView imageView;
        SVGAImageView svgaView;
        CustomTarget<Drawable> imageTarget;
        CustomTarget<File> gifFileTarget;
        NativeGifView gifView;
        Runnable clock;
        double durationSeconds;
        int targetWidth;
        int targetHeight;
        String transparentColor;
        int colorTolerance;
        String scaleMode = "contain";
        String clipShape = "none";
        float cornerRadiusCss;
        float saturation = 1f;
    }

    @PluginMethod
    public void attach(PluginCall call) {
        JSObject options = call.getData();
        String id = options.optString("id", null);
        String source = options.optString("src", null);
        String kind = options.optString("kind", null);
        if (id == null || source == null || kind == null) {
            call.reject("Native media requires id, src and kind");
            return;
        }
        mainHandler.post(() -> {
            try {
                detachInternal(id);
                MediaSlot slot = new MediaSlot();
                slot.id = id;
                slot.kind = kind;
                slot.source = source;
                slot.mime = options.optString("mime", "");
                slot.loop = options.optBoolean("loop", true);
                slot.controls = options.optBoolean("controls", false);
                slot.muted = options.optBoolean("muted", true);
                slot.speed = (float) Math.max(0.1, Math.min(10.0, options.optDouble("playbackRate", 1.0)));
                slot.introSkip = Math.max(0.0, options.optDouble("introSkipSeconds", 0.0));
                slot.transparentColor = options.optString("transparentColor", "");
                slot.colorTolerance = Math.max(0, Math.min(255, options.optInt("colorTolerance", 18)));
                slot.scaleMode = options.optString("scaleMode", "contain");
                slot.clipShape = options.optString("clipShape", "none");
                slot.cornerRadiusCss = (float) Math.max(0.0, Math.min(128.0, options.optDouble("cornerRadius", 0.0)));
                slot.saturation = (float) Math.max(0.0, Math.min(1.0, options.optDouble("saturation", 1.0)));
                int repeats = options.optInt("repeatCount", 1);
                slot.repeatsRemaining = Math.max(0, Math.min(100, repeats) - 1);
                slot.frame = new FrameLayout(getActivity());
                slot.frame.setBackgroundColor(Color.TRANSPARENT);
                slot.frame.setClipChildren(false);
                slot.frame.setClipToPadding(false);
                ensureOverlay();
                overlayHost.addView(slot.frame, new FrameLayout.LayoutParams(1, 1));
                slots.put(id, slot);
                updateBounds(slot, options);
                createRenderer(slot);
                call.resolve();
            } catch (Exception error) {
                detachInternal(id);
                call.reject("Unable to create Android native media renderer", error);
            }
        });
    }

    @PluginMethod
    public void syncBounds(PluginCall call) {
        JSArray items = call.getArray("items");
        if (items == null) { call.resolve(); return; }
        mainHandler.post(() -> {
            for (int i = 0; i < items.length(); i++) {
                try {
                    JSONObject item = items.getJSONObject(i);
                    MediaSlot slot = slots.get(item.getString("id"));
                    if (slot != null) updateBounds(slot, item);
                } catch (Exception ignored) { }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setPlayback(PluginCall call) {
        String id = call.getString("id");
        String action = call.getString("action", "pause");
        mainHandler.post(() -> {
            MediaSlot slot = slots.get(id);
            if (slot != null && slot.player != null) {
                if ("play".equals(action)) slot.player.play();
                else if ("pause".equals(action)) slot.player.pause();
                else if ("stop".equals(action)) { slot.player.pause(); slot.player.seekTo(0); }
            } else if (slot != null && slot.svgaView != null) {
                if ("play".equals(action)) slot.svgaView.startAnimation();
                else if ("pause".equals(action)) slot.svgaView.pauseAnimation();
                else if ("stop".equals(action)) slot.svgaView.stopAnimation();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void seek(PluginCall call) {
        String id = call.getString("id");
        double seconds = Math.max(0, call.getDouble("seconds", 0.0));
        mainHandler.post(() -> {
            MediaSlot slot = slots.get(id);
            if (slot != null && slot.player != null) slot.player.seekTo((long) (seconds * 1000.0));
            call.resolve();
        });
    }

    @PluginMethod
    public void setRate(PluginCall call) {
        String id = call.getString("id");
        float rate = (float) Math.max(0.1, Math.min(10.0, call.getDouble("rate", 1.0)));
        mainHandler.post(() -> {
            MediaSlot slot = slots.get(id);
            if (slot != null) {
                slot.speed = rate;
                if (slot.player != null) slot.player.setPlaybackParameters(new PlaybackParameters(rate));
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void detach(PluginCall call) {
        String id = call.getString("id");
        mainHandler.post(() -> {
            detachInternal(id);
            call.resolve();
        });
    }

    @PluginMethod
    public void detachAll(PluginCall call) {
        mainHandler.post(() -> {
            for (String id : slots.keySet().toArray(new String[0])) detachInternal(id);
            call.resolve();
        });
    }

    private void ensureOverlay() {
        if (overlayHost != null) return;
        View content = getActivity().findViewById(android.R.id.content);
        if (!(content instanceof FrameLayout)) throw new IllegalStateException("Android content root is not a FrameLayout");
        overlayHost = (FrameLayout) content;
        overlayHost.setClipChildren(false);
    }

    private void createRenderer(MediaSlot slot) throws Exception {
        if ("video".equals(slot.kind)) {
            ExoPlayer player = new ExoPlayer.Builder(getActivity()).build();
            slot.player = player;
            PlayerView playerView = (PlayerView) LayoutInflater.from(getActivity()).inflate(R.layout.native_media_player_view, slot.frame, false);
            slot.playerView = playerView;
            playerView.setUseController(slot.controls);
            playerView.setResizeMode("cover".equals(slot.scaleMode) ? AspectRatioFrameLayout.RESIZE_MODE_ZOOM : "fill".equals(slot.scaleMode) ? AspectRatioFrameLayout.RESIZE_MODE_FILL : AspectRatioFrameLayout.RESIZE_MODE_FIT);
            playerView.setKeepContentOnPlayerReset(true);
            playerView.setShutterBackgroundColor(Color.TRANSPARENT);
            playerView.setBackgroundColor(Color.TRANSPARENT);
            playerView.setPlayer(player);
            playerView.setClickable(slot.controls);
            slot.mediaView = playerView;
            slot.frame.addView(playerView, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            player.setVolume(slot.muted ? 0f : 1f);
            player.setPlaybackParameters(new PlaybackParameters(slot.speed));
            player.addListener(new Player.Listener() {
                @Override public void onPlaybackStateChanged(int state) {
                    if (state == Player.STATE_READY) {
                        long duration = player.getDuration();
                        slot.durationSeconds = duration > 0 ? duration / 1000.0 : 0;
                        if (slot.introSkip > 0.05 && duration > 0 && duration / 1000.0 > slot.introSkip + 1.0
                                && player.getCurrentPosition() < (long) (slot.introSkip * 1000.0)) {
                            player.seekTo((long) (slot.introSkip * 1000.0));
                        }
                        player.play();
                        if (!slot.readySent) {
                            slot.readySent = true;
                            emit(slot, "ready", player.getCurrentPosition(), slot.durationSeconds);
                        }
                        startClock(slot);
                    } else if (state == Player.STATE_ENDED) {
                        if (slot.loop) {
                            player.seekTo(0);
                            player.play();
                        } else if (slot.repeatsRemaining > 0) {
                            slot.repeatsRemaining--;
                            emit(slot, "replay", player.getCurrentPosition(), slot.durationSeconds);
                            player.seekTo(0);
                            player.play();
                        } else {
                            player.pause();
                            emit(slot, "ended", player.getCurrentPosition(), slot.durationSeconds);
                            stopClock(slot);
                        }
                    }
                }

                @Override public void onPlayerError(@NonNull androidx.media3.common.PlaybackException error) {
                    emitError(slot, error.getMessage() == null ? "Native video decode failed" : error.getMessage());
                }
            });
            String resolved = resolveVideoSource(slot.source);
            MediaItem mediaItem = MediaItem.fromUri(Uri.parse(resolved));
            player.setMediaSource(new androidx.media3.exoplayer.source.ProgressiveMediaSource.Factory(
                    new DefaultDataSource.Factory(getActivity())).createMediaSource(mediaItem));
            player.prepare();
            player.setPlayWhenReady(true);
            return;
        }

        if ("svga".equals(slot.kind)) {
            SVGAImageView view = new SVGAImageView(getActivity());
            slot.svgaView = view;
            view.setScaleType("cover".equals(slot.scaleMode) ? ImageView.ScaleType.CENTER_CROP : "fill".equals(slot.scaleMode) ? ImageView.ScaleType.FIT_XY : ImageView.ScaleType.FIT_CENTER);
            view.setBackgroundColor(Color.TRANSPARENT);
            view.setLoops(slot.loop ? 0 : Math.max(1, slot.repeatsRemaining + 1));
            view.setClearsAfterDetached(true);
            view.setCallback(new SVGACallback() {
                @Override public void onPause() { }
                @Override public void onFinished() { emit(slot, "ended", 0, 0); }
                @Override public void onRepeat() { emit(slot, "replay", 0, 0); }
                @Override public void onStep(int frame, double percentage) { }
            });
            slot.mediaView = view;
            slot.frame.addView(view, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            loadSvga(slot);
            return;
        }

        if ("gif".equals(slot.kind)) {
            NativeGifView gif = new NativeGifView(
                    getActivity(), slot.speed, slot.loop, slot.repeatsRemaining + 1, slot.scaleMode, slot.saturation,
                    () -> emit(slot, "ended", 0, 0)
            );
            slot.gifView = gif;
            slot.mediaView = gif;
            slot.frame.addView(gif, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            loadGif(slot);
            return;
        }

        ImageView image = new ImageView(getActivity());
        image.setScaleType("cover".equals(slot.scaleMode) ? ImageView.ScaleType.CENTER_CROP : "fill".equals(slot.scaleMode) ? ImageView.ScaleType.FIT_XY : ImageView.ScaleType.FIT_CENTER);
        image.setBackgroundColor(Color.TRANSPARENT);
        if (slot.saturation < 0.999f) { ColorMatrix matrix = new ColorMatrix(); matrix.setSaturation(slot.saturation); image.setColorFilter(new ColorMatrixColorFilter(matrix)); }
        if ("circle".equals(slot.clipShape)) {
            image.setClipToOutline(true);
            image.setOutlineProvider(new ViewOutlineProvider() {
                @Override public void getOutline(View view, Outline outline) {
                    outline.setOval(0, 0, view.getWidth(), view.getHeight());
                }
            });
        }
        image.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        slot.imageView = image;
        slot.mediaView = image;
        slot.frame.addView(image, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        loadImage(slot);
    }

    private void loadImage(MediaSlot slot) {
        String source = resolveImageSource(slot.source);
        if (slot.source.toLowerCase().contains(".svg") || slot.source.toLowerCase().contains("image/svg") || (slot.mime != null && slot.mime.toLowerCase().contains("svg"))) {
            loadSvg(slot);
            return;
        }
        slot.imageTarget = new CustomTarget<Drawable>() {
            @Override public void onResourceReady(@NonNull Drawable resource, Transition<? super Drawable> transition) {
                if (!slots.containsKey(slot.id)) return;
                slot.imageView.setImageDrawable(applyColorKey(resource, slot));
                emit(slot, "ready", 0, 0);
            }
            @Override public void onLoadFailed(Drawable errorDrawable) {
                emitError(slot, "Native image load failed");
            }
            @Override public void onLoadCleared(Drawable placeholder) { }
        };
        Glide.with(getActivity()).load(source)
                .override(slot.targetWidth > 1 ? slot.targetWidth : Target.SIZE_ORIGINAL,
                        slot.targetHeight > 1 ? slot.targetHeight : Target.SIZE_ORIGINAL)
                .diskCacheStrategy(DiskCacheStrategy.AUTOMATIC).into(slot.imageTarget);
    }


    private void loadGif(MediaSlot slot) {
        String bundled = bundledAssetPath(slot.source);
        if (bundled != null) {
            Thread worker = new Thread(() -> {
                try (java.io.InputStream input = getActivity().getAssets().open(bundled)) {
                    Movie movie = Movie.decodeStream(input);
                    if (movie == null) throw new IllegalStateException("Android GIF decoder returned no movie");
                    mainHandler.post(() -> {
                        if (!slots.containsKey(slot.id)) return;
                        slot.gifView.setMovie(movie);
                        emit(slot, "ready", 0, movie.duration() / 1000.0);
                    });
                } catch (Exception error) {
                    emitError(slot, error.getMessage() == null ? "GIF decode failed" : error.getMessage());
                }
            }, "NativeGifDecode");
            worker.setDaemon(true);
            worker.start();
            return;
        }
        slot.gifFileTarget = new CustomTarget<File>() {
            @Override public void onResourceReady(@NonNull File file, Transition<? super File> transition) {
                if (!slots.containsKey(slot.id)) return;
                try (FileInputStream input = new FileInputStream(file)) {
                    Movie movie = Movie.decodeStream(input);
                    if (movie == null) throw new IllegalStateException("Android GIF decoder returned no movie");
                    slot.gifView.setMovie(movie);
                    emit(slot, "ready", 0, movie.duration() / 1000.0);
                } catch (Exception error) {
                    emitError(slot, error.getMessage() == null ? "GIF decode failed" : error.getMessage());
                }
            }
            @Override public void onLoadFailed(Drawable errorDrawable) {
                emitError(slot, "Native GIF load failed");
            }
            @Override public void onLoadCleared(Drawable placeholder) { }
        };
        Glide.with(getActivity()).asFile().load(slot.source)
                .diskCacheStrategy(DiskCacheStrategy.DATA).into(slot.gifFileTarget);
    }

    private void loadSvg(MediaSlot slot) {
        Thread worker = new Thread(() -> {
            try {
                String bundled = bundledAssetPath(slot.source);
                java.io.InputStream stream;
                if (bundled != null) {
                    stream = getActivity().getAssets().open(bundled);
                } else {
                    stream = new URL(slot.source).openStream();
                }
                Picture picture;
                try (java.io.InputStream input = stream) {
                    SVG svg = SVG.getFromInputStream(input);
                    picture = svg.renderToPicture();
                }
                PictureDrawable drawable = new PictureDrawable(picture);
                mainHandler.post(() -> {
                    if (!slots.containsKey(slot.id)) return;
                    slot.imageView.setImageDrawable(drawable);
                    emit(slot, "ready", 0, 0);
                });
            } catch (Exception error) {
                emitError(slot, error.getMessage() == null ? "SVG image decode failed" : error.getMessage());
            }
        }, "NativeSvgDecode");
        worker.setDaemon(true);
        worker.start();
    }

    private Drawable applyColorKey(Drawable drawable, MediaSlot slot) {
        if (slot.transparentColor == null || slot.transparentColor.isEmpty() || !(drawable instanceof BitmapDrawable)) return drawable;
        try {
            int target = Color.parseColor(slot.transparentColor);
            Bitmap original = ((BitmapDrawable) drawable).getBitmap();
            Bitmap bitmap = original.copy(Bitmap.Config.ARGB_8888, true);
            int width = bitmap.getWidth();
            int height = bitmap.getHeight();
            int[] pixels = new int[width * height];
            bitmap.getPixels(pixels, 0, width, 0, 0, width, height);
            int tr = Color.red(target), tg = Color.green(target), tb = Color.blue(target);
            int limit = slot.colorTolerance * slot.colorTolerance;
            for (int i = 0; i < pixels.length; i++) {
                int pixel = pixels[i];
                int dr = Color.red(pixel) - tr;
                int dg = Color.green(pixel) - tg;
                int db = Color.blue(pixel) - tb;
                if (dr * dr + dg * dg + db * db <= limit) pixels[i] = Color.TRANSPARENT;
            }
            bitmap.setPixels(pixels, 0, width, 0, 0, width, height);
            return new BitmapDrawable(getActivity().getResources(), bitmap);
        } catch (Exception ignored) {
            return drawable;
        }
    }

    private void loadSvga(MediaSlot slot) {
        SVGAParser parser = new SVGAParser(getActivity());
        String source = slot.source;
        SVGAParser.ParseCompletion callback = new SVGAParser.ParseCompletion() {
            @Override public void onComplete(@NonNull SVGAVideoEntity videoItem) {
                if (!slots.containsKey(slot.id)) return;
                slot.svgaView.setVideoItem(videoItem);
                slot.svgaView.startAnimation();
                applySvgaRate(slot);
                emit(slot, "ready", 0, 0);
            }
            @Override public void onError() { emitError(slot, "SVGA parse failed"); }
        };
        try {
            String assetPath = bundledAssetPath(source);
            if (assetPath != null) {
                parser.decodeFromAssets(assetPath, callback, null);
            } else {
                parser.decodeFromURL(new URL(source), callback, null);
            }
        } catch (Exception error) {
            emitError(slot, error.getMessage() == null ? "SVGA source invalid" : error.getMessage());
        }
    }

    private void applySvgaRate(MediaSlot slot) {
        if (Math.abs(slot.speed - 1f) < 0.001f) return;
        try {
            Field field = SVGAImageView.class.getDeclaredField("mAnimator");
            field.setAccessible(true);
            Object value = field.get(slot.svgaView);
            if (value instanceof android.animation.ValueAnimator) {
                android.animation.ValueAnimator animator = (android.animation.ValueAnimator) value;
                animator.setDuration(Math.max(1L, (long) (animator.getDuration() / slot.speed)));
            }
        } catch (Exception ignored) { }
    }

    private String bundledAssetPath(String source) {
        Uri uri = Uri.parse(source);
        String candidate = null;
        if (isCapacitorLocal(uri)) {
            candidate = "public" + uri.getPath();
        } else {
            String path = uri.getPath();
            String marker = "/storage/v1/object/";
            int index = path == null ? -1 : path.indexOf(marker);
            if (index >= 0) {
                String remainder = path.substring(index + marker.length());
                String[] parts = remainder.split("/", 3);
                if (parts.length == 3 && !parts[1].isEmpty() && !parts[2].isEmpty()) {
                    candidate = "public/vox-bundled-assets/" + parts[1] + "/" + parts[2];
                }
            }
        }
        if (candidate == null) return null;
        try (java.io.InputStream ignored = getActivity().getAssets().open(candidate)) {
            return candidate;
        } catch (Exception missing) {
            return null;
        }
    }

    private String resolveVideoSource(String source) {
        String bundled = bundledAssetPath(source);
        return bundled != null ? "asset:///" + bundled : source;
    }

    private String resolveImageSource(String source) {
        String bundled = bundledAssetPath(source);
        return bundled != null ? "file:///android_asset/" + bundled : source;
    }

    private boolean isCapacitorLocal(Uri uri) {
        String host = uri.getHost();
        return ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                && ("localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host));
    }

    private void updateBounds(MediaSlot slot, JSONObject bounds) {
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView == null || overlayHost == null || slot.frame == null) return;
        double x = bounds.optDouble("x", 0.0);
        double y = bounds.optDouble("y", 0.0);
        double width = bounds.optDouble("width", 0.0);
        double height = bounds.optDouble("height", 0.0);
        boolean visible = bounds.optBoolean("visible", true) && width > 0.5 && height > 0.5;
        if (!visible) {
            slot.frame.setVisibility(View.INVISIBLE);
            return;
        }
        int[] webLocation = new int[2];
        int[] hostLocation = new int[2];
        webView.getLocationOnScreen(webLocation);
        overlayHost.getLocationOnScreen(hostLocation);
        float scale = getActivity().getResources().getDisplayMetrics().density * webView.getScale();
        int left = Math.round(webLocation[0] - hostLocation[0] + (float) x * scale);
        int top = Math.round(webLocation[1] - hostLocation[1] + (float) y * scale);
        int w = Math.max(1, Math.round((float) width * scale));
        int h = Math.max(1, Math.round((float) height * scale));
        slot.targetWidth = w;
        slot.targetHeight = h;
        FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) slot.frame.getLayoutParams();
        if (params == null || params.width != w || params.height != h || params.leftMargin != left || params.topMargin != top) {
            if (params == null) params = new FrameLayout.LayoutParams(w, h);
            params.width = w; params.height = h; params.leftMargin = left; params.topMargin = top;
            slot.frame.setLayoutParams(params);
        }
        int clipLeft = Math.max(0, (int) Math.round(bounds.optDouble("clipLeft", 0.0) * scale));
        int clipTop = Math.max(0, (int) Math.round(bounds.optDouble("clipTop", 0.0) * scale));
        int clipRight = Math.max(0, (int) Math.round(bounds.optDouble("clipRight", 0.0) * scale));
        int clipBottom = Math.max(0, (int) Math.round(bounds.optDouble("clipBottom", 0.0) * scale));
        slot.frame.setClipBounds(new Rect(clipLeft, clipTop, Math.max(clipLeft, w - clipRight), Math.max(clipTop, h - clipBottom)));
        slot.frame.setAlpha((float) Math.max(0.0, Math.min(1.0, bounds.optDouble("alpha", 1.0))));
        if ("circle".equals(slot.clipShape) || "roundRect".equals(slot.clipShape)) {
            slot.frame.setClipToOutline(true);
            slot.frame.setOutlineProvider(new ViewOutlineProvider() {
                @Override public void getOutline(View view, Outline outline) {
                    if ("circle".equals(slot.clipShape)) outline.setOval(0, 0, view.getWidth(), view.getHeight());
                    else outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), slot.cornerRadiusCss * scale);
                }
            });
        } else {
            slot.frame.setClipToOutline(false);
        }
        slot.frame.setTranslationZ((float) Math.max(-1000.0, Math.min(1000.0, bounds.optDouble("zIndex", 0.0))));
        slot.frame.setVisibility(View.VISIBLE);
    }

    private void startClock(MediaSlot slot) {
        if (slot.clock != null || slot.player == null) return;
        slot.clock = new Runnable() {
            @Override public void run() {
                if (slot.player == null || !slots.containsKey(slot.id)) return;
                emit(slot, "timeUpdate", slot.player.getCurrentPosition(), slot.player.getDuration() > 0 ? slot.player.getDuration() / 1000.0 : 0);
                if (slot.player.isPlaying()) mainHandler.postDelayed(this, 200);
                else slot.clock = null;
            }
        };
        mainHandler.postDelayed(slot.clock, 200);
    }

    private void stopClock(MediaSlot slot) {
        if (slot.clock != null) mainHandler.removeCallbacks(slot.clock);
        slot.clock = null;
    }

    private void emit(MediaSlot slot, String event, long positionMs, double durationSeconds) {
        JSObject data = new JSObject();
        data.put("id", slot.id);
        data.put("event", event);
        data.put("currentTime", Math.max(0, positionMs) / 1000.0);
        data.put("duration", durationSeconds > 0 ? durationSeconds : slot.durationSeconds);
        data.put("playbackRate", slot.speed);
        int intrinsicWidth = 0;
        int intrinsicHeight = 0;
        if (slot.gifView != null) {
            intrinsicWidth = slot.gifView.getMovieWidth();
            intrinsicHeight = slot.gifView.getMovieHeight();
        } else if (slot.imageView != null && slot.imageView.getDrawable() != null) {
            intrinsicWidth = slot.imageView.getDrawable().getIntrinsicWidth();
            intrinsicHeight = slot.imageView.getDrawable().getIntrinsicHeight();
        } else if (slot.svgaView != null && slot.svgaView.getDrawable() != null) {
            intrinsicWidth = slot.svgaView.getDrawable().getIntrinsicWidth();
            intrinsicHeight = slot.svgaView.getDrawable().getIntrinsicHeight();
        } else if (slot.player != null) {
            androidx.media3.common.VideoSize size = slot.player.getVideoSize();
            intrinsicWidth = size.width;
            intrinsicHeight = size.height;
        }
        if (intrinsicWidth > 0 && intrinsicHeight > 0) {
            data.put("intrinsicWidth", intrinsicWidth);
            data.put("intrinsicHeight", intrinsicHeight);
        }
        notifyListeners("mediaEvent", data);
    }

    private void emitError(MediaSlot slot, String message) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post(() -> emitError(slot, message));
            return;
        }
        JSObject data = new JSObject();
        data.put("id", slot.id);
        data.put("event", "error");
        data.put("message", message);
        notifyListeners("mediaEvent", data);
    }

    private void detachInternal(String id) {
        if (id == null) return;
        MediaSlot slot = slots.remove(id);
        if (slot == null) return;
        stopClock(slot);
        if (slot.player != null) {
            slot.player.stop();
            slot.player.clearMediaItems();
            slot.player.release();
            slot.player = null;
        }
        if (slot.imageTarget != null) Glide.with(getActivity()).clear(slot.imageTarget);
        if (slot.gifFileTarget != null) Glide.with(getActivity()).clear(slot.gifFileTarget);
        if (slot.gifView != null) slot.gifView.stop();
        if (slot.svgaView != null) {
            slot.svgaView.stopAnimation();
            slot.svgaView.clear();
        }
        if (slot.frame != null && slot.frame.getParent() instanceof ViewGroup) {
            ((ViewGroup) slot.frame.getParent()).removeView(slot.frame);
        }
    }

    @Override
    protected void handleOnDestroy() {
        for (String id : slots.keySet().toArray(new String[0])) detachInternal(id);
        super.handleOnDestroy();
    }
}
