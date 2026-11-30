import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dialog } from '../components/Dialog';
import { QrCode } from '../components/QrCode';
import { Button, IconButton, T } from '../components/ui';
import { openDirectChat, parseInviteCode } from '../lib/chats';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';
import type { UserProfile } from '../lib/types';
import { doc, getDoc } from '@react-native-firebase/firestore';
import { db } from '../lib/firebase';

/** My QR code is "efuchat://user/<uid>". Group invites are the invite link. */
const USER_PREFIX = 'efuchat://user/';

export default function Scan() {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const { tab: start } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'scan' | 'mine'>(start === 'mine' ? 'mine' : 'scan');
  const [perm, ask] = useCameraPermissions();
  const busy = useRef(false);

  async function onCode(data: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      const invite = parseInviteCode(data);
      if (invite) {
        router.replace({ pathname: '/join/[code]', params: { code: `${invite.chatId}.${invite.inviteId}.${invite.secret}` } });
        return;
      }
      if (data.startsWith(USER_PREFIX) && profile) {
        const uid = data.slice(USER_PREFIX.length).trim();
        if (/^[A-Za-z0-9]{6,40}$/.test(uid) && uid !== profile.uid) {
          const s = await getDoc(doc(db, 'users', uid));
          if (s.exists()) {
            const other = { uid, ...(s.data() as Omit<UserProfile, 'uid'>) } as UserProfile;
            const id = await openDirectChat(profile, other);
            router.replace({ pathname: '/chat/[id]', params: { id } });
            return;
          }
        }
      }
      dialog('Not an EfuChat code', 'Point the camera at an EfuChat QR code.', [{ text: 'OK', onPress: () => (busy.current = false) }]);
    } catch {
      dialog('Could not open it', 'Check your connection and try again.', [{ text: 'OK', onPress: () => (busy.current = false) }]);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center' }}>
        <IconButton name="back" label="Back" onPress={() => router.back()} />
        <T style={{ color: '#FFFFFF', fontSize: 20, fontFamily: fonts.extrabold }}>{tab === 'scan' ? 'Scan' : 'My code'}</T>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        {tab === 'scan' ? (
          perm?.granted ? (
            <View style={{ width: 300, height: 300, borderRadius: 24, overflow: 'hidden', borderWidth: 4, borderColor: colors.lime }}>
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => onCode(data)} />
            </View>
          ) : (
            <View style={{ gap: 14, alignItems: 'center' }}>
              <T style={{ color: '#FFFFFF', fontSize: 17, textAlign: 'center' }}>Allow the camera to scan EfuChat QR codes.</T>
              <Button title="Allow camera" onPress={() => ask()} />
            </View>
          )
        ) : profile ? (
          <View style={{ alignItems: 'center', gap: 14 }}>
            <QrCode value={`${USER_PREFIX}${profile.uid}`} size={260} />
            <T style={{ color: '#FFFFFF', fontSize: 18, fontFamily: fonts.bold }}>{profile.name}</T>
            <T style={{ color: colors.soft, fontSize: 15, textAlign: 'center' }}>Let a friend scan this to start a chat with you.</T>
          </View>
        ) : null}
      </View>
      {tab === 'scan' && <T style={{ color: '#FFFFFF', fontSize: 17, textAlign: 'center', paddingBottom: 12 }}>Point at an EfuChat QR code</T>}
      <View style={{ flexDirection: 'row', paddingBottom: insets.bottom }}>
        {(['scan', 'mine'] as const).map((k) => (
          <Pressable key={k} accessibilityRole="button" onPress={() => setTab(k)} style={{ flex: 1, paddingVertical: 18, alignItems: 'center', backgroundColor: tab === k ? colors.lime : colors.navy }}>
            <T style={{ fontSize: 17, fontFamily: fonts.extrabold, color: tab === k ? colors.navy : '#FFFFFF' }}>{k === 'scan' ? 'Scan' : 'My code'}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
