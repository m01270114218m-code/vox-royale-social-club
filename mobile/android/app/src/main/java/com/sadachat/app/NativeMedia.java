package com.sadachat.app;

import android.net.Uri;
import android.graphics.drawable.Drawable;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.bumptech.glide.Glide;
import com.bumptech.glide.load.DataSource;
import com.bumptech.glide.load.engine.GlideException;
import com.bumptech.glide.request.RequestListener;
import com.bumptech.glide.request.target.Target;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import com.opensource.svgaplayer.SVGAImageView;
import com.opensource.svgaplayer.SVGAParser;
import com.opensource.svgaplayer.SVGAVideoEntity;
import java.net.URL;
import java.io.File;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;

/** Native media bridge; view bounds are measured from the existing DOM nodes. */
@CapacitorPlugin(name = "NativeMedia")
public class NativeMedia extends Plugin {
    private final Map<String, View> surfaces = new ConcurrentHashMap<>();
    private final Map<String, ExoPlayer> audioPlayers = new ConcurrentHashMap<>();
    private final Map<String, ExoPlayer> videoPlayers = new ConcurrentHashMap<>();
    private final Map<String, SVGAParser> svgaParsers = new ConcurrentHashMap<>();
    private final Handler handler = new Handler(Looper.getMainLooper());
    // Storage downloads never run on Android's UI thread. Two workers cap
    // concurrent large downloads on lower-memory devices.
    private final ExecutorService assetExecutor = Executors.newFixedThreadPool(2);
    // A navigation/unmount can happen while a large asset is downloading.
    // Generation tokens prevent a late completion from resurrecting a hidden view.
    private final ConcurrentHashMap<String, AtomicLong> assetRequests = new ConcurrentHashMap<>();

    private long beginAssetRequest(String id) {
        return assetRequests.computeIfAbsent(id, ignored -> new AtomicLong()).incrementAndGet();
    }

    private boolean isCurrentAssetRequest(String id, long generation) {
        AtomicLong current = assetRequests.get(id);
        return current != null && current.get() == generation;
    }

    private void withCachedAsset(String id, long generation, String source, Consumer<String> success, Consumer<Exception> failure) {
        if (source == null || source.trim().isEmpty()) {
            handler.post(() -> failure.accept(new IllegalArgumentException("Missing asset URL")));
            return;
        }
        if (source.startsWith("file://")) {
            handler.post(() -> {
                if (isCurrentAssetRequest(id, generation)) success.accept(source);
                else failure.accept(new java.util.concurrent.CancellationException("Asset request superseded"));
            });
            return;
        }
        assetExecutor.execute(() -> {
            try {
                File cached = NativeAssetCache.resolve(getContext(), source);
                String localUri = Uri.fromFile(cached).toString();
                handler.post(() -> {
                    if (isCurrentAssetRequest(id, generation)) success.accept(localUri);
                    else failure.accept(new java.util.concurrent.CancellationException("Asset request superseded"));
                });
            } catch (Exception error) {
                handler.post(() -> failure.accept(error));
            }
        });
    }

    private FrameLayout root() {
        return (FrameLayout) getActivity().getWindow().getDecorView();
    }

    private void place(View view, PluginCall call) {
        Double x=call.getDouble("x"), y=call.getDouble("y");
        Double width=call.getDouble("width"), height=call.getDouble("height");
        if (x==null || y==null || width==null || height==null) throw new IllegalArgumentException("Missing DOM media bounds");
        FrameLayout root=root();
        int[] web=new int[2], decor=new int[2];
        getBridge().getWebView().getLocationOnScreen(web);
        root.getLocationOnScreen(decor);
        float density=getActivity().getResources().getDisplayMetrics().density;
        int left=(int)Math.round((double)web[0]-decor[0]+x*density);
        int top=(int)Math.round((double)web[1]-decor[1]+y*density);
        int w=Math.max(1,(int)Math.round(width*density)), h=Math.max(1,(int)Math.round(height*density));
        ViewGroup parent=(ViewGroup)view.getParent();
        if(parent!=root) {
            if(parent!=null) parent.removeView(view);
            root.addView(view,new FrameLayout.LayoutParams(w,h));
        }
        FrameLayout.LayoutParams lp=(FrameLayout.LayoutParams)view.getLayoutParams();
        lp.width=w; lp.height=h; lp.leftMargin=left; lp.topMargin=top;
        lp.gravity=Gravity.TOP|Gravity.LEFT;
        view.setLayoutParams(lp);
        view.setClickable(false); view.setFocusable(false);
        view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        view.bringToFront();
    }

