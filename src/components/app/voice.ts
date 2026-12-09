import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "./toast";

// A media element may be rebound to Agora after a room reconnect. The Web Audio
// specification allows createMediaElementSource() only once per element, so
// retain its source/context and attach a fresh per-room Agora destination.
const roomMusicSources = new WeakMap<HTMLAudioElement, { context: AudioContext; source: MediaElementAudioSourceNode }>();

type RemoteAudioTrack = {
  play: () => void;
  getVolumeLevel?: () => number;
};

type RemoteAudioUser = {
  uid: string | number;
  audioTrack?: RemoteAudioTrack;
};

type LocalAudioTrack = {
  stop: () => void;
  close: () => void;
  getVolumeLevel?: () => number;
};

// Agora audio-track getVolumeLevel() returns a normalized 0..1 value,
// while the volume-indicator event reports 0..100. Normalize both to 0..100.
function normalizeTrackLevel(value: unknown): number {
  const raw = Number(value);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.max(0, Math.min(100, raw <= 1 ? raw * 100 : raw));
}

type RtcClient = {
  join: (appId: string, channel: string, token: string, uid: number) => Promise<unknown>;
  leave: () => Promise<void>;
  publish: (track: LocalAudioTrack) => Promise<void>;
  unpublish: (track: LocalAudioTrack) => Promise<void>;
  subscribe: (user: RemoteAudioUser, mediaType: "audio" | "video") => Promise<void>;
  renewToken: (token: string) => Promise<void>;
  enableAudioVolumeIndicator?: () => void;
  on: (event: string, callback: (...args: never[]) => void) => void;
};

