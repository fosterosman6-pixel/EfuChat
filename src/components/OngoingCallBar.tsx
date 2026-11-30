import { router, usePathname } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { callClock, useCallSession } from '../lib/callSession';
import { colors, fonts } from '../lib/theme';
import { Icon, T } from './ui';

/** Green bar over every screen while a call goes on with its screen closed: tap to go back to the call. */
export function OngoingCallBar() {
  const s = useCallSession();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  if (!s.live || !s.call || !s.id || path.startsWith('/call/')) return null;
  const name = s.outgoing ? s.call.toName : s.call.fromName;
  const ringing = s.call.status === 'ringing';
  const text = ringing ? (s.outgoing ? `Calling ${name}…` : `${name} is calling`) : `${name} · ${s.connected ? callClock(s.secs) : 'Connecting…'}`;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${text}. Tap to return to the call`}
        onPress={() => router.push({ pathname: '/call/[id]', params: { id: s.id! } })}
        style={{ paddingTop: insets.top + 4, paddingBottom: 10, paddingHorizontal: 14, backgroundColor: '#1F9D55', flexDirection: 'row', alignItems: 'center', gap: 10 }}
      >
        <Icon name={s.call.kind === 'video' ? 'video' : 'phone'} color="#FFFFFF" size={20} />
        <T style={{ flex: 1, color: '#FFFFFF', fontFamily: fonts.extrabold, fontSize: 16 }} numberOfLines={1}>{text}</T>
        <T style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 15 }}>Tap to return</T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ringing && !s.outgoing ? 'Decline' : 'End call'}
          onPress={s.hangUp}
          hitSlop={8}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="hangup" color="#FFFFFF" size={20} />
        </Pressable>
      </Pressable>
    </View>
  );
}