    @PluginMethod
    public void showImage(PluginCall call) {
        String id=call.getString("id"), url=call.getString("url");
        if(id==null||url==null){call.reject("Missing image id or URL");return;}
        long generation=beginAssetRequest(id);
        withCachedAsset(id, generation, url, cachedUrl -> getActivity().runOnUiThread(()->{
            try {
                ImageView view=(ImageView)surfaces.get(id);
                if(view==null){view=new ImageView(getActivity());view.setBackgroundColor(android.graphics.Color.TRANSPARENT);surfaces.put(id,view);}
                view.setScaleType("cover".equals(call.getString("fit","contain"))?ImageView.ScaleType.CENTER_CROP:ImageView.ScaleType.FIT_CENTER);
                place(view,call);
                Glide.with(getActivity()).load(Uri.parse(cachedUrl)).listener(new RequestListener<Drawable>() {
                    @Override public boolean onLoadFailed(@Nullable GlideException error,Object model,Target<Drawable> target,boolean first) {
                        call.reject("Glide could not decode cached image",error); return false;
                    }
                    @Override public boolean onResourceReady(Drawable resource,Object model,Target<Drawable> target,DataSource source,boolean first) {
                        JSObject result=new JSObject(); result.put("id",id); call.resolve(result); return false;
                    }
                }).into(view);
            } catch(Exception error){call.reject("Glide image/GIF view failed",error);}
        }), error -> call.reject("Could not cache image asset",error));
    }

        @PluginMethod
    public void showSvga(PluginCall call) {
        String id=call.getString("id"), url=call.getString("url");
        boolean loop=call.getBoolean("loop",true);
        if(id==null||url==null){call.reject("Missing SVGA id or URL");return;}
        long generation=beginAssetRequest(id);
        withCachedAsset(id, generation, url, cachedUrl -> getActivity().runOnUiThread(()->{
            try {
                SVGAImageView view=(SVGAImageView)surfaces.get(id);
                if(view==null){view=new SVGAImageView(getActivity());view.setBackgroundColor(android.graphics.Color.TRANSPARENT);surfaces.put(id,view);}
                SVGAImageView target=view;
                place(target,call);
                SVGAParser parser=new SVGAParser(getActivity());
                svgaParsers.put(id,parser);
                parser.decodeFromURL(new URL(cachedUrl),new SVGAParser.ParseCompletion(){
                    @Override public void onComplete(@NonNull SVGAVideoEntity item){
                        // Decoding is asynchronous. The view may have been hidden
                        // or reused for another asset while the parser was working.
                        if(!isCurrentAssetRequest(id,generation) || surfaces.get(id)!=target){
                            target.stopAnimation();
                            call.reject("SVGA request superseded");
                            return;
                        }
                        target.setLoops(loop?0:1);
                        target.setClearsAfterStop(false);
                        target.setVideoItem(item);
                        target.startAnimation();
                        JSObject result=new JSObject();result.put("id",id);
                        double duration=item.getFPS()>0?(double)item.getFrames()/item.getFPS():0;
                        result.put("duration",duration);
                        call.resolve(result);
                        if(!loop && duration>0){
                            handler.postDelayed(()->{
                                if(!isCurrentAssetRequest(id,generation) || surfaces.get(id)!=target) return;
                                JSObject ended=new JSObject();ended.put("id",id);notifyListeners("svgaEnded",ended);
                            },Math.max(1L,Math.round(duration*1000.0)));
                        }
                    }
                    @Override public void onError(){
                        if(!isCurrentAssetRequest(id,generation)) call.reject("SVGA request superseded");
                        else call.reject("SVGA parser could not decode the cached file");
                    }
                }, null);
            } catch(Exception error){call.reject("Native SVGA rendering failed",error);}
        }), error -> call.reject("Could not cache SVGA asset",error));
    }

        @PluginMethod
    public void showVideo(PluginCall call) {
        String id=call.getString("id"), url=call.getString("url");
        if(id==null||url==null){call.reject("Missing video id or URL");return;}
        long generation=beginAssetRequest(id);
        withCachedAsset(id, generation, url, cachedUrl -> getActivity().runOnUiThread(()->{
            try {
                ExoPlayer previous=videoPlayers.remove(id);if(previous!=null)previous.release();
                PlayerView old=(PlayerView)surfaces.remove(id);
                if(old!=null&&old.getParent() instanceof ViewGroup)((ViewGroup)old.getParent()).removeView(old);
                ExoPlayer player=new ExoPlayer.Builder(getActivity()).build();
                PlayerView view=new PlayerView(getActivity());
                view.setUseController(false);
                view.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
                view.setShutterBackgroundColor(android.graphics.Color.TRANSPARENT);
                view.setPlayer(player);
                surfaces.put(id,view);videoPlayers.put(id,player);
                place(view,call);
                player.setVolume(call.getBoolean("muted",true)?0f:1f);
                player.setRepeatMode(call.getBoolean("loop",false)?Player.REPEAT_MODE_ONE:Player.REPEAT_MODE_OFF);
                player.setPlaybackParameters(new PlaybackParameters((float)Math.max(.25,Math.min(3,call.getDouble("playbackRate",1.0)))));
                player.addListener(new Player.Listener(){
                    @Override public void onPlaybackStateChanged(int state){
                        if(state==Player.STATE_READY){JSObject e=new JSObject();e.put("id",id);notifyListeners("videoReady",e);}
                        if(state==Player.STATE_ENDED){JSObject e=new JSObject();e.put("id",id);notifyListeners("videoEnded",e);}
                    }
                    @Override public void onPlayerError(@NonNull PlaybackException error){JSObject e=new JSObject();e.put("id",id);e.put("message",error.getMessage());notifyListeners("videoError",e);}
                });
                player.setMediaItem(MediaItem.fromUri(Uri.parse(cachedUrl)));player.prepare();player.play();
                call.resolve();
            } catch(Exception error){call.reject("Media3 video playback failed",error);}
        }), error -> call.reject("Could not cache video asset",error));
    }

