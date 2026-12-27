import { openBatterySettings, openFullScreenSettings } from '../../modules/efuchat-call-service/src';
import { pushStatus, unregisterPush } from '../lib/push';
import { dialog } from '../components/Dialog';
import { useEffect, useState } from 'react';
import { signOut } from '@react-native-firebase/auth';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { Linking, Modal, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WallpaperPicker, WALLPAPERS } from '../components/Wallpaper';
import { Card, Icon, IconButton, Row, SectionLabel, T, Tile, Toggle } from '../components/ui';
import { auth } from '../lib/firebase';
import { useLang } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { useSession } from '../lib/session';
import { shareLink } from '../lib/links';
import { colors, fonts } from '../lib/theme';

const chev = <Icon name="chev" color={colors.muted} size={18} />;

/** Settings: the rows that used to sit under Me (app preferences, support, sign out). */
export default function Settings() {
  const { profile } = useSession();
  const { lang, setLang } = useLang();
  const insets = useSafeAreaInsets();
  const { dataSaver, setDataSaver, wallpaperFor, textSize, setTextSize } = usePrefs();
  const [tsOpen, setTsOpen] = useState(false);
  const [wp, setWp] = useState(false);
  const [push, setPush] = useState<{ ok: boolean; reason?: string; fix?: 'settings' | 'fullScreen' | 'battery' } | null>(null);
  useEffect(() => {
    if (profile?.uid) pushStatus(profile.uid).then(setPush);
  }, [profile?.uid]);

  function confirmSignOut() {
    dialog('Sign out?', 'You can sign in again with your phone number.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          if (profile?.uid) await unregisterPush(profile.uid);
          await signOut(auth);
          router.replace('/welcome');
        },
      },
    ]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
      <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + 6, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 0, paddingRight: 6 }}>
          <IconButton name="back" label="Back" onPress={() => router.back()} />
          <T style={{ flex: 1, color: '#FFFFFF', fontSize: 24, fontFamily: fonts.displayXb }}>Settings</T>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <SectionLabel>APP</SectionLabel>
        <Card>
          <Row
            left={<Tile name="data" bg={colors.surface100} fg={colors.navy} />}
            title="Data saver"
            subtitle="Smaller photos, media only when you tap"
            right={<Toggle value={dataSaver} onChange={setDataSaver} label="Data saver" />}
          />
          <Row
            left={<Tile name="globe" bg={colors.surface100} fg={colors.navy} />}
            title="Language"
            subtitle={lang === 'ny' ? 'Chichewa' : 'English'}
            right={chev}
            onPress={() => setLang(lang === 'ny' ? 'en' : 'ny')}
          />
          <Row
            left={<Tile name="text" bg={colors.surface100} fg={colors.navy} />}
            title="Text size"
            subtitle={textSize === 'xl' ? 'Extra large' : textSize === 'large' ? 'Large' : 'Normal'}
            right={chev}
            onPress={() => setTsOpen(true)}
          />
          <Row left={<Tile name="palette" bg={colors.surface100} fg={colors.navy} />} title="Chat wallpaper" subtitle={WALLPAPERS.find((w) => w.name === wallpaperFor())?.label} right={chev} onPress={() => setWp(true)} />
          <Row
            left={<Tile name="bell" bg={push?.ok === false ? colors.dangerTint : colors.surface100} fg={push?.ok === false ? colors.danger : colors.navy} />}
            title="Notifications and ringing"
            subtitle={push === null ? 'Checking…' : push.ok ? 'On: calls ring and messages pop up' : 'Not working: tap to fix'}
            right={chev}
            onPress={async () => {
              if (!profile) return;
              const r = await pushStatus(profile.uid);
              setPush(r);
              if (r.ok) dialog('Notifications are on', 'Calls will ring and messages will pop up on this phone.');
              else
                dialog('Calls may not ring', r.reason ?? 'Try again.', [
                  {
                    text: r.fix === 'fullScreen' ? 'Allow full screen' : r.fix === 'battery' ? 'Allow in background' : 'Open phone settings',
                    onPress: () => (r.fix === 'fullScreen' ? openFullScreenSettings() : r.fix === 'battery' ? openBatterySettings() : Linking.openSettings()),
                  },
                  { text: 'Close', style: 'cancel' },
                ]);
            }}
            last
          />
        </Card>

        <SectionLabel>SUPPORT</SectionLabel>
        <Card>
          <Row left={<Tile name="doc" bg={colors.surface100} fg={colors.navy} />} title="Terms and privacy" subtitle="Your rights and how we use data" right={chev} onPress={() => router.push('/terms')} />
          <Row
            left={<Tile name="share" bg={colors.surface100} fg={colors.navy} />}
            title="Invite friends"
            subtitle="Share EfuChat with people you know"
            right={chev}
            onPress={() => Share.share({ message: `Join me on EfuChat: chat, market and send money in Malawi. ${shareLink.app()}` }).catch(() => {})}
            last
          />
        </Card>

        <View style={{ height: 12 }} />
        <Card>
          <Row left={<Tile name="logout" bg={colors.dangerTint} fg={colors.danger} />} title="Sign out" danger onPress={confirmSignOut} last />
        </Card>
        <T style={{ textAlign: 'center', color: colors.muted, fontSize: 15, marginTop: 14 }}>
          {`EfuChat · version ${Constants.expoConfig?.version ?? ''} (${(process.env.EXPO_PUBLIC_BUILD ?? 'dev').slice(0, 7)})`}
        </T>
      </ScrollView>

      <WallpaperPicker visible={wp} onClose={() => setWp(false)} />
      <Modal visible={tsOpen} transparent animationType="slide" onRequestClose={() => setTsOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(10,34,83,0.45)' }} onPress={() => setTsOpen(false)} accessibilityLabel="Close" />
        <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32, gap: 16 }}>
          <T style={{ fontFamily: fonts.display, fontSize: 18 }}>Text size</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {(['normal', 'large', 'xl'] as const).map((s) => {
              const on = textSize === s;
              const label = s === 'xl' ? 'Extra large' : s === 'large' ? 'Large' : 'Normal';
              return (
                <Pressable key={s} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => setTextSize(s)} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
                  <View style={{ alignSelf: 'stretch', height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.navy : '#FFFFFF', borderWidth: on ? 0 : 1, borderColor: colors.line }}>
                    <Text style={{ fontFamily: fonts.extrabold, fontSize: s === 'xl' ? 30 : s === 'large' ? 25 : 20, color: on ? '#FFFFFF' : colors.ink }}>Aa</Text>
                  </View>
                  <T style={{ fontSize: 15, fontFamily: on ? fonts.bold : fonts.regular }}>{label}</T>
                </Pressable>
              );
            })}
          </View>
          <T style={{ fontSize: 15, color: colors.muted }}>Your phone's own font size setting still applies on top.</T>
        </View>
      </Modal>
    </View>
  );
}