/** Connects a room to Agora. The App Certificate stays in the Supabase Edge Function. */
export function useAgoraRoom(roomId: string, publishAudio: boolean, enabled = true) {
  const clientRef = useRef<RtcClient | null>(null);
  const trackRef = useRef<LocalAudioTrack | null>(null);
  const musicTrackRef = useRef<LocalAudioTrack | null>(null);
  const musicContextRef = useRef<AudioContext | null>(null);
  const musicElementRef = useRef<HTMLAudioElement | null>(null);
  const musicPendingElementRef = useRef<HTMLAudioElement | null>(null);
  const musicSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const musicDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const remoteUsersRef = useRef(new Map<string, RemoteAudioUser>());
  const publishRef = useRef(publishAudio);
  const [ready, setReady] = useState(false);
  const [speakingUids, setSpeakingUids] = useState<Set<string>>(() => new Set());
  const [speakingLevels, setSpeakingLevels] = useState<Map<string, number>>(() => new Map());
  const indicatorLevelsRef = useRef<Map<string, number>>(new Map());
  const lastPublishedLevelsRef = useRef<Map<string, number>>(new Map());
  const joinedUidRef = useRef<number | null>(null);

  // Avoid forcing the entire room tree to render on every tiny audio-meter fluctuation.
  // Speaking state is still refreshed promptly, but only when a user starts/stops speaking
  // or the measured level changes enough to be visible.
  const publishSpeakingLevels = (next: Map<string, number>) => {
    const previous = lastPublishedLevelsRef.current;
    let changed = previous.size !== next.size;
    if (!changed) {
      for (const [uid, level] of next) {
        const old = previous.get(uid);
        if (old === undefined || Math.abs(old - level) >= 2) { changed = true; break; }
      }
    }
    if (!changed) return;
    lastPublishedLevelsRef.current = new Map(next);
    setSpeakingLevels(next);
    setSpeakingUids(new Set(next.keys()));
  };

  useEffect(() => { publishRef.current = publishAudio; }, [publishAudio]);

  useEffect(() => {
    let disposed = false;
    let client: RtcClient | null = null;
    let onRoomMusicPlay: ((event: Event) => void) | null = null;

    const getToken = async () => {
      // A room join can commit just before the membership row is visible to the
      // Edge Function's database read. Retry only that transient authorization
      // case; never retry banned users, invalid sessions, or other 403 responses.
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const { data, error } = await supabase.functions.invoke("agora-token", {
          body: { room_id: roomId },
        });

        if (error) {
          let serverMessage = typeof data?.error === "string" ? data.error : "";
          const response = (error as { context?: unknown }).context;
          if (!serverMessage && response instanceof Response) {
            const payload = await response.clone().json().catch(() => null) as { error?: unknown } | null;
            if (typeof payload?.error === "string") serverMessage = payload.error;
          }
          const details = serverMessage || error.message || "تعذّر إصدار رمز الصوت";
          const membershipNotReady = /يجب دخول الغرفة أولاً|room membership|not a member/i.test(details);
          if (membershipNotReady && attempt < 3 && !disposed) {
            await new Promise(resolve => window.setTimeout(resolve, 250 * (attempt + 1)));
            continue;
          }
          throw new Error(details);
        }

        if (!data?.appId || !data?.token || !Number.isInteger(data?.uid) || data.uid <= 0 || !data?.channel) {
          throw new Error(data?.error || "إعدادات الصوت غير مكتملة");
        }
        return data as { appId: string; token: string; uid: number; channel: string };
      }
      throw new Error("تعذّر تأكيد دخول الغرفة لإصدار رمز الصوت، حاول مرة أخرى");
    };

    const connect = async () => {
      try {
        const credentials = await getToken();
        const AgoraRTC = (await import("agora-rtc-sdk-ng")).default;
        if (disposed) return;

        const instance = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" }) as unknown as RtcClient;
        client = instance;
        clientRef.current = instance;
        joinedUidRef.current = credentials.uid;
        remoteUsersRef.current.clear();

        // Agora's volume-indicator event is not consistently emitted on every
        // Android WebView/device. Keep it as a fast path, but also poll the
        // actual local/remote audio tracks below so the speaking ring never
        // disappears just because the event stream is unavailable.
        instance.enableAudioVolumeIndicator?.();
        instance.on("volume-indicator", ((volumes: Array<{ uid: string | number; level: number }>) => {
          const next = new Map<string, number>();
          for (const v of volumes) {
            const uid = String(v.uid);
            const level = Math.max(0, Math.min(100, Number(v.level) || 0));
            if (level >= 3) next.set(uid, level);
          }
          indicatorLevelsRef.current = next;
          publishSpeakingLevels(next);
        }) as (...args: never[]) => void);

        instance.on("user-published", (async (user: RemoteAudioUser, mediaType: "audio" | "video") => {
          try {
            await instance.subscribe(user, mediaType);
            if (mediaType === "audio" && user.audioTrack) {
              remoteUsersRef.current.set(String(user.uid), user);
              user.audioTrack.play();
            }
          } catch (error) {
            console.error("[Agora] subscribe failed", error);
          }
        }) as (...args: never[]) => void);

        instance.on("user-unpublished", ((user: RemoteAudioUser, mediaType: "audio" | "video") => {
          if (mediaType === "audio") remoteUsersRef.current.delete(String(user.uid));
        }) as (...args: never[]) => void);

        instance.on("user-left", ((user: RemoteAudioUser) => {
          remoteUsersRef.current.delete(String(user.uid));
          setSpeakingUids((prev) => {
            const next = new Set(prev);
            next.delete(String(user.uid));
            return next;
          });
        }) as (...args: never[]) => void);

        instance.on("token-privilege-will-expire", (async () => {
          try {
            const next = await getToken();
            await instance.renewToken(next.token);
          } catch (error) {
            console.error("[Agora] token renewal failed", error);
          }
        }) as (...args: never[]) => void);

        await instance.join(credentials.appId, credentials.channel, credentials.token, credentials.uid);
        if (disposed) {
          await instance.leave();
          return;
        }

        // Publish room music as a separate Agora audio track. It is deliberately
        // independent from the microphone track so muting the mic never pauses music.
        onRoomMusicPlay = async (event: Event) => {
          const element = (event as CustomEvent<HTMLAudioElement>).detail;
          if (!element || musicElementRef.current === element || musicPendingElementRef.current === element || !clientRef.current || disposed) return;
          musicPendingElementRef.current = element;
          let context: AudioContext | null = null;
          let source: MediaElementAudioSourceNode | null = null;
          let destination: MediaStreamAudioDestinationNode | null = null;
          let musicTrack: LocalAudioTrack | null = null;
          try {
            const AudioContextCtor = window.AudioContext;
            if (!AudioContextCtor) throw new Error("Web Audio غير مدعوم على هذا الجهاز");
            let shared = roomMusicSources.get(element);
            if (!shared) {
              context = new AudioContextCtor();
              source = context.createMediaElementSource(element);
              source.connect(context.destination);
              shared = { context, source };
              roomMusicSources.set(element, shared);
            } else {
              context = shared.context;
              source = shared.source;
              if (context.state === "closed") throw new Error("انتهت جلسة صوت الموسيقى؛ أعد فتح الغرفة");
            }
            destination = context.createMediaStreamDestination();
            source.connect(destination);
            // Claim the element before awaiting SDK loading/publishing so rapid
            // play events cannot create a second source for the same element.
            musicElementRef.current = element;
            musicContextRef.current = context;
            musicSourceRef.current = source;
            musicDestinationRef.current = destination;
            const mediaTrack = destination.stream.getAudioTracks()[0];
            if (!mediaTrack) throw new Error("تعذّر تجهيز صوت الأغنية للبث");
            const AgoraRTC = (await import("agora-rtc-sdk-ng")).default;
            musicTrack = AgoraRTC.createCustomAudioTrack({ mediaStreamTrack: mediaTrack }) as unknown as LocalAudioTrack;
            await context.resume();
            if (disposed || clientRef.current !== instance) {
              musicTrack.stop();
              musicTrack.close();
              source.disconnect(destination);
              if (musicDestinationRef.current === destination) {
                musicElementRef.current = null;
                musicContextRef.current = null;
                musicSourceRef.current = null;
                musicDestinationRef.current = null;
                void context.suspend();
              }
              return;
            }
            await instance.publish(musicTrack);
            if (disposed || clientRef.current !== instance) {
              await instance.unpublish(musicTrack).catch(() => undefined);
              musicTrack.stop();
              musicTrack.close();
              source.disconnect(destination);
              if (musicDestinationRef.current === destination) {
                musicElementRef.current = null;
                musicContextRef.current = null;
                musicSourceRef.current = null;
                musicDestinationRef.current = null;
                void context.suspend();
              }
              return;
            }
            musicTrackRef.current = musicTrack;
          } catch (error) {
            if (musicTrack) { musicTrack.stop(); musicTrack.close(); }
            if (source && destination) {
              try { source.disconnect(destination); } catch { /* already disconnected */ }
            }
            if (musicDestinationRef.current === destination) {
              musicElementRef.current = null;
              musicContextRef.current = null;
              musicSourceRef.current = null;
              musicDestinationRef.current = null;
              if (context && context.state !== "closed") void context.suspend();
            }
            console.error("[Agora] room music publish failed", error);
            toast(error instanceof Error ? error.message : "تعذّر بث موسيقى الغرفة");
          } finally {
            if (musicPendingElementRef.current === element) musicPendingElementRef.current = null;
          }
        };
        window.addEventListener("sada-room-music-play", onRoomMusicPlay);
        const alreadyPlayingMusic = document.querySelector<HTMLAudioElement>('audio[data-room-music="true"]');
        if (alreadyPlayingMusic && !alreadyPlayingMusic.paused) {
          void onRoomMusicPlay(new CustomEvent("sada-room-music-play", { detail: alreadyPlayingMusic }));
        }

        // Reliable speaking detection for Android: sample the real Agora
        // audio tracks. This also fixes remote-speaker waves when
        // volume-indicator is silent/unavailable in the WebView.
        const speakingTimer = window.setInterval(() => {
          if (disposed) return;
          const next = new Map<string, number>();
          const local = trackRef.current;
          if (local?.getVolumeLevel) {
            const level = normalizeTrackLevel(local.getVolumeLevel());
            if (level >= 3) next.set(String(credentials.uid), level);
          }
          for (const [uid, remote] of remoteUsersRef.current) {
            const level = remote.audioTrack?.getVolumeLevel
              ? normalizeTrackLevel(remote.audioTrack.getVolumeLevel())
              : 0;
            if (level >= 3) next.set(uid, level);
          }
          // Preserve Agora's volume-indicator events when a WebView audio track
          // does not expose getVolumeLevel() consistently.
          for (const [uid, level] of indicatorLevelsRef.current) {
            if (level >= 3 && !next.has(uid)) next.set(uid, level);
          }
          publishSpeakingLevels(next);
        }, 250);

        (instance as RtcClient & { __speakingTimer?: number }).__speakingTimer = speakingTimer;
        setReady(true);
      } catch (error) {
        if (!disposed) {
          const message = error instanceof Error ? error.message : "تعذّر الاتصال الصوتي";
          toast(`الصوت: ${message}`);
          console.error("[Agora] room connection failed", error);
        }
      }
    };

    // Do not request an Agora token until join_room has confirmed membership.
    // This prevents the first render from issuing a guaranteed 403 before the
    // room_members row exists.
    if (enabled) void connect();

    return () => {
      disposed = true;
      if (onRoomMusicPlay) window.removeEventListener("sada-room-music-play", onRoomMusicPlay);
      const musicTrack = musicTrackRef.current;
      musicTrackRef.current = null;
      musicElementRef.current = null;
      musicPendingElementRef.current = null;
      if (musicTrack && client) void client.unpublish(musicTrack).catch(() => undefined);
      musicTrack?.stop();
      musicTrack?.close();
      const musicSource = musicSourceRef.current;
      const musicDestination = musicDestinationRef.current;
      musicSourceRef.current = null;
      musicDestinationRef.current = null;
      if (musicSource && musicDestination) {
        try { musicSource.disconnect(musicDestination); } catch { /* already disconnected */ }
      }
      const musicContext = musicContextRef.current;
      musicContextRef.current = null;
      // Suspend instead of close: the media element's source node is single-use
      // and must be reused if Agora reconnects while the same room player stays mounted.
      if (musicContext && musicContext.state !== "closed") void musicContext.suspend();
      setReady(false);
      setSpeakingUids(new Set());
      indicatorLevelsRef.current.clear();
      lastPublishedLevelsRef.current.clear();
      remoteUsersRef.current.clear();
      clientRef.current = null;
      joinedUidRef.current = null;

      const track = trackRef.current;
      trackRef.current = null;
      if (track) {
        track.stop();
        track.close();
      }

      const speakingTimer = (client as (RtcClient & { __speakingTimer?: number }) | null)?.__speakingTimer;
      if (speakingTimer) window.clearInterval(speakingTimer);
      if (client) void client.leave().catch(error => console.error("[Agora] leave failed", error));
    };
  }, [roomId, enabled]);

  useEffect(() => {
    if (!enabled || !ready || !clientRef.current) return;
    let cancelled = false;

    const sync = async () => {
      const client = clientRef.current;
      if (!client) return;

      if (publishAudio && !trackRef.current) {
        try {
          const AgoraRTC = (await import("agora-rtc-sdk-ng")).default;
          const track = await AgoraRTC.createMicrophoneAudioTrack({
            encoderConfig: "speech_low_quality",
            AEC: true,
            AGC: true,
            ANS: true,
          }) as unknown as LocalAudioTrack;

          if (cancelled || !publishRef.current || clientRef.current !== client) {
            track.stop();
            track.close();
            return;
          }

          // Claim the track before awaiting publish so room cleanup can
          // release it even if navigation happens while Agora is publishing.
          trackRef.current = track;
          await client.publish(track);
          // The room may have been left or the mic muted while publish was in
          // flight. Reconcile the late completion instead of leaking a live mic.
          if (cancelled || !publishRef.current || clientRef.current !== client) {
            if (trackRef.current === track) trackRef.current = null;
            await client.unpublish(track).catch(() => undefined);
            track.stop();
            track.close();
          }
        } catch (error) {
          const track = trackRef.current;
          if (track && clientRef.current === client) {
            trackRef.current = null;
            track.stop();
            track.close();
          }
          toast(error instanceof Error ? error.message : "تعذّر تشغيل المايك");
          console.error("[Agora] microphone publish failed", error);
        }
      } else if (!publishAudio && trackRef.current) {
        const track = trackRef.current;
        trackRef.current = null;
        try {
          await client.unpublish(track);
        } catch (error) {
          console.error("[Agora] unpublish failed", error);
        }
        track.stop();
        track.close();
      }
    };

    void sync();
    return () => { cancelled = true; };
  }, [publishAudio, ready, enabled]);

  useEffect(() => {
    if (!enabled || !ready) {
      lastPublishedLevelsRef.current.clear();
      setSpeakingUids(new Set());
      setSpeakingLevels(new Map());
    }
  }, [enabled, ready]);

  return { ready, speakingUids, speakingLevels };
}
