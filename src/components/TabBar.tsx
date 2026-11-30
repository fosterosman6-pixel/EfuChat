import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../lib/icons';
import { useLang, StringKey } from '../lib/i18n';
import { colors, fonts } from '../lib/theme';
import { Icon } from './ui';
import { useEffect, useState } from 'react';
import { subscribeChats } from '../lib/chats';
import { subscribeOrders } from '../lib/orders';
import { useSession } from '../lib/session';

const TABS: Record<string, { icon: IconName; label: StringKey | 'Me' }> = {
  home: { icon: 'home', label: 'home' },
  chats: { icon: 'chat', label: 'chats' },
  market: { icon: 'store', label: 'market' },
  me: { icon: 'person', label: 'Me' },
};

/** Flat full-width navy bar along the bottom (TikTok style): Home · Chats · + · Market · Me (Jakob's law: home far left, profile far right, create in the middle). */
export function TabBar({ state, onTab }: { state: { index: number; routes: { key: string; name: string }[] }; onTab: (routeKey: string) => void }) {
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user } = useSession();
  const [unread, setUnread] = useState(0);
  useEffect(() => (user ? subscribeChats(user.uid, (cs) => setUnread(cs.reduce((n, c) => n + ((c.unread?.[user.uid] ?? 0) > 0 ? 1 : 0), 0))) : undefined), [user]);
  const [newOrders, setNewOrders] = useState(0);
  useEffect(() => (user ? subscribeOrders(user.uid, 'seller', (o) => setNewOrders((o ?? []).filter((x) => x.status === 'new').length)) : undefined), [user]);

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 4) }]}>
        {state.routes.flatMap((route, i) => {
          const tab = TABS[route.name];
          if (!tab) return [];
          const focused = state.index === i;
          const col = focused ? colors.lime : colors.soft;
          const item = (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={route.name === 'chats' && unread ? `Chats, ${unread} unread` : route.name === 'market' && newOrders ? `Market, ${newOrders} new orders` : undefined}
              onPress={() => {
                if (!focused) onTab(route.key);
              }}
              style={styles.slot}
            >
              <View>
                <Icon name={tab.icon} color={col} size={28} />
                {route.name === 'chats' && unread > 0 && (
                  <View style={{ position: 'absolute', top: -7, right: -16, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: colors.danger, borderWidth: 2, borderColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#FFFFFF', fontSize: 13, fontFamily: fonts.extrabold }}>{unread > 99 ? '99+' : unread}</Text>
                  </View>
                )}
                {route.name === 'market' && newOrders > 0 && (
                  <View style={{ position: 'absolute', top: -2, right: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.danger, borderWidth: 2, borderColor: colors.navy }} />
                )}
              </View>
              <Text maxFontSizeMultiplier={1.4} style={{ color: col, fontSize: 14, fontFamily: focused ? fonts.extrabold : fonts.semibold }}>{tab.label === 'Me' ? 'Me' : route.name === 'chats' ? 'Chat' : t(tab.label)}</Text>
            </Pressable>
          );
          // The + sits in the middle, after Chats; it opens Create and is not a page you can swipe to.
          if (route.name !== 'chats') return [item];
          return [
            item,
            <View key="plus" style={styles.slot}>
              <Pressable accessibilityRole="button" accessibilityLabel="Create" hitSlop={6} onPress={() => router.push("/create")} style={styles.plus}>
                <Icon name="plus" color={colors.navy} size={28} />
              </Pressable>
            </View>,
          ];
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  // Flat, full width, like TikTok: no round top, nothing floats over the feed.
  bar: { paddingTop: 6, backgroundColor: colors.navy, borderTopWidth: 1, borderTopColor: colors.navy700, flexDirection: 'row', alignItems: 'center' },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 52 },
  plus: {
    width: 58,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
