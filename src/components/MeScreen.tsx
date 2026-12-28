import { openBatterySettings, openFullScreenSettings } from '../../modules/efuchat-call-service/src';
import { pushStatus , unregisterPush } from '../lib/push';
import { dialog } from './Dialog';
import { useEffect, useState } from 'react';
import { signOut } from '@react-native-firebase/auth';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Linking, Modal, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WallpaperPicker, WALLPAPERS } from './Wallpaper';
import { Avatar, Card, Icon, IconButton, Row, SectionLabel, T, Tile, Toggle } from './ui';
import { auth } from '../lib/firebase';
import { subscribeMyCalls } from '../lib/calls';
import { followCounts } from '../lib/follows';
import { subscribeMyListings, subscribeSavedIds } from '../lib/market';
import { getShop, openNow, subscribeOrders, type Shop } from '../lib/orders';
import { subscribeUserPosts } from '../lib/posts';
import { PhotoViewer } from './PhotoViewer';
import { useLang } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { useSession } from '../lib/session';
import { shareLink } from '../lib/links';
import { colors, fonts } from '../lib/theme';

const chev = <Icon name="chev" color={colors.muted} size={18} />;
const CALLS_SEEN = 'efuchat.callsSeenAt';

export function MeScreen({ tab = false }: { tab?: boolean }) {
  const { profile, user } = useSession();
  const { lang, setLang } = useLang();
  const { dataSaver, setDataSaver, wallpaperFor, textSize, setTextSize } = usePrefs();
  const [tsOpen, setTsOpen] = useState(false);
  const [push, setPush] = useState<{ ok: boolean; reason?: string; fix?: 'settings' | 'fullScreen' | 'battery' } | null>(null);
  useEffect(() => {
    if (profile?.uid) pushStatus(profile.uid).then(setPush);
  }, [profile?.uid]);
  const [wp, setWp] = useState(false);
  const insets = useSafeAreaInsets();
  const me = profile?.uid ?? '';
  const [counts, setCounts] = useState({ posts: 0, reels: 0, followers: 0, following: 0 });
  const [saved, setSaved] = useState(0);
  const [shop, setShop] = useState<Shop | null>(null);
  const [onSale, setOnSale] = useState(0);
  const [newOrders, setNewOrders] = useState(0);
  const [missed, setMissed] = useState(0);
  const [photoOpen, setPhotoOpen] = useState(false);

  useEffect(() => {
    if (!me) return;
    followCounts(me).then((c) => setCounts((x) => ({ ...x, ...c })), () => {});
    getShop(me).then(setShop, () => {});
    const offs = [
      subscribeUserPosts(me, me, (p) => setCounts((x) => ({ ...x, posts: p.filter((q) => q.kind !== 'reel').length, reels: p.filter((q) => q.kind === 'reel').length }))),
      subscribeSavedIds(me, (ids) => setSaved(ids.size)),
      subscribeOrders(me, 'seller', (o) => setNewOrders((o ?? []).filter((x) => x.status === 'new').length)),
      subscribeMyCalls(me, (calls) => {
        AsyncStorage.getItem(CALLS_SEEN).then((v) => {
          const since = Number(v ?? 0);
          setMissed(calls.filter((c) => c.to === me && c.status === 'missed' && (c.createdAt?.toDate().getTime() ?? 0) > since).length);
        }, () => {});
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [me]);
  useEffect(() => (me ? subscribeMyListings(me, (l) => setOnSale(l.filter((x) => x.status === 'live').length)) : undefined), [me]);
  const open = openNow(shop);

  function openCalls() {
    AsyncStorage.setItem(CALLS_SEEN, String(Date.now())).catch(() => {});
    setMissed(0);
    router.push('/calls');
  }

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
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + 6, paddingBottom: 10, borderBottomLeftRadius: 22, borderBottomRightRadius: 22, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: tab ? 14 : 0, paddingRight: 6 }}>
          {!tab && <IconButton name="back" label="Back" onPress={() => router.back()} />}
          <T style={{ flex: 1, color: '#FFFFFF', fontSize: 24, fontFamily: fonts.extrabold }}>Me</T>
          <IconButton name="qr" label="My QR code" onPress={() => router.push({ pathname: '/scan', params: { tab: 'mine' } })} />
        </View>
      </View>

      <ScrollView style={{ backgroundColor: colors.surface100 }} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={{ backgroundColor: '#FFFFFF', margin: 12, marginBottom: 0, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: '#E9EDF4', gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable accessibilityRole="imagebutton" accessibilityLabel="Your photo. Open" onPress={() => setPhotoOpen(true)} style={{ borderWidth: 3, borderColor: colors.lime, borderRadius: 999, padding: 2 }}>
              <Avatar name={profile?.name ?? 'Me'} size={66} rounded={999} uri={profile?.photoURL} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ fontSize: 21, fontFamily: fonts.extrabold }} numberOfLines={1}>
                {profile?.name}
              </T>
              <T style={{ color: colors.muted, fontSize: 15 }} numberOfLines={1}>
                {[user?.phoneNumber, profile?.about].filter(Boolean).join(' · ')}
              </T>
              {!!profile?.town && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <Icon name="pin" color={colors.lime600} size={15} />
                  <T style={{ color: colors.lime600, fontSize: 15, fontFamily: fonts.bold }}>{profile.town}</T>
                </View>
              )}
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', borderTopWidth: 1, borderColor: colors.surface100, paddingTop: 10 }}>
            {([['Posts', counts.posts], ['Reels', counts.reels], ['Followers', counts.followers], ['Following', counts.following]] as [string, number][]).map(([k, n]) => (
              <View key={k} style={{ alignItems: 'center' }}>
                <T style={{ fontSize: 20, fontFamily: fonts.extrabold }}>{n.toLocaleString('en-US')}</T>
                <T style={{ color: colors.muted, fontSize: 14 }}>{k}</T>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable accessibilityRole="button" onPress={() => me && router.push({ pathname: '/profile/[uid]', params: { uid: me } })} style={{ flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontFamily: fonts.extrabold, color: colors.navy, fontSize: 16 }} fit numberOfLines={1}>View my profile</T>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push('/edit-profile')} style={{ flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: colors.surface100, alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontFamily: fonts.extrabold, fontSize: 16 }} fit numberOfLines={1}>Edit profile</T>
            </Pressable>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12, marginTop: 8, marginHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: '#E9EDF4', backgroundColor: '#FFFFFF' }}>
          <Quick icon="wallet" title="Wallet" sub="Send money · history" onPress={() => router.push('/wallet')} />
          <Quick
            icon="store"
            title="My shop"
            badge={newOrders ? `${newOrders} new` : undefined}
            sub={`${open === null ? '' : open ? 'Open now · ' : 'Closed now · '}${onSale} on sale`}
            onPress={() => router.push('/my-shop')}
          />
          <Quick icon="bookmark" title="Saved" sub={saved === 1 ? '1 item' : `${saved} items`} onPress={() => router.push('/saved')} />
          <Quick icon="phone" title="Calls" badge={missed ? String(missed) : undefined} sub={missed ? `${missed} missed ${missed === 1 ? 'call' : 'calls'}` : 'Voice and video calls'} onPress={openCalls} />
        </View>

        <SectionLabel>YOU</SectionLabel>
        <Card>
          <Row left={<Tile name="lock" bg={colors.lime100} fg={colors.navy} />} title="Privacy and security" subtitle="Last seen, read ticks, calls, app lock, encryption PIN" right={chev} onPress={() => router.push('/privacy')} last />
        </Card>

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
          <Row left={<Tile name="help" bg={colors.surface100} fg={colors.navy} />} title="Help" subtitle="Questions and support" right={chev} onPress={() => router.push('/help')} />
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
        <T style={{ textAlign: 'center', color: colors.muted, fontSize: 14, marginTop: 14 }}>
          {`EfuChat · version ${Constants.expoConfig?.version ?? ''} (${(process.env.EXPO_PUBLIC_BUILD ?? 'dev').slice(0, 7)})`}
        </T>
      </ScrollView>
      <WallpaperPicker visible={wp} onClose={() => setWp(false)} />
      <PhotoViewer
        uri={profile?.photoURL}
        name={profile?.name ?? ''}
        uid={profile?.uid}
        visible={photoOpen}
        onClose={() => setPhotoOpen(false)}
        onChange={() => {
          setPhotoOpen(false);
          router.push('/edit-profile');
        }}
      />
      <Modal visible={tsOpen} transparent animationType="slide" onRequestClose={() => setTsOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(10,34,83,0.45)' }} onPress={() => setTsOpen(false)} accessibilityLabel="Close" />
        <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32, gap: 16 }}>
          <T style={{ fontFamily: fonts.bold, fontSize: 18 }}>Text size</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {(['normal', 'large', 'xl'] as const).map((s) => {
              const on = textSize === s;
              const label = s === 'xl' ? 'Extra large' : s === 'large' ? 'Large' : 'Normal';
              return (
                <Pressable
                  key={s}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={label}
                  onPress={() => setTextSize(s)}
                  style={{ flex: 1, alignItems: 'center', gap: 8 }}
                >
                  <View style={{ alignSelf: 'stretch', height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.navy : '#FFFFFF', borderWidth: on ? 0 : 1, borderColor: colors.line }}>
                    <Text style={{ fontFamily: fonts.extrabold, fontSize: s === 'xl' ? 30 : s === 'large' ? 25 : 20, color: on ? '#FFFFFF' : colors.ink }}>Aa</Text>
                  </View>
                  <T style={{ fontSize: 15, fontFamily: on ? fonts.bold : fonts.regular }}>{label}</T>
                </Pressable>
              );
            })}
          </View>
          <T style={{ fontSize: 14, color: colors.muted }}>Your phone's own font size setting still applies on top.</T>
        </View>
      </Modal>
    </View>
  );
}

function Quick({ icon, title, sub, badge, onPress }: { icon: 'wallet' | 'store' | 'bookmark' | 'phone'; title: string; sub: string; badge?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${badge ? `${badge}. ` : ''}${sub}`}
      onPress={onPress}
      style={({ pressed }) => ({ width: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, backgroundColor: pressed ? colors.lime100 : colors.surface100, borderRadius: 14, padding: 10 })}
    >
      <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.lime100, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} color={colors.navy} size={22} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T style={{ fontFamily: fonts.extrabold, fontSize: 16, flexShrink: 1 }} numberOfLines={1}>{title}</T>
          {!!badge && (
            <View style={{ paddingHorizontal: 7, borderRadius: 999, backgroundColor: colors.danger }}>
              <T style={{ color: '#FFFFFF', fontSize: 13, fontFamily: fonts.extrabold }}>{badge}</T>
            </View>
          )}
        </View>
        <T style={{ fontSize: 14, color: colors.muted }} numberOfLines={1}>{sub}</T>
      </View>
    </Pressable>
  );
}
