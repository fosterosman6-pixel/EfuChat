import {
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import {
  OpenSans_400Regular,
  OpenSans_600SemiBold,
  OpenSans_700Bold,
  OpenSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/open-sans';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { AppLock } from '../components/AppLock';
import { EncryptionGate } from '../components/EncryptionGate';
import { subscribeIncoming } from '../lib/calls';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LangProvider } from '../lib/i18n';
import { PrefsProvider } from '../lib/prefs';
import { usePresence } from '../lib/presence';
import { usePush } from '../lib/push';
import { SessionProvider, useSession } from '../lib/session';
import { colors } from '../lib/theme';
import { DialogHost } from '../components/Dialog';
import { onCallNotificationPress } from '../lib/callRinger';
import { CallSessionProvider, useCallSession } from '../lib/callSession';
import { OngoingCallBar } from '../components/OngoingCallBar';

export default function RootLayout() {
  const [loaded] = useFonts({ OpenSans_400Regular, OpenSans_600SemiBold, OpenSans_700Bold, OpenSans_800ExtraBold, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.navy }} />;

  return (
    <SafeAreaProvider>
      <LangProvider>
        <PrefsProvider>
          <SessionProvider>
            <CallSessionProvider>
            <Presence />
            <IncomingCalls />
            <AppLock />
            <EncryptionGate />
            <DialogHost />
            <StatusBar style="light" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface100 } }}>
              <Stack.Screen name="create" options={{ presentation: 'transparentModal', animation: 'fade' }} />
              <Stack.Screen name="story/[uid]" options={{ animation: 'fade', contentStyle: { backgroundColor: colors.navy } }} />
              <Stack.Screen name="new-story" options={{ animation: 'slide_from_bottom' }} />
              <Stack.Screen name="send-photos" options={{ animation: 'slide_from_bottom', contentStyle: { backgroundColor: '#000' } }} />
              <Stack.Screen name="photo" options={{ animation: 'fade', contentStyle: { backgroundColor: '#000' } }} />
              <Stack.Screen name="call/[id]" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: colors.navy } }} />
            </Stack>
            <OngoingCallBar />
            </CallSessionProvider>
          </SessionProvider>
        </PrefsProvider>
      </LangProvider>
    </SafeAreaProvider>
  );
}

function Presence() {
  const { profile } = useSession();
  usePresence(profile?.uid, profile?.privacy?.lastSeen === 'nobody');
  usePush(profile?.uid);
  return null;
}

/** Opens the call screen when someone rings me while the app is open. */
function IncomingCalls() {
  const { profile } = useSession();
  const path = usePathname();
  const shown = useRef(new Set<string>());
  const onCall = useRef(false);
  const session = useCallSession();
  // Already in a call (even with the call screen closed): a second call does not take over the screen.
  onCall.current = path.startsWith('/call/') || session.live;

  // Opened (or tapped) from the full-screen call notification.
  useEffect(() => {
    if (!profile?.uid) return;
    const go = (callId: string, answer: boolean) => {
      shown.current.add(callId);
      router.push({ pathname: '/call/[id]', params: { id: callId, ...(answer ? { answer: '1' } : {}) } });
    };
    return onCallNotificationPress((callId, answer) => {
      if (!shown.current.has(callId) || answer) go(callId, answer);
    });
  }, [profile?.uid]);

  useEffect(() => {
    if (!profile?.uid) return;
    return subscribeIncoming(profile.uid, (calls) => {
      const c = calls[0];
      if (!c || shown.current.has(c.id) || onCall.current) return;
      shown.current.add(c.id);
      router.push({ pathname: '/call/[id]', params: { id: c.id } });
    });
  }, [profile?.uid]);
  return null;
}
