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

const INACTIVE = '#FFFFFF';

/** Flat navy bar, flush with the bottom edge: Home · Market · Post · Messages · Access (option C, approved). Reels is on the Home tabs. */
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
    const col = focused ? colors.lime : INACTIVE;
    const label = name === 'me' ? 'Access' : name === 'chats' ? 'Messages' : t(tab.label as StringKey);
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={name === 'chats' && unread ? `Messages, ${unread} unread` : name === 'market' && newOrders ? `Market, ${newOrders} new orders` : label}
        onPress={() => { if (!focused) onTab(route.key); }}
        style={styles.slot}
      >
        <View>
          <TabIcon name={tab.icon} color={col} />
          {name === 'chats' && unread > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
            </View>
          )}
          {name === 'market' && newOrders > 0 && <View style={styles.dot} />}
        </View>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: col }]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  const postSlot = (
    <View key="post" style={styles.slot}>
      <Pressable accessibilityRole="button" accessibilityLabel="Create" hitSlop={6} onPress={() => router.push('/create')} style={styles.postPill}>
        <Icon name="plus" color={colors.navy} size={18} />
      </Pressable>
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: INACTIVE }]}>Post</Text>
    </View>
  );

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 0) }]}>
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
  // Flat bar on the bottom edge: navy, a thin lime line on top, five equal slots.
  bar: { flexDirection: 'row', backgroundColor: colors.navy, borderTopWidth: 1.5, borderTopColor: 'rgba(198,244,50,0.7)', paddingTop: 10 },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 58 },
  label: { fontSize: 14, fontFamily: fonts.semibold },
  // Post is a small lime pill, not a raised circle.
  postPill: { width: 60, height: 28, borderRadius: 14, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -8, right: -12, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 14, fontFamily: fonts.extrabold },
  dot: { position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.navy },
});
