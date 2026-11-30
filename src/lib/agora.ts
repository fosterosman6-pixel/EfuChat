import { getAuth } from '@react-native-firebase/auth';
import Constants from 'expo-constants';
import { PermissionsAndroid, Platform } from 'react-native';
import {
  BackgroundBlurDegree,
  BackgroundSourceType,
  LighteningContrastLevel,
  SegModelType,
  AudioProfileType,
  AudioScenarioType,
  ChannelProfileType,
  ClientRoleType,
  createAgoraRtcEngine,
  type IRtcEngine,
  type IRtcEngineEventHandler,
} from 'react-native-agora';

/** Set in app.json under expo.extra.agoraAppId. The project must be in Agora's testing mode (no token) until a token server exists. */
const extra = (Constants.expoConfig?.extra ?? {}) as { agoraAppId?: string; callTokenUrl?: string };
export const AGORA_APP_ID: string = extra.agoraAppId ?? '';
/** Cloudflare Worker (token-worker/) that signs Agora tokens for signed-in users. */
const TOKEN_URL: string = extra.callTokenUrl ?? '';

/** Asks the token server for an Agora token for this call. Empty string when no server is set (App ID-only projects). */
export async function callToken(channel: string) {
  if (!TOKEN_URL) return '';
  const user = getAuth().currentUser;
  if (!user) throw new Error('Not signed in');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify({ channel }),
  });
  const body = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !body.token) throw new Error(body.error ?? `Token server error ${res.status}`);
  return body.token;
}

let engine: IRtcEngine | null = null;

function getEngine() {
  if (!engine) {
    engine = createAgoraRtcEngine();
    engine.initialize({ appId: AGORA_APP_ID, channelProfile: ChannelProfileType.ChannelProfileCommunication });
    engine.enableAudio();
    // Speech profile keeps calls light on data bundles.
    engine.setAudioProfile(AudioProfileType.AudioProfileSpeechStandard, AudioScenarioType.AudioScenarioChatroom);
    engine.setDefaultAudioRouteToSpeakerphone(false);
  }
  return engine;
}

export async function micPermission() {
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: 'Microphone',
    message: 'EfuChat needs the microphone for calls.',
    buttonPositive: 'Allow',
  });
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

export async function cameraPermission() {
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
    title: 'Camera',
    message: 'EfuChat needs the camera for video calls.',
    buttonPositive: 'Allow',
  });
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

/** Joins the call's channel (voice, or video when video is true), renewing the token before it runs out. Returns a function that leaves it. */
export async function joinVoice(channel: string, handler: IRtcEngineEventHandler, video = false) {
  const token = await callToken(channel);
  const e = getEngine();
  const all: IRtcEngineEventHandler = {
    ...handler,
    onTokenPrivilegeWillExpire: () => {
      callToken(channel).then((t) => e.renewToken(t), () => {});
    },
  };
  handler = all;
  e.registerEventHandler(handler);
  if (video) {
    e.enableVideo();
    // Low-data video: 480x360 at 15 fps, about 400 kbit/s.
    e.setVideoEncoderConfiguration({ dimensions: { width: 480, height: 360 }, frameRate: 15, bitrate: 400 });
    e.enableLocalVideo(true);
    e.startPreview();
    e.setDefaultAudioRouteToSpeakerphone(true);
  } else {
    e.disableVideo();
    e.setDefaultAudioRouteToSpeakerphone(false);
  }
  e.joinChannel(token, channel, 0, {
    clientRoleType: ClientRoleType.ClientRoleBroadcaster,
    publishMicrophoneTrack: true,
    autoSubscribeAudio: true,
    publishCameraTrack: video,
    autoSubscribeVideo: true,
  });
  return () => {
    if (video) e.stopPreview();
    e.leaveChannel();
    e.unregisterEventHandler(handler);
  };
}

export const setMuted = (m: boolean) => getEngine().muteLocalAudioStream(m);
export const setSpeaker = (on: boolean) => getEngine().setEnableSpeakerphone(on);
export const flipCamera = () => getEngine().switchCamera();
/** Turns my camera on or off during a video call. */
export function setCamera(on: boolean) {
  const e = getEngine();
  e.enableLocalVideo(on);
  e.muteLocalVideoStream(!on);
}

/** Shows my camera full-screen before the call is answered (video calls), like other call apps. */
export function startPreview() {
  const e = getEngine();
  e.enableVideo();
  e.enableLocalVideo(true);
  e.startPreview();
}
export function stopPreview() {
  try {
    getEngine().stopPreview();
  } catch {}
}

/** Turns my camera on or off in the middle of a call; a voice call becomes a video call for both people. */
export function setVideoOn(on: boolean) {
  const e = getEngine();
  if (on) {
    e.enableVideo();
    e.setVideoEncoderConfiguration({ dimensions: { width: 480, height: 360 }, frameRate: 15, bitrate: 400 });
    e.enableLocalVideo(true);
    e.startPreview();
    e.muteLocalVideoStream(false);
    e.updateChannelMediaOptions({ publishCameraTrack: true, autoSubscribeVideo: true });
  } else {
    e.muteLocalVideoStream(true);
    e.enableLocalVideo(false);
    e.stopPreview();
    e.updateChannelMediaOptions({ publishCameraTrack: false });
  }
}

/** Touch up: smoother, brighter skin on my camera. */
export function setTouchUp(on: boolean) {
  getEngine().setBeautyEffectOptions(on, {
    lighteningContrastLevel: LighteningContrastLevel.LighteningContrastNormal,
    lighteningLevel: 0.5,
    smoothnessLevel: 0.6,
    rednessLevel: 0.1,
    sharpnessLevel: 0.3,
  });
}

/** Blur: blurs the room behind me so only I am clear. */
export function setBlur(on: boolean) {
  getEngine().enableVirtualBackground(
    on,
    { background_source_type: BackgroundSourceType.BackgroundBlur, blur_degree: BackgroundBlurDegree.BlurDegreeHigh },
    { modelType: SegModelType.SegModelAi, greenCapacity: 0.5 },
  );
}
