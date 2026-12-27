import { router } from 'expo-router';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../lib/icons';
import { useLang, StringKey } from '../lib/i18n';
import { colors, fonts } from '../lib/theme';
import { Icon } from './ui';
import { useEffect, useRef, useState } from 'react';
import { showBar, useBarHidden } from '../lib/barVisibility';
import { subscribeChats } from '../lib/chats';
import { subscribeOrders } from '../lib/orders';
import { useSession } from '../lib/session';

const TABS: Record<string, { icon: IconName; label: StringKey | 'Me' }> = {
  home: { icon: 'home', label: 'home' },
  chats: { icon: 'chat', label: 'chats' },
  market: { icon: 'store', label: 'market' },
  me: { icon: 'person', label: 'Me' },
};

/** Floating-style navy pill on a light strip along the bottom: Home · Chats · + · Market · Me (Jakob's law: home far left, profile far right, create in the middle). */
export function TabBar({ state, onTab }: { state: { index: number; routes: { key: string; name: string }[] }; onTab: (routeKey: string) => void }) {
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user } = useSession();
  const [unread, setUnread] = useState(0);
  useEffect(() => (user ? subscribeChats(user.uid, (cs) => setUnread(cs.reduce((n, c) => n + ((c.unread?.[user.uid] ?? 0) > 0 ? 1 : 0), 0))) : undefined), [user]);
  const [newOrders, setNewOrders] = useState(0);
  useEffect(() => (user ? subscribeOrders(user.uid, 'seller', (o) => setNewOrders((o ?? []).filter((x) => x.status === 'new').length)) : undefined), [user]);

  // Hidden while the person scrolls up; shown again when they scroll down (see lib/barVisibility).
  // The bar floats over the bottom of the screen and slides out, so the list above never changes size.
  const hidden = useBarHidden();
  const progress = useRef(new Animated.Value(1)).current;
  const [barH, setBarH] = useState(0);
  useEffect(() => {
    Animated.timing(progress, { toValue: hidden ? 0 : 1, duration: 200, useNativeDriver: true }).start();
  }, [hidden, progress]);
  useEffect(() => {
    showBar();
  }, [state.index]);

  return (
    <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} onLayout={(e) => setBarH(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [barH || 120, 0] }) }] }}>
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.pill}>
        {state.routes.flatMap((route, i) => {
          const tab = TABS[route.name];
          if (!tab) return [];
          const focused = state.index === i;
          const col = focused ? colors.navy : colors.soft;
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
              <View style={focused ? styles.activeIcon : undefined}>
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
              <Text maxFontSizeMultiplier={1.4} style={{ color: focused ? '#FFFFFF' : colors.soft, fontSize: 14, fontFamily: focused ? fonts.extrabold : fonts.semibold }}>{tab.label === 'Me' ? 'Me' : route.name === 'chats' ? 'Chat' : t(tab.label)}</Text>
            </Pressable>
          );
          // Spec order: Home | Reels | + | Chat | Market | Me. Reels opens the full-screen reels page; + opens Create.
          const reelsOn = state.routes[state.index]?.name === 'reels';
          const reelsItem = (
            <Pressable key="reels" accessibilityRole="button" accessibilityState={{ selected: reelsOn }} accessibilityLabel="Reels" onPress={() => (reelsOn ? undefined : router.push('/reels'))} style={styles.slot}>
              <View style={reelsOn ? styles.activeIcon : undefined}>
                <Icon name="reels" color={reelsOn ? colors.navy : colors.soft} size={28} />
              </View>
              <Text maxFontSizeMultiplier={1.4} style={{ color: reelsOn ? '#FFFFFF' : colors.soft, fontSize: 14, fontFamily: reelsOn ? fonts.extrabold : fonts.semibold }}>Reels</Text>
            </Pressable>
          );
          const plusItem = (
            <View key="plus" style={styles.slot}>
              <Pressable accessibilityRole="button" accessibilityLabel="Create" hitSlop={6} onPress={() => router.push("/create")} style={styles.plus}>
                <Icon name="plus" color={colors.navy} size={28} />
              </Pressable>
            </View>
          );
          if (route.name === 'home') return [item, reelsItem, plusItem];
          return [item];
        })}
      </View>
    </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // A light strip holds the navy pill, so the bar never covers the lists above it.
  bar: { paddingTop: 8, paddingHorizontal: 12, backgroundColor: colors.surface },
  // Floating-style navy pill with the tabs inside.
  pill: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.navy, borderRadius: 32, paddingVertical: 6, paddingHorizontal: 6, shadowColor: colors.navy, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  // Open tab: lime pill behind the icon.
  activeIcon: { backgroundColor: colors.lime, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 4 },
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
