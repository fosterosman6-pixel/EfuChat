import { router, useLocalSearchParams } from 'expo-router';
import { useReduceMotion } from '../../lib/reduceMotion';
import { useEffect, useRef } from 'react';
import { Animated, BackHandler, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, T } from '../../components/ui';
import { RtcSurfaceView } from 'react-native-agora';
import { callClock, useCallSession } from '../../lib/callSession';
import { UserAvatar } from '../../components/UserAvatar';
import type { IconName } from '../../lib/icons';
import { colors, fonts } from '../../lib/theme';

const ENDED: Record<string, string> = { declined: 'Call declined', missed: 'No answer', cancelled: 'Call cancelled', ended: 'Call ended' };

export default function CallScreen() {
  const { id, answer } = useLocalSearchParams<{ id: string; answer?: string }>();
  const insets = useSafeAreaInsets();
  const s = useCallSession();
  const { call, connected, secs, muted, speaker, cameraOn, remoteUid, remoteVideo, outgoing, isVideo } = s;
  const status = call?.status;
  const pulse = useRef(new Animated.Value(0)).current;

  // This screen only shows the call; the call itself carries on when you go back or leave the app.
  useEffect(() => {
    if (id) s.open(id, answer === '1');
  }, [id, answer]); // eslint-disable-line react-hooks/exhaustive-deps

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

  if (status === 'accepted' && isVideo) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.navy }}>
        {remoteUid !== null && remoteVideo ? (
          <RtcSurfaceView canvas={{ uid: remoteUid }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        ) : (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
              <UserAvatar uid={otherUid} name={name || '?'} size={110} rounded={55} />
            </View>
            <T style={{ color: colors.soft }}>{connected ? 'Camera is off' : 'Connecting…'}</T>
          </View>
        )}
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16 }}>
          <T style={{ color: '#FFFFFF', fontSize: 18, fontFamily: fonts.extrabold }}>{name}</T>
          <T style={{ color: colors.lime, fontSize: 13, fontFamily: fonts.bold }}>{connected ? `${mmss} · Low-data video` : 'Connecting…'}</T>
        </View>
        {cameraOn && (
          <View style={{ position: 'absolute', top: insets.top + 70, right: 14, width: 104, height: 150, borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)', backgroundColor: colors.navy700 }}>
            <RtcSurfaceView canvas={{ uid: 0 }} zOrderMediaOverlay style={{ flex: 1 }} />
          </View>
        )}
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 20, paddingVertical: 14, borderRadius: 26, backgroundColor: 'rgba(10,34,83,0.78)', flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
          <Small icon="back" label="Minimise" on={false} onPress={minimize} />
          <Small icon="flip" label="Flip" on={false} onPress={s.flip} />
          <Small icon="videooff" label="Camera" on={!cameraOn} onPress={s.toggleCamera} />
          <Small icon="micoff" label="Mute" on={muted} onPress={s.toggleMute} />
          <Small icon="speaker" label="Speaker" on={speaker} onPress={s.toggleSpeaker} />
          <Pressable accessibilityRole="button" accessibilityLabel="End call" onPress={hangUp} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="hangup" color="#FFFFFF" size={28} />
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.navy, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 52, paddingHorizontal: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Minimise. The call keeps going" onPress={minimize} style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="back" color="#FFFFFF" size={26} />
        </Pressable>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Icon name={call?.kind === 'video' ? 'video' : 'phone'} color={colors.soft} size={18} />
          <T style={{ color: colors.soft, fontSize: 16 }}>{call?.kind === 'video' ? 'EfuChat video call' : 'EfuChat voice call'}</T>
        </View>
        <View style={{ width: 52 }} />
      </View>

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <View style={{ width: 190, height: 190, alignItems: 'center', justifyContent: 'center' }}>
          {(ringing || (status === 'accepted' && !connected)) && (
            <Animated.View
              style={{
                position: 'absolute',
                width: 190,
                height: 190,
                borderRadius: 95,
                borderWidth: 2,
                borderColor: colors.lime,
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
                transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.1] }) }],
              }}
            />
          )}
          <View style={{ width: 150, height: 150, borderRadius: 75, borderWidth: 3, borderColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
            <UserAvatar uid={otherUid} name={name || '?'} size={128} rounded={64} />
          </View>
        </View>
        <T style={{ color: '#FFFFFF', fontSize: 26, fontFamily: fonts.extrabold, textAlign: 'center', paddingHorizontal: 24 }}>{name}</T>
        <T style={{ color: status === 'accepted' && connected ? colors.lime : colors.soft, fontSize: 17, fontFamily: fonts.bold }}>{label}</T>
        {ringing && !outgoing && call?.kind === 'video' && <T style={{ color: colors.soft, fontSize: 12 }}>Uses about 4–6 MB a minute · Wi-Fi recommended</T>}
        {status === 'accepted' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="data" color={colors.soft} size={14} />
            <T style={{ color: colors.soft, fontSize: 15 }}>Low-data call · you can leave this screen</T>
          </View>
        )}
      </View>

      {ringing && !outgoing ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 32 }}>
          <Round icon="hangup" label="Decline" bg={colors.danger} onPress={hangUp} />
          {call?.kind === 'video' && (
            <Round
              icon="phone"
              label="Voice only"
              bg={colors.navy700}
              onPress={() => s.accept(true)}
            />
          )}
          <Round icon={call?.kind === 'video' ? 'video' : 'phone'} label="Accept" bg="#1F9D55" onPress={() => s.accept()} />
        </View>
      ) : (
        <View style={{ gap: 28 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 24 }}>
            <Toggle icon="speaker" label="Speaker" on={speaker} disabled={status !== 'accepted'} onPress={s.toggleSpeaker} />
            <Toggle icon="micoff" label="Mute" on={muted} disabled={status !== 'accepted'} onPress={s.toggleMute} />
          </View>
          <View style={{ alignItems: 'center' }}>
            <Round icon="hangup" label="End call" bg={colors.danger} onPress={hangUp} hideLabel />
          </View>
        </View>
      )}
    </View>
  );
}

function Round({ icon, label, bg, onPress, hideLabel }: { icon: IconName; label: string; bg: string; onPress: () => void; hideLabel?: boolean }) {
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} color="#FFFFFF" size={32} />
      </Pressable>
      {!hideLabel && <T style={{ color: '#FFFFFF', fontSize: 14, fontFamily: fonts.semibold }}>{label}</T>}
    </View>
  );
}

function Toggle({ icon, label, on, disabled, onPress }: { icon: IconName; label: string; on: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <View style={{ alignItems: 'center', gap: 8, opacity: disabled ? 0.4 : 1 }}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: on, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: on ? '#FFFFFF' : colors.navy700, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name={icon} color={on ? colors.navy : '#FFFFFF'} size={26} />
      </Pressable>
      <T style={{ color: colors.soft, fontSize: 13 }}>{label}</T>
    </View>
  );
}

function Small({ icon, label, on, onPress }: { icon: IconName; label: string; on: boolean; onPress: () => void }) {
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={onPress} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: on ? '#FFFFFF' : 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} color={on ? colors.navy : '#FFFFFF'} size={24} />
      </Pressable>
      <T style={{ color: '#FFFFFF', fontSize: 12 }}>{label}</T>
    </View>
  );
}
