import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserAvatar } from './UserAvatar';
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
    const slotStyle = name === "home" ? styles.slot : [styles.slot, styles.divider];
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
        {name === "me" ? (
          <View style={[styles.meRing, focused && { borderColor: colors.lime }]}>
            <UserAvatar uid={user?.uid} name={user?.displayName ?? "Me"} size={26} />
          </View>
        ) : (
          <View>
            <Icon name={tab.icon} color={col} size={28} />
            {name === "chats" && unread > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unread > 99 ? "99+" : unread}</Text>
              </View>
            )}
            {name === "market" && newOrders > 0 && <View style={styles.dot} />}
          </View>
        )}
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: col }]}>
          {name === "me" ? "Access" : name === "chats" ? "Messages" : t(tab.label as StringKey)}
        </Text>
        {focused && <View style={styles.activeLine} />}
      </Pressable>
    );
  };
  const reelsKey = state.routes.find((r) => r.name === "reels")?.key;
  const reelsSlot = (
    <Pressable key="reels" accessibilityRole="button" accessibilityState={{ selected: reelsOn }} accessibilityLabel="Reels" onPress={() => (reelsOn ? undefined : reelsKey ? onTab(reelsKey) : router.push("/reels"))} style={[styles.slot, styles.divider]}>
      <Icon name="reels" color={reelsOn ? colors.lime : INACTIVE} size={28} />
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.label, { color: reelsOn ? colors.lime : INACTIVE }]}>Reels</Text>
      {reelsOn && <View style={styles.activeLine} />}
    </Pressable>
  );
  const plusSlot = (
    <View key="plus" style={styles.slot}>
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

const INACTIVE = "rgba(255,255,255,0.7)";
const styles = StyleSheet.create({
  // Transparent strip: the floating pill sits over the content, which stays full height.
  bar: { backgroundColor: "transparent", paddingTop: 0, paddingHorizontal: 10 },
  // One navy pill, 68dp tall, 12dp side margins, six equal slots.
  pill: { flexDirection: "row", alignItems: "center", height: 80, backgroundColor: colors.navy, borderRadius: 40, borderWidth: 2, borderColor: colors.lime, shadowColor: colors.lime, shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 10 },
  divider: { borderLeftWidth: 1, borderLeftColor: "rgba(255,255,255,0.18)" },
  slot: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, height: 80 },
  label: { fontSize: 14, fontFamily: fonts.bold },
  activeLine: { width: 44, height: 4, borderRadius: 2, backgroundColor: colors.lime, marginTop: 3 },
  badge: { position: "absolute", top: -6, right: -10, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.navy, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontSize: 11, fontFamily: fonts.extrabold },
  dot: { position: "absolute", top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.navy },
  meRing: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  // Raised lime circle for Create, sitting above the pill.
  plus: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center", marginTop: -30, borderWidth: 4, borderColor: colors.navy },
  postLabel: { fontSize: 14, fontFamily: fonts.extrabold, color: colors.navy, marginTop: -2 },
});
