package com.sadachat.app;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.Movie;
import android.graphics.Paint;
import android.os.SystemClock;
import android.view.View;

/** Native Android GIF surface with explicit speed and finite/infinite loop control. */
public final class NativeGifView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final float speed;
    private final boolean loop;
    private final int totalCycles;
    private final boolean cover;
    private final boolean fill;
    private final Runnable onEnded;
    private Movie movie;
    private long startedAt;
    private long durationMs = 1000;
    private boolean running;
    private boolean endedSent;

    public NativeGifView(Context context, float speed, boolean loop, int totalCycles, String scaleMode, float saturation, Runnable onEnded) {
        super(context);
        this.speed = Math.max(0.1f, Math.min(10f, speed));
        this.loop = loop;
        this.totalCycles = Math.max(1, totalCycles);
        this.cover = "cover".equals(scaleMode);
        this.fill = "fill".equals(scaleMode);
        this.onEnded = onEnded;
        if (saturation < 0.999f) { ColorMatrix matrix = new ColorMatrix(); matrix.setSaturation(Math.max(0f, Math.min(1f, saturation))); paint.setColorFilter(new ColorMatrixColorFilter(matrix)); }
        setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        setBackgroundColor(Color.TRANSPARENT);
    }

    public void setMovie(Movie value) {
        movie = value;
        durationMs = Math.max(1, value.duration());
        endedSent = false;
        startedAt = SystemClock.uptimeMillis();
        running = true;
        postInvalidateOnAnimation();
    }

    public int getMovieWidth() { return movie == null ? 0 : movie.width(); }
    public int getMovieHeight() { return movie == null ? 0 : movie.height(); }

    public void stop() { running = false; movie = null; }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (movie == null) return;
        long elapsed = (long) ((SystemClock.uptimeMillis() - startedAt) * speed);
        long completedCycles = elapsed / durationMs;
        boolean finished = !loop && completedCycles >= totalCycles;
        int frameTime = finished ? (int) (durationMs - 1) : (int) (elapsed % durationMs);
        movie.setTime(Math.max(0, frameTime));
        float movieWidth = Math.max(1, movie.width());
        float movieHeight = Math.max(1, movie.height());
        float viewWidth = getWidth();
        float viewHeight = getHeight();
        if (viewWidth <= 0 || viewHeight <= 0) return;
        float sx = viewWidth / movieWidth;
        float sy = viewHeight / movieHeight;
        if (!fill) sx = sy = cover ? Math.max(sx, sy) : Math.min(sx, sy);
        float left = (viewWidth - movieWidth * sx) / 2f;
        float top = (viewHeight - movieHeight * sy) / 2f;
        canvas.save();
        canvas.translate(left, top);
        canvas.scale(sx, sy);
        movie.draw(canvas, 0, 0, paint);
        canvas.restore();
        if (finished) {
            running = false;
            if (!endedSent) { endedSent = true; if (onEnded != null) onEnded.run(); }
        } else if (running) {
            postInvalidateOnAnimation();
        }
    }
}
