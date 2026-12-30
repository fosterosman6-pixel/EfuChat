import { useBarScroll } from '../lib/barVisibility';
import { dialog } from './Dialog';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Card, Icon, IconButton, Row, T, Tile } from './ui';
import { subscribeMyCalls } from '../lib/calls';
import { followCounts } from '../lib/follows';
import { subscribeOrders } from '../lib/orders';
import { subscribeUserPosts } from '../lib/posts';
import { PhotoViewer } from './PhotoViewer';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';

const chev = <Icon name="chev" color={colors.muted} size={18} />;
const CALLS_SEEN = 'efuchat.callsSeenAt';

/** 2400 shows as 2.4K, as in the mockup. */
function fmt(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString('en-US');
}

export function MeScreen({ tab = false }: { tab?: boolean }) {
  const barScroll = useBarScroll();
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const me = profile?.uid ?? '';
  const [counts, setCounts] = useState({ posts: 0, reels: 0, followers: 0, following: 0 });
  const [newOrders, setNewOrders] = useState(0);
  const [missed, setMissed] = useState(0);
  const [photoOpen, setPhotoOpen] = useState(false);

  useEffect(() => {
    if (!me) return;
    followCounts(me).then((c) => setCounts((x) => ({ ...x, ...c })), () => {});
    const offs = [
      subscribeUserPosts(me, me, (p) => setCounts((x) => ({ ...x, posts: p.filter((q) => q.kind !== 'reel').length, reels: p.filter((q) => q.kind === 'reel').length }))),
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

  function openCalls() {
    AsyncStorage.setItem(CALLS_SEEN, String(Date.now())).catch(() => {});
    setMissed(0);
    router.push('/calls');
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + 6, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: tab ? 14 : 0, paddingRight: 6 }}>
          {!tab && <IconButton name="back" label="Back" onPress={() => router.back()} />}
          <View style={{ flex: 1 }}>
            <T style={{ color: '#FFFFFF', fontSize: 28, fontFamily: fonts.displayXb }}>Me</T>
            <T style={{ color: colors.soft, fontSize: 14 }}>Your profile and settings</T>
          </View>
          <IconButton name="bell" label="Notifications" onPress={() => router.push('/notifications')} />
          <IconButton
            name="dots"
            label="More"
            onPress={() =>
              dialog('Me', undefined, [
                { text: 'My QR code', onPress: () => router.push({ pathname: '/scan', params: { tab: 'mine' } }) },
                { text: 'Settings', onPress: () => router.push('/settings') },
                { text: 'Cancel', style: 'cancel' },
              ])
            }
          />
        </View>
      </View>

      <ScrollView onScroll={barScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: insets.bottom + 110 }}>
        <View style={{ backgroundColor: '#FFFFFF', padding: 14, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable accessibilityRole="imagebutton" accessibilityLabel="Your photo. Open" onPress={() => setPhotoOpen(true)} style={{ borderWidth: 3, borderColor: colors.lime, borderRadius: 999, padding: 2 }}>
              <Avatar name={profile?.name ?? 'Me'} size={66} rounded={999} uri={profile?.photoURL} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <T style={{ fontSize: 22, fontFamily: fonts.displayXb, flexShrink: 1 }} numberOfLines={1}>
                  {profile?.name}
                </T>
                {profile?.verified && <Icon name="verified" color={colors.verified} size={20} />}
              </View>
              <T style={{ color: colors.muted, fontSize: 15 }} numberOfLines={1}>
                {profile?.about ?? ''}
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
                <T style={{ fontSize: 22, fontFamily: fonts.display }}>{fmt(n)}</T>
                <T style={{ color: colors.muted, fontSize: 15 }}>{k}</T>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable accessibilityRole="button" onPress={() => me && router.push({ pathname: '/profile/[uid]', params: { uid: me } })} style={{ flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: colors.lime, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Icon name="person" color={colors.navy} size={18} />
              <T style={{ fontFamily: fonts.display, color: colors.navy, fontSize: 16 }} fit numberOfLines={1}>View my profile</T>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push('/edit-profile')} style={{ flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: colors.surface100, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Icon name="edit" color={colors.navy} size={18} />
              <T style={{ fontFamily: fonts.display, fontSize: 16 }} fit numberOfLines={1}>Edit profile</T>
            </Pressable>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12, marginTop: 8, backgroundColor: '#FFFFFF' }}>
          <Quick icon="wallet" title="Wallet" sub="Balance & payments" onPress={() => router.push('/wallet')} />
          <Quick icon="store" title="My shop" badge={newOrders ? `${newOrders} new` : undefined} sub="Manage listings" onPress={() => router.push('/my-shop')} />
          <Quick icon="bookmark" title="Saved" sub="Items you saved" onPress={() => router.push('/saved')} />
          <Quick icon="phone" title="Calls" badge={missed ? String(missed) : undefined} sub={missed ? `${missed} missed ${missed === 1 ? 'call' : 'calls'}` : 'Call history'} onPress={openCalls} />
        </View>

        <Card>
          <Row left={<Tile name="lock" bg={colors.lime100} fg={colors.navy} />} title="Privacy and security" right={chev} onPress={() => router.push('/privacy')} />
          <Row left={<Tile name="sort" bg={colors.surface100} fg={colors.navy} />} title="Settings" right={chev} onPress={() => router.push('/settings')} />
          <Row left={<Tile name="help" bg={colors.surface100} fg={colors.navy} />} title="Help" subtitle="FAQs & support" right={chev} onPress={() => router.push('/help')} last />
        </Card>
      </ScrollView>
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
    </View>
  );
}

function Quick({ icon, title, sub, badge, onPress }: { icon: 'wallet' | 'store' | 'bookmark' | 'phone'; title: string; sub: string; badge?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${badge ? `${badge}. ` : ''}${sub}`}
      onPress={onPress}
      style={({ pressed }) => ({ width: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 64, backgroundColor: pressed ? colors.lime100 : colors.surface100, borderRadius: 14, padding: 10 })}
    >
      <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.lime100, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} color={colors.navy} size={20} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T style={{ fontFamily: fonts.display, fontSize: 15, flexShrink: 1 }} numberOfLines={1}>{title}</T>
          {!!badge && (
            <View style={{ paddingHorizontal: 7, borderRadius: 999, backgroundColor: colors.danger }}>
              <T style={{ color: '#FFFFFF', fontSize: 15, fontFamily: fonts.extrabold }}>{badge}</T>
            </View>
          )}
        </View>
        <T style={{ fontSize: 15, color: colors.muted }} numberOfLines={2}>{sub}</T>
      </View>
    </Pressable>
  );
}
