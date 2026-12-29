import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../lib/icons';
import { useLang, StringKey } from '../lib/i18n';
import { colors, fonts } from '../lib/theme';
import { Icon } from './ui';
import { useEffect, useState } from 'react';
import { subscribeChats } from '../lib/chats';
import { subscribeOrders } from '../lib/orders';
import { useSession } from '../lib/session';

// Solid white tab icons (transparent PNG), tinted lime when active.
const TAB_PICTURE: Record<string, number> = {
  home: require('../../assets/tabbar/home.png'),
  store: require('../../assets/tabbar/store.png'),
  chat: require('../../assets/tabbar/chat.png'),
  person: require('../../assets/tabbar/person.png'),
};
const TabIcon = ({ name, color }: { name: string; color: string }) => (
  <Image source={TAB_PICTURE[name]} style={{ width: 24, height: 24, tintColor: color }} />
);

const TABS: Record<string, { icon: IconName; label: StringKey | 'Me' }> = {
  home: { icon: 'home', label: 'home' },
  chats: { icon: 'chat', label: 'chats' },
  market: { icon: 'store', label: 'market' },
  me: { icon: 'person', label: 'Me' },
};

// Spec (approved 29 Dec 2026): white bar, dark green active, grey inactive, lime line and Post button.
const ACTIVE = '#064E2B';
const INACTIVE = '#6B7A72';
const LIME_SPEC = '#8FE000';
const BAR_HEIGHT = 68;
const POST_SIZE = 56;

/** White bar on the bottom edge: Home · Market · Post · Chat · Me. Post opens the create screen and is never the active tab. */
export function TabBar({ state, onTab }: { state: { index: number; routes: { key: string; name: string }[] }; onTab: (routeKey: string) => void }) {
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user } = useSession();
  const [unread, setUnread] = useState(0);
  useEffect(() => (user ? subscribeChats(user.uid, (cs) => setUnread(cs.reduce((n, c) => n + ((c.unread?.[user.uid] ?? 0) > 0 ? 1 : 0), 0))) : undefined), [user]);
  const [newOrders, setNewOrders] = useState(0);
  useEffect(() => (user ? subscribeOrders(user.uid, 'seller', (o) => setNewOrders((o ?? []).filter((x) => x.status === 'new').length)) : undefined), [user]);

  // Always on screen: the bar does not hide while the person scrolls.

  const itemFor = (name: 'home' | 'market' | 'chats' | 'me') => {
    const i = state.routes.findIndex((r) => r.name === name);
    if (i < 0) return null;
    const route = state.routes[i];
    const tab = TABS[name];
    const focused = state.index === i;
    const col = focused ? ACTIVE : INACTIVE;
    const label = name === 'me' ? 'Me' : name === 'chats' ? 'Chat' : t(tab.label as StringKey);
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={name === 'chats' && unread ? `Messages, ${unread} unread` : name === 'market' && newOrders ? `Market, ${newOrders} new orders` : label}
        onPress={() => { if (!focused) onTab(route.key); }}
        style={styles.slot}
      >
        {focused && <View style={styles.activeLine} />}
        <View>
          <TabIcon name={tab.icon} color={col} />
          {name === 'chats' && unread > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
            </View>
          )}
          {name === 'market' && newOrders > 0 && <View style={styles.dot} />}
        </View>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: col }, focused && styles.labelOn]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  const postSlot = (
    <View key="post" style={styles.slot}>
      <Pressable accessibilityRole="button" accessibilityLabel="Post" hitSlop={6} onPress={() => router.push('/create')} style={styles.postWrap}>
        <View style={styles.postCircle}>
          <Icon name="plus" color="#FFFFFF" size={28} />
        </View>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, styles.labelOn, { color: ACTIVE, marginTop: 4 }]}>Post</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <View style={[styles.bar, { height: BAR_HEIGHT + Math.max(insets.bottom, 0), paddingBottom: Math.max(insets.bottom, 0) }]}>
        {itemFor('home')}
        {itemFor('market')}
        {postSlot}
        {itemFor('chats')}
        {itemFor('me')}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // White bar on the bottom edge with a light top border and a soft shadow above it.
  bar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8,
  },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 8, height: BAR_HEIGHT },
  // 3dp lime line above the active item, the width of the item, rounded ends.
  activeLine: { position: 'absolute', top: -1, left: 6, right: 6, height: 3, borderRadius: 2, backgroundColor: LIME_SPEC },
  label: { fontSize: 12, fontFamily: fonts.regular, marginTop: 4 },
  labelOn: { fontFamily: fonts.bold },
  // Post: 56dp lime circle, 4dp white ring, lifted about 18dp above the bar.
  postWrap: { alignItems: 'center', marginTop: -18 },
  postCircle: {
    width: POST_SIZE,
    height: POST_SIZE,
    borderRadius: POST_SIZE / 2,
    backgroundColor: LIME_SPEC,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  badge: { position: 'absolute', top: -8, right: -12, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 14, fontFamily: fonts.extrabold },
  dot: { position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: '#FFFFFF' },
});
