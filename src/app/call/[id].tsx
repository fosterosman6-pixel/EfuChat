import { router, useLocalSearchParams } from 'expo-router';
import { useReduceMotion } from '../../lib/reduceMotion';
import { useEffect, useRef } from 'react';
import { Animated, BackHandler, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, T } from '../../components/ui';
import { RtcSurfaceView } from 'react-native-agora';
import { WallpaperFill } from '../../components/Wallpaper';
import { callOverLockScreen, cancelIncomingRing } from '../../../modules/efuchat-call-service/src';
import { directChatId } from '../../lib/chats';
import { useSession } from '../../lib/session';
import { callClock, useCallSession } from '../../lib/callSession';
import { UserAvatar } from '../../components/UserAvatar';
import type { IconName } from '../../lib/icons';
import { colors, fonts } from '../../lib/theme';

const ENDED: Record<string, string> = { declined: 'Call declined', missed: 'No answer', cancelled: 'Call cancelled', ended: 'Call ended' };

export default function CallScreen() {
  const { id, answer, decline } = useLocalSearchParams<{ id: string; answer?: string; decline?: string }>();
  const insets = useSafeAreaInsets();
  const s = useCallSession();
  const { profile } = useSession();
  const { call, connected, secs, muted, speaker, remoteUid, remoteVideo, outgoing, videoOn, touchUp, blur } = s;
  const status = call?.status;
  const pulse = useRef(new Animated.Value(0)).current;

  // This screen only shows the call; the call itself carries on when you go back or leave the app.
  useEffect(() => {
    if (!id) return;
    cancelIncomingRing(id);
    s.open(id, answer === '1');
  }, [id, answer]); // eslint-disable-line react-hooks/exhaustive-deps

  // Decline tapped on the ringing notification: decline as soon as the call has loaded.
  const declined = useRef(false);
  useEffect(() => {
    if (decline !== '1' || declined.current || s.call?.id !== id || s.call?.status !== 'ringing') return;
    declined.current = true;
    s.hangUp();
  }, [decline, id, s.call?.id, s.call?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opened over the lock screen from the ringing notification: stop showing over it when the screen closes.
  useEffect(() => () => callOverLockScreen(false), []);

  // Ringing pulse around the photo.
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1400, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  // Close the screen shortly after the call finishes.
  useEffect(() => {
    if (!status || status === 'ringing' || status === 'accepted') return;
    const timer = setTimeout(() => router.canGoBack() && router.back(), 1500);
    return () => clearTimeout(timer);
  }, [status]);

  /** Back keeps the call going; a green bar at the top of the app brings you back. */
  const minimize = () => (router.canGoBack() ? router.back() : router.replace('/home'));
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      minimize();
      return true;
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const hangUp = () => (call ? s.hangUp() : router.back());
  const otherUid = call ? (outgoing ? call.to : call.from) : undefined;

  const name = call ? (outgoing ? call.toName : call.fromName) : '';
  const mmss = callClock(secs);
  const label = !call
    ? 'Connecting…'
    : status === 'ringing'
      ? outgoing ? 'Ringing…' : call.kind === 'video' ? 'Incoming video call' : 'Incoming voice call'
      : status === 'accepted'
        ? connected ? mmss : 'Connecting…'
        : ENDED[status ?? 'ended'];
  const ringing = status === 'ringing';
  const incoming = ringing && !outgoing;
  const accepted = status === 'accepted';
  /** Show the video layout: video call ringing out (my camera), or either camera on during the call. */
  const videoLayout = (call?.kind === 'video' && outgoing && ringing) || (accepted && (videoOn || remoteVideo));
  const them = remoteUid !== null && remoteVideo;

  function openChat() {
    if (!call || !profile || !otherUid) return;
    router.push({ pathname: '/chat/[id]', params: { id: directChatId(profile.uid, otherUid) } });
  }
  function sendMoney() {
    if (!call || !otherUid) return;
    router.push({ pathname: '/send-money', params: { uid: otherUid, name } });
  }

  const top = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: insets.top + 8, gap: 10 }}>
      <Circle icon="back" label="Minimise. The call keeps going" onPress={minimize} />
      <View style={{ flex: 1, alignItems: videoLayout && accepted ? 'flex-start' : 'center' }}>
        {(!videoLayout || accepted) && (
          <>
            <T style={{ color: '#FFFFFF', fontSize: 22, fontFamily: fonts.extrabold }} numberOfLines={1}>{name}</T>
            <T style={{ color: accepted && connected ? colors.lime : colors.soft, fontSize: 17, fontFamily: fonts.bold }}>
              {accepted && connected && videoLayout ? `${mmss} · low-data video` : label}
            </T>
          </>
        )}
      </View>
      <Circle icon="person" label="Add person (group calls are coming)" onPress={() => {}} dim />
    </View>
  );

  // ---------- Incoming: answer or decline ----------
  if (incoming) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.navy }}>
        <WallpaperFill name="night" id="callbg" />
        {top}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
          <Photo uid={otherUid} name={name} pulse={pulse} ringing />
          <T style={{ color: colors.soft, fontSize: 17 }}>{call?.kind === 'video' ? 'Uses about 4–6 MB a minute · Wi-Fi is best' : 'Low-data call'}</T>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 24, paddingBottom: insets.bottom + 36 }}>
          <Btn icon="hangup" label="Decline" bg={colors.danger} onPress={hangUp} big />
          {call?.kind === 'video' && <Btn icon="phone" label="Voice only" onPress={() => s.accept(true)} big />}
          <Btn icon={call?.kind === 'video' ? 'video' : 'phone'} label="Accept" bg="#1F9D55" onPress={() => s.accept()} big />
        </View>
      </View>
    );
  }

  // ---------- Video layout ----------
  if (videoLayout) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {them ? (
          <RtcSurfaceView canvas={{ uid: remoteUid! }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        ) : videoOn ? (
          <RtcSurfaceView canvas={{ uid: 0 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        ) : (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.navy }} />
        )}
        {top}
        {!accepted && (
          <View style={{ alignItems: 'center', gap: 8, marginTop: 24 }}>
            <View style={{ borderWidth: 3, borderColor: colors.lime, borderRadius: 60 }}>
              <UserAvatar uid={otherUid} name={name || '?'} size={110} rounded={55} />
            </View>
            <T style={{ color: '#FFFFFF', fontSize: 26, fontFamily: fonts.extrabold, textShadowColor: '#000', textShadowRadius: 6 }}>{name}</T>
            <T style={{ color: '#FFFFFF', fontSize: 18, textShadowColor: '#000', textShadowRadius: 6 }}>{label}</T>
          </View>
        )}
        {accepted && !them && (
          <View style={{ position: 'absolute', top: insets.top + 120, left: 0, right: 0, alignItems: 'center', gap: 8 }}>
            {!videoOn && <UserAvatar uid={otherUid} name={name || '?'} size={130} rounded={65} />}
            <T style={{ color: '#FFFFFF', fontSize: 16, textShadowColor: '#000', textShadowRadius: 6 }}>{connected ? `${name.split(' ')[0]}'s camera is off` : 'Connecting…'}</T>
          </View>
        )}
        {them && videoOn && (
          <View style={{ position: 'absolute', top: insets.top + 80, right: 14, width: 108, height: 156, borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.8)', backgroundColor: colors.navy700 }}>
            <RtcSurfaceView canvas={{ uid: 0 }} zOrderMediaOverlay style={{ flex: 1 }} />
          </View>
        )}
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 22, gap: 14 }}>
          {videoOn && (
            <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14 }}>
              <Chip label="Touch up" on={touchUp} onPress={s.toggleTouchUp} />
              <Chip label="Blur" on={blur} onPress={s.toggleBlur} />
            </View>
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 6 }}>
            <Btn icon={videoOn ? 'video' : 'videooff'} label="Camera" on={videoOn} onPress={s.toggleVideo} />
            <Btn icon="micoff" label="Mute" on={muted} onPress={s.toggleMute} disabled={!accepted} />
            <Btn icon="flip" label="Flip" onPress={s.flip} disabled={!videoOn} />
            <Btn icon="speaker" label="Speaker" on={speaker} onPress={s.toggleSpeaker} disabled={!accepted} />
            <Btn icon="hangup" label="End" bg={colors.danger} onPress={hangUp} />
          </View>
        </View>
      </View>
    );
  }

  // ---------- Voice layout ----------
  return (
    <View style={{ flex: 1, backgroundColor: colors.navy }}>
      <WallpaperFill name="night" id="callbg" />
      {top}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <Photo uid={otherUid} name={name} pulse={pulse} ringing={ringing || (accepted && !connected)} />
        <T style={{ color: colors.soft, fontSize: 16, textAlign: 'center', paddingHorizontal: 24 }}>
          {accepted ? 'Low-data call · you can leave this screen, the call keeps going' : 'Low-data call'}
        </T>
      </View>
      <View style={{ marginHorizontal: 14, marginBottom: insets.bottom + 18, paddingVertical: 20, borderRadius: 30, backgroundColor: 'rgba(6,18,46,0.88)', gap: 18 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <Btn icon="speaker" label="Speaker" on={speaker} onPress={s.toggleSpeaker} disabled={!accepted} />
          <Btn icon="video" label="Video" onPress={s.toggleVideo} disabled={!accepted} />
          <Btn icon="micoff" label="Mute" on={muted} onPress={s.toggleMute} disabled={!accepted} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <Btn icon="chat" label="Message" onPress={openChat} />
          <Btn icon="wallet" label="Send money" onPress={sendMoney} />
          <Btn icon="hangup" label="End" bg={colors.danger} onPress={hangUp} />
        </View>
      </View>
    </View>
  );
}

function Photo({ uid, name, pulse, ringing }: { uid?: string; name: string; pulse: Animated.Value; ringing: boolean }) {
  return (
    <View style={{ width: 250, height: 250, alignItems: 'center', justifyContent: 'center' }}>
      {ringing && (
        <Animated.View
          style={{
            position: 'absolute',
            width: 250,
            height: 250,
            borderRadius: 125,
            borderWidth: 3,
            borderColor: colors.lime,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.08] }) }],
          }}
        />
      )}
      <View style={{ borderWidth: 4, borderColor: colors.lime, borderRadius: 110, padding: 3 }}>
        <UserAvatar uid={uid} name={name || '?'} size={200} rounded={100} />
      </View>
    </View>
  );
}

