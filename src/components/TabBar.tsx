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
  reels: require('../../assets/tabbar/reels.png'),
  store: require('../../assets/tabbar/store.png'),
  chat: require('../../assets/tabbar/chat.png'),
  person: require('../../assets/tabbar/person.png'),
};
const TabIcon = ({ name, color }: { name: string; color: string }) => (
  <Image source={TAB_PICTURE[name]} style={{ width: 28, height: 28, tintColor: color }} />
);

const TABS: Record<string, { icon: IconName; label: StringKey | 'Me' }> = {
  home: { icon: 'home', label: 'home' },
  chats: { icon: 'chat', label: 'chats' },
  market: { icon: 'store', label: 'market' },
  me: { icon: 'person', label: 'Me' },
};

/** Full-width navy bar: Home · Reels · + · Chat · Market · Me. Always on screen; the + is raised. */
export function TabBar({ state, onTab }: { state: { index: number; routes: { key: string; name: string }[] }; onTab: (routeKey: string) => void }) {
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user } = useSession();
  const [unread, setUnread] = useState(0);
  useEffect(() => (user ? subscribeChats(user.uid, (cs) => setUnread(cs.reduce((n, c) => n + ((c.unread?.[user.uid] ?? 0) > 0 ? 1 : 0), 0))) : undefined), [user]);
  const [newOrders, setNewOrders] = useState(0);
  useEffect(() => (user ? subscribeOrders(user.uid, 'seller', (o) => setNewOrders((o ?? []).filter((x) => x.status === 'new').length)) : undefined), [user]);

  // Always on screen: the bar does not hide while the person scrolls.

  const reelsOn = state.routes[state.index]?.name === "reels";
  const slotFor = (routeKey: string, name: string, i: number) => {
    const slotStyle = [styles.slot, { flexGrow: WEIGHT[name] ?? 1 }, name === "home" ? null : styles.divider];
    const tab = TABS[name];
    const focused = state.index === i;
    const col = focused ? colors.lime : INACTIVE;
    return (
      <Pressable
        key={routeKey}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={name === "chats" && unread ? `Messages, ${unread} unread` : name === "market" && newOrders ? `Market, ${newOrders} new orders` : undefined}
        onPress={() => { if (!focused) onTab(routeKey); }}
        style={slotStyle}
      >
        <View>
          <TabIcon name={tab.icon} color={col} />
          {name === "chats" && unread > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread > 99 ? "99+" : unread}</Text>
            </View>
          )}
          {name === "market" && newOrders > 0 && <View style={styles.dot} />}
        </View>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: col }]}>
          {name === "me" ? "Access" : name === "chats" ? "Messages" : t(tab.label as StringKey)}
        </Text>
        {focused && <View style={styles.activeLine} />}
      </Pressable>
    );
  };
  const reelsKey = state.routes.find((r) => r.name === "reels")?.key;
  const reelsSlot = (
    <Pressable key="reels" accessibilityRole="button" accessibilityState={{ selected: reelsOn }} accessibilityLabel="Reels" onPress={() => (reelsOn ? undefined : reelsKey ? onTab(reelsKey) : router.push("/reels"))} style={[styles.slot, { flexGrow: WEIGHT.reels }, styles.divider]}>
      <TabIcon name="reels" color={reelsOn ? colors.lime : INACTIVE} />
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: reelsOn ? colors.lime : INACTIVE }]}>Reels</Text>
      {reelsOn && <View style={styles.activeLine} />}
    </Pressable>
  );
  const plusSlot = (
    <View key="plus" style={styles.plusSlot}>
      <Pressable accessibilityRole="button" accessibilityLabel="Create" hitSlop={6} onPress={() => router.push("/create")} style={styles.plus}>
        <Icon name="plus" color={colors.navy} size={24} />
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.postLabel}>Post</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 0) }]}>
        <View style={styles.pill}>
          {state.routes.flatMap((route, i) => {
            if (route.name === "home") return [slotFor(route.key, "home", i), reelsSlot];
            if (route.name === "market") return [slotFor(route.key, "market", i), plusSlot];
            if (!TABS[route.name]) return [];
            return [slotFor(route.key, route.name, i)];
          })}
        </View>
      </View>
    </View>
  );
}

const INACTIVE = "#FFFFFF";
// Slot widths follow the label length, so "Messages" fits at 14 sp on a phone (approved option 1).
const WEIGHT: Record<string, number> = { home: 0.9, reels: 1, market: 1.1, chats: 1.5, me: 1 };
const styles = StyleSheet.create({
  plusSlot: { width: 72, height: 80, alignItems: "center", justifyContent: "center" },
  // Transparent strip: the floating pill sits over the content, which stays full height.
  bar: { backgroundColor: "transparent", paddingTop: 0, paddingHorizontal: 10 },
  // One navy pill, 68dp tall, 12dp side margins, six equal slots.
  pill: { flexDirection: "row", alignItems: "center", height: 80, backgroundColor: colors.navy, borderRadius: 40, borderWidth: 2, borderColor: colors.lime, shadowColor: colors.lime, shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 10 },
  divider: { borderLeftWidth: 1, borderLeftColor: "rgba(255,255,255,0.18)" },
  slot: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, height: 80 },
  label: { fontSize: 14, fontFamily: fonts.bold },
  activeLine: { width: 44, height: 4, borderRadius: 2, backgroundColor: colors.lime, marginTop: 3 },
  badge: { position: "absolute", top: -8, right: -12, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.navy, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontSize: 14, fontFamily: fonts.extrabold },
  dot: { position: "absolute", top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.navy },
  // Raised lime circle for Create, sitting above the pill.
  plus: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center", marginTop: -30, borderWidth: 4, borderColor: colors.navy },
  postLabel: { fontSize: 14, fontFamily: fonts.extrabold, color: colors.navy, marginTop: -2 },
});