        @PluginMethod
    public void playAudio(PluginCall call) {
        String id=call.getString("id"), url=call.getString("url");
        if(id==null||url==null){call.reject("Missing audio id or URL");return;}
        long generation=beginAssetRequest(id);
        withCachedAsset(id, generation, url, cachedUrl -> getActivity().runOnUiThread(()->{
            try {
                ExoPlayer old=audioPlayers.remove(id);if(old!=null)old.release();
                ExoPlayer player=new ExoPlayer.Builder(getActivity()).build();audioPlayers.put(id,player);
                player.setMediaItem(MediaItem.fromUri(Uri.parse(cachedUrl)));
                player.setVolume((float)Math.max(0,Math.min(1,call.getDouble("volume",1.0))));
                player.setPlaybackParameters(new PlaybackParameters((float)Math.max(.25,Math.min(3,call.getDouble("playbackRate",1.0)))));
                player.addListener(new Player.Listener(){
                    private boolean ended=false;
                    @Override public void onPlaybackStateChanged(int state){
                        if(state==Player.STATE_READY){JSObject e=new JSObject();e.put("id",id);notifyListeners("audioReady",e);}
                        if(state==Player.STATE_ENDED&&!ended){ended=true;JSObject e=new JSObject();e.put("id",id);notifyListeners("audioEnded",e);}
                    }
                    @Override public void onPlayerError(@NonNull PlaybackException error){JSObject e=new JSObject();e.put("id",id);e.put("message",error.getMessage());notifyListeners("audioError",e);}
                });
                player.prepare();player.play();call.resolve();
            } catch(Exception error){call.reject("Media3 audio playback failed",error);}
        }), error -> call.reject("Could not cache audio asset",error));
    }

        @PluginMethod public void pauseAudio(PluginCall call){ExoPlayer p=audioPlayers.get(call.getString("id"));if(p!=null)p.pause();call.resolve();}
    @PluginMethod public void resumeAudio(PluginCall call){ExoPlayer p=audioPlayers.get(call.getString("id"));if(p!=null)p.play();call.resolve();}
    @PluginMethod public void stopAudio(PluginCall call){String id=call.getString("id");if(id!=null)beginAssetRequest(id);ExoPlayer p=audioPlayers.remove(id);if(p!=null)p.release();call.resolve();}

    @PluginMethod
    public void updatePosition(PluginCall call) {
        String id=call.getString("id");
        View view=id==null?null:surfaces.get(id);
        if(view==null){call.reject("Native media surface not found");return;}
        getActivity().runOnUiThread(()->{try{place(view,call);call.resolve();}catch(Exception error){call.reject("Native media position update failed",error);}});
    }

    @PluginMethod
    public void hide(PluginCall call) {
        String id=call.getString("id");if(id==null){call.resolve();return;}
        beginAssetRequest(id);
        getActivity().runOnUiThread(()->{
            View view=surfaces.remove(id);
            if(view instanceof ImageView)Glide.with(getActivity()).clear((ImageView)view);
            if(view instanceof SVGAImageView)((SVGAImageView)view).stopAnimation();
            svgaParsers.remove(id);
            if(view!=null&&view.getParent() instanceof ViewGroup)((ViewGroup)view.getParent()).removeView(view);
            ExoPlayer player=videoPlayers.remove(id);if(player!=null)player.release();
            call.resolve();
        });
    }

    @Override protected void handleOnDestroy(){
        for (ExoPlayer player : audioPlayers.values()) player.release();
        for (ExoPlayer player : videoPlayers.values()) player.release();
        for (View view : surfaces.values()) {
            if (view instanceof ImageView) {
                try { Glide.with(getContext()).clear((ImageView) view); } catch (Exception ignored) {}
            }
            if (view instanceof SVGAImageView) {
                try { ((SVGAImageView) view).stopAnimation(); } catch (Exception ignored) {}
            }
            if (view.getParent() instanceof ViewGroup) {
                try { ((ViewGroup) view.getParent()).removeView(view); } catch (Exception ignored) {}
            }
        }
        audioPlayers.clear();
        videoPlayers.clear();
        surfaces.clear();
        svgaParsers.clear();
        assetRequests.clear();
        assetExecutor.shutdownNow();
        super.handleOnDestroy();
    }
}
