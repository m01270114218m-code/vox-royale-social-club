package com.sadachat.app;

import android.graphics.drawable.Drawable;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.FrameLayout.LayoutParams;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.bumptech.glide.Glide;
import com.bumptech.glide.request.target.CustomTarget;
import com.bumptech.glide.request.transition.Transition;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSObject;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.HashMap;
import java.util.Map;

/** Native, bounds-preserving image surface for the existing WebView layout. */
@CapacitorPlugin(name = "NativeMedia")
public class NativeMedia extends Plugin {
    private final Map<String, ImageView> imageViews = new HashMap<>();

    @PluginMethod
    public void showImage(PluginCall call) {
        final String id = call.getString("id");
        final String url = call.getString("url");
        final Double x = call.getDouble("x");
        final Double y = call.getDouble("y");
        final Double width = call.getDouble("width");
        final Double height = call.getDouble("height");
        if (id == null || url == null || x == null || y == null || width == null || height == null) {
            call.reject("Missing native image parameters");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                FrameLayout root = (FrameLayout) getActivity().getWindow().getDecorView();
                int[] web = new int[2];
                int[] decor = new int[2];
                getBridge().getWebView().getLocationOnScreen(web);
                root.getLocationOnScreen(decor);
                float density = getActivity().getResources().getDisplayMetrics().density;
                int left = Math.round((web[0] - decor[0]) + x * density);
                int top = Math.round((web[1] - decor[1]) + y * density);
                int w = Math.max(1, Math.round(width * density));
                int h = Math.max(1, Math.round(height * density));
                ImageView view = imageViews.get(id);
                if (view == null) {
                    view = new ImageView(getActivity());
                    view.setScaleType(ImageView.ScaleType.FIT_CENTER);
                    view.setAdjustViewBounds(false);
                    view.setBackgroundColor(android.graphics.Color.TRANSPARENT);
                    view.setTag(id);
                    imageViews.put(id, view);
                    root.addView(view, new LayoutParams(w, h));
                } else {
                    View parent = (View) view.getParent();
                    if (parent != root) {
                        if (parent instanceof android.view.ViewGroup) ((android.view.ViewGroup) parent).removeView(view);
                        root.addView(view, new LayoutParams(w, h));
                    }
                }
                FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) view.getLayoutParams();
                lp.width = w; lp.height = h; lp.leftMargin = left; lp.topMargin = top;
                lp.gravity = android.view.Gravity.TOP | android.view.Gravity.LEFT;
                view.setLayoutParams(lp);
                final ImageView target = view;
                Glide.with(getActivity()).load(url).dontAnimate().into(new CustomTarget<Drawable>() {
                    @Override public void onResourceReady(@NonNull Drawable resource, @Nullable Transition<? super Drawable> transition) {
                        target.setImageDrawable(resource);
                        JSObject result = new JSObject();
                        result.put("id", id);
                        call.resolve(result);
                    }
                    @Override public void onLoadCleared(@Nullable Drawable placeholder) { }
                    @Override public void onLoadFailed(@Nullable Drawable errorDrawable) {
                        call.reject("Glide could not load native image");
                    }
                });
            } catch (Exception error) {
                call.reject("Native image view failed", error);
            }
        });
    }

    @PluginMethod
    public void hide(PluginCall call) {
        String id = call.getString("id");
        if (id == null) { call.resolve(); return; }
        getActivity().runOnUiThread(() -> {
            ImageView view = imageViews.remove(id);
            if (view != null) {
                Glide.with(getActivity()).clear(view);
                if (view.getParent() instanceof android.view.ViewGroup) {
                    ((android.view.ViewGroup) view.getParent()).removeView(view);
                }
            }
            call.resolve();
        });
    }
}