function Circle({ icon, label, onPress, dim }: { icon: IconName; label: string; onPress: () => void; dim?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={dim} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', opacity: dim ? 0.45 : 1 }}>
      <Icon name={icon} color="#FFFFFF" size={24} />
    </Pressable>
  );
}

function Btn({ icon, label, onPress, on, bg, disabled, big }: { icon: IconName; label: string; onPress: () => void; on?: boolean; bg?: string; disabled?: boolean; big?: boolean }) {
  const size = big ? 76 : 60;
  return (
    <View style={{ flex: 1, maxWidth: 104, alignItems: 'center', gap: 8, opacity: disabled ? 0.4 : 1 }}>
      <Pressable
        accessibilityRole={on === undefined ? 'button' : 'switch'}
        accessibilityLabel={label}
        accessibilityState={on === undefined ? { disabled } : { checked: on, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg ?? (on ? '#FFFFFF' : 'rgba(255,255,255,0.14)'), alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name={icon} color={on && !bg ? colors.navy : '#FFFFFF'} size={big ? 32 : 28} />
      </Pressable>
      <T style={{ color: '#FFFFFF', fontSize: 15, fontFamily: fonts.semibold }} fit numberOfLines={1}>{label}</T>
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} onPress={onPress} style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999, backgroundColor: on ? colors.lime : 'rgba(10,34,83,0.72)' }}>
      <T style={{ fontFamily: fonts.bold, fontSize: 15, color: on ? colors.navy : '#FFFFFF' }}>{`${on ? '✓ ' : ''}${label}`}</T>
    </Pressable>
  );
}
