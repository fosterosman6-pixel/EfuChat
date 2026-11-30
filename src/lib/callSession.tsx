import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, Vibration } from 'react-native';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { cancelIncomingRing, startCallService, stopCallService } from '../../modules/efuchat-call-service/src';
import { dialog } from '../components/Dialog';
import { AGORA_APP_ID, cameraPermission, flipCamera, joinVoice, micPermission, setBlur, setCamera, setMuted, setSpeaker, setTouchUp, setVideoOn, startPreview, stopPreview } from './agora';
import { stopRinging } from './callRinger';
import { logCallInChat, RING_MS, setCallStatus, subscribeCall, type Call } from './calls';
import { notify } from './push';
import { useSession } from './session';

/**
 * The call in progress lives here, above every screen, so going back, opening a chat or putting the app
 * in the background does not hang up. Only the red button (or the other person) ends a call.
 */
type CallState = {
  /** the call on now (ringing or connected), or the one that just ended */
  id: string | null;
  call: Call | null;
  connected: boolean;
  secs: number;
  muted: boolean;
  speaker: boolean;
  cameraOn: boolean;
  voiceOnly: boolean;
  remoteUid: number | null;
  remoteVideo: boolean;
  outgoing: boolean;
  isVideo: boolean;
  /** my camera is on (a video call, or a voice call where I turned it on) */
  videoOn: boolean;
  touchUp: boolean;
  blur: boolean;
  /** live = ringing or accepted */
  live: boolean;
  open: (id: string, answer?: boolean) => void;
  accept: (voiceOnly?: boolean) => void;
  hangUp: () => void;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  toggleCamera: () => void;
  /** voice call: turn my camera on or off */
  toggleVideo: () => void;
  toggleTouchUp: () => void;
  toggleBlur: () => void;
  flip: () => void;
};

const Ctx = createContext<CallState | null>(null);
export const useCallSession = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('CallSessionProvider missing');
  return c;
};

