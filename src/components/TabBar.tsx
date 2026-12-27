import { router } from 'expo-router';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { UserAvatar } from './UserAvatar';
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

  const reelsOn = state.routes[state.index]?.name === "reels";
  const slotFor = (routeKey: string, name: string, i: number) => {
    const tab = TABS[name];
    const focused = state.index === i;
    const col = focused ? colors.lime : INACTIVE;
    return (
      <Pressable
        key={routeKey}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={name === "chats" && unread ? `Chat, ${unread} unread` : name === "market" && newOrders ? `Market, ${newOrders} new orders` : undefined}
        onPress={() => { if (!focused) onTab(routeKey); }}
        style={styles.slot}
      >
        {name === "me" ? (
          <View style={[styles.meRing, focused && { borderColor: colors.lime }]}>
            <UserAvatar uid={user?.uid} name={user?.displayName ?? "Me"} size={22} />
          </View>
        ) : (
          <View>
            <Icon name={tab.icon} color={col} size={24} />
            {name === "chats" && unread > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unread > 99 ? "99+" : unread}</Text>
              </View>
            )}
            {name === "market" && newOrders > 0 && <View style={styles.dot} />}
          </View>
        )}
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: col }]}>
          {name === "me" ? "Me" : name === "chats" ? "Chat" : t(tab.label as StringKey)}
        </Text>
        {focused && <View style={styles.activeDot} />}
      </Pressable>
    );
  };
  const reelsSlot = (
    <Pressable key="reels" accessibilityRole="button" accessibilityState={{ selected: reelsOn }} accessibilityLabel="Reels" onPress={() => (reelsOn ? undefined : router.push("/reels"))} style={styles.slot}>
      <Icon name="reels" color={reelsOn ? colors.lime : INACTIVE} size={24} />
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: reelsOn ? colors.lime : INACTIVE }]}>Reels</Text>
      {reelsOn && <View style={styles.activeDot} />}
    </Pressable>
  );
  const plusSlot = (
    <View key="plus" style={styles.slot}>
      <Pressable accessibilityRole="button" accessibilityLabel="Create" hitSlop={6} onPress={() => router.push("/create")} style={styles.plus}>
        <Icon name="plus" color={colors.navy} size={26} />
      </Pressable>
    </View>
  );

  return (
    <Animated.View pointerEvents={hidden ? "none" : "box-none"} onLayout={(e) => setBarH(e.nativeEvent.layout.height)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [barH || 120, 0] }) }] }}>
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 0) + 10 }]}>
        <View style={styles.pill}>
          {state.routes.flatMap((route, i) => {
            if (route.name === "home") return [slotFor(route.key, "home", i), reelsSlot, plusSlot];
            if (!TABS[route.name]) return [];
            return [slotFor(route.key, route.name, i)];
          })}
        </View>
      </View>
    </Animated.View>
  );
}

const INACTIVE = "rgba(255,255,255,0.7)";
const styles = StyleSheet.create({
  // Transparent strip: the floating pill sits over the content, which stays full height.
  bar: { paddingTop: 0, paddingHorizontal: 12 },
  // One navy pill, 68dp tall, 12dp side margins, six equal slots.
  pill: { flexDirection: "row", alignItems: "center", height: 68, backgroundColor: colors.navy, borderRadius: 36, shadowColor: colors.navy, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  slot: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3, height: 68 },
  label: { fontSize: 12, fontFamily: fonts.semibold },
  activeDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.lime, marginTop: 1 },
  badge: { position: "absolute", top: -6, right: -10, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.navy, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontSize: 11, fontFamily: fonts.extrabold },
  dot: { position: "absolute", top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.navy },
  meRing: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  // Raised lime circle for Create, sitting above the pill.
  plus: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center", marginTop: -22, borderWidth: 4, borderColor: colors.navy },
});