export function CallSessionProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useSession();
  const me = user?.uid ?? '';
  const [id, setId] = useState<string | null>(null);
  const [call, setCall] = useState<Call | null>(null);
  const [connected, setConnected] = useState(false);
  const [secs, setSecs] = useState(0);
  const [muted, setMutedState] = useState(false);
  const [speaker, setSpeakerState] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [voiceOnly, setVoiceOnly] = useState(false);
  const [remoteUid, setRemoteUid] = useState<number | null>(null);
  const [remoteVideo, setRemoteVideo] = useState(false);
  const [videoUp, setVideoUp] = useState(false);
  const [touchUp, setTouchUpState] = useState(false);
  const [blur, setBlurState] = useState(false);
  const wantAnswer = useRef(false);

  const outgoing = !!call && call.from === me;
  const status = call?.status;
  const isVideo = call?.kind === 'video' && !voiceOnly;
  const live = status === 'ringing' || status === 'accepted';
  const statusNow = useRef(status);
  const name = call ? (outgoing ? call.toName : call.fromName) : '';
  const nameRef = useRef(name);
  nameRef.current = name;
  statusNow.current = status;

  const open = useCallback((callId: string, answer = false) => {
    setId((cur) => {
      if (cur !== callId) {
        setCall(null);
        setConnected(false);
        setSecs(0);
        setMutedState(false);
        setSpeakerState(false);
        setCameraOn(true);
        setVoiceOnly(false);
        setRemoteUid(null);
        setRemoteVideo(false);
        setVideoUp(false);
        setTouchUpState(false);
        setBlurState(false);
      }
      return callId;
    });
    if (answer) wantAnswer.current = true;
    stopRinging(callId);
  }, []);

  useEffect(() => (id ? subscribeCall(id, setCall) : undefined), [id]);

  // Answered from the full-screen notification.
  useEffect(() => {
    if (wantAnswer.current && call && call.to === me && call.status === 'ringing') {
      wantAnswer.current = false;
      setCallStatus(call.id, 'accepted').catch(() => {});
    }
  }, [call, me]);

  // Caller: when the call stops before it was answered, stop the other phone ringing.
  const endSent = useRef<string | null>(null);
  useEffect(() => {
    if (!call || call.from !== me || endSent.current === call.id) return;
    if (call.status === 'cancelled' || call.status === 'missed' || call.status === 'declined' || call.status === 'accepted') {
      endSent.current = call.id;
      notify('call_end', call.id);
    }
  }, [call?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // The phone's own ringing notification: not needed while EfuChat is open (it rings itself), and never after the ring.
  useEffect(() => {
    if (!call || outgoing) return;
    if (status !== 'ringing' || AppState.currentState === 'active') cancelIncomingRing(call.id);
  }, [call?.id, status, outgoing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sounds: the person being called hears the ringtone; the caller hears the ringing tone. They keep playing in the background.
  const ringtone = useAudioPlayer(require('../../assets/sounds/efuchat_ring.wav'));
  const ringback = useAudioPlayer(require('../../assets/sounds/ringback.wav'));
  useEffect(() => {
    if (status !== 'ringing' || !call) return;
    const player = outgoing ? ringback : ringtone;
    setAudioModeAsync({ playsInSilentMode: false, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    try {
      player.loop = true;
      player.volume = outgoing ? 0.6 : 1;
      player.seekTo(0);
      player.play();
    } catch {}
    return () => {
      try {
        player.pause();
      } catch {}
    };
  }, [status, outgoing, call?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Incoming: vibrate while ringing. Outgoing: give up after RING_MS.
  useEffect(() => {
    if (status !== 'ringing' || !call) return;
    if (!outgoing) {
      Vibration.vibrate([0, 800, 800], true);
      return () => Vibration.cancel();
    }
    const left = RING_MS - (call.createdAt ? Date.now() - call.createdAt.toDate().getTime() : 0);
    const timer = setTimeout(() => setCallStatus(call.id, 'missed').catch(() => {}), Math.max(left, 1000));
    return () => clearTimeout(timer);
  }, [status, outgoing, call]);

  // Both sides join the voice/video channel once the call is accepted.
  useEffect(() => {
    if (status !== 'accepted' || !id) return;
    let leave: (() => void) | undefined;
    let alive = true;
    let serviceOn = false;
    (async () => {
      if (!(await micPermission())) {
        dialog('Microphone needed', 'Allow the microphone in settings to make calls.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open settings', onPress: () => Linking.openSettings() },
        ]);
        setCallStatus(id, 'ended').catch(() => {});
        return;
      }
      if (isVideo && !(await cameraPermission())) {
        dialog('Camera off', 'Allow the camera in settings for video. Carrying on with voice.');
        setVoiceOnly(true);
        return;
      }
      if (!alive) return;
      // Now that the microphone (and camera) are allowed: the "call in progress" notification keeps them on in the background.
      try {
        startCallService(`EfuChat call with ${nameRef.current}`, 'Call in progress. Tap to return.', isVideo);
        serviceOn = true;
      } catch {}
      try {
        const stop = await joinVoice(
          id,
          {
            onUserJoined: (_c, uid) => {
              setRemoteUid(uid);
              setConnected(true);
            },
            onRemoteVideoStateChanged: (_c, _uid, state) => setRemoteVideo(state === 1 || state === 2),
            onUserOffline: () => setCallStatus(id, 'ended').catch(() => {}),
            onError: (_e, msg) => console.warn('Agora', msg),
          },
          isVideo,
        );
        if (isVideo) setSpeakerState(true);
        if (alive) leave = stop;
        else stop();
      } catch (e) {
        dialog('Call could not connect', e instanceof Error ? e.message : 'Try again.');
        setCallStatus(id, 'ended').catch(() => {});
      }
    })();
    return () => {
      alive = false;
      leave?.();
      if (serviceOn) stopCallService();
      setConnected(false);
      setRemoteUid(null);
      setRemoteVideo(false);
    };
  }, [status, id, isVideo]);

  // Video call I am making: show my camera full screen while it rings.
  useEffect(() => {
    if (!(call?.kind === 'video' && outgoing && status === 'ringing')) return;
    let on = false;
    cameraPermission().then((ok) => {
      if (!ok) return;
      try {
        startPreview();
        on = true;
      } catch {}
    });
    return () => {
      // Answered: the camera stays on for the call; otherwise switch it off.
      if (on && statusNow.current !== 'accepted') stopPreview();
    };
  }, [call?.kind, outgoing, status]);


  // Call timer.
  useEffect(() => {
    if (!connected) return;
    const start = Date.now();
    const timer = setInterval(() => setSecs(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [connected]);

  // The caller leaves a line in the chat once the call is over.
  const logged = useRef<string | null>(null);
  useEffect(() => {
    if (!call || !outgoing || logged.current === call.id || !status || status === 'ringing' || status === 'accepted') return;
    if (status === 'ended' && !call.endedAt) return; // wait for the server time so the length is right
    logged.current = call.id;
    if (profile) logCallInChat(call, profile).catch(() => {});
  }, [call, outgoing, status, profile]);

  useEffect(() => {
    if (!AGORA_APP_ID && call) dialog('Calls are not set up yet', 'The calling service still needs its App ID.');
  }, [call?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const hangUp = useCallback(() => {
    if (!call) return;
    const next = call.status === 'ringing' ? (call.from === me ? 'cancelled' : 'declined') : 'ended';
    setCallStatus(call.id, next).catch(() => {});
  }, [call, me]);

  const accept = useCallback(
    (voice = false) => {
      if (!call) return;
      if (voice) setVoiceOnly(true);
      setCallStatus(call.id, 'accepted').catch(() => {});
    },
    [call],
  );

  const videoOn = status === 'accepted' ? (isVideo ? cameraOn : videoUp) : isVideo;

  async function toggleVideo() {
    if (isVideo) {
      setCamera(!cameraOn);
      setCameraOn(!cameraOn);
      return;
    }
    if (!videoUp && !(await cameraPermission())) {
      dialog('Camera needed', 'Allow the camera in settings to turn on video.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    try {
      setVideoOn(!videoUp);
      if (!videoUp && !speaker) {
        setSpeaker(true);
        setSpeakerState(true);
      }
      setVideoUp(!videoUp);
    } catch {
      dialog('Video did not start', 'Try again.');
    }
  }

  const value: CallState = {
    id,
    call,
    connected,
    secs,
    muted,
    speaker,
    cameraOn,
    voiceOnly,
    remoteUid,
    remoteVideo,
    outgoing,
    isVideo,
    videoOn,
    touchUp,
    blur,
    live,
    open,
    accept,
    hangUp,
    toggleMute: () => {
      setMuted(!muted);
      setMutedState(!muted);
    },
    toggleSpeaker: () => {
      setSpeaker(!speaker);
      setSpeakerState(!speaker);
    },
    toggleCamera: () => {
      setCamera(!cameraOn);
      setCameraOn(!cameraOn);
    },
    toggleVideo: () => void toggleVideo(),
    toggleTouchUp: () => {
      try {
        setTouchUp(!touchUp);
        setTouchUpState(!touchUp);
      } catch {}
    },
    toggleBlur: () => {
      try {
        setBlur(!blur);
        setBlurState(!blur);
      } catch {
        dialog('Blur not available', 'This phone cannot blur the background.');
      }
    },
    flip: () => flipCamera(),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const callClock = (secs: number) => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
