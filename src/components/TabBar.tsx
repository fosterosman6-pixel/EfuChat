import { router, usePathname } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../lib/icons';
import { useLang } from '../lib/i18n';
import { colors, fonts } from '../lib/theme';
import { Icon } from './ui';
import { useEffect, useState } from 'react';
import { subscribeChats } from '../lib/chats';
import { subscribeOrders } from '../lib/orders';
import { useSession } from '../lib/session';

type TabRoute = { key: string; name: string };
type TabItem = { id: string; label: string; icon: IconName; route?: string; action?: 'create' };

const TAB_ITEMS: TabItem[] = [
  { id: 'home', label: 'Home', icon: 'home', route: 'home' },
  { id: 'reels', label: 'Reels', icon: 'reels' },
  { id: 'post', label: 'Post', icon: 'plus', action: 'create' },
  { id: 'chats', label: 'Messages', icon: 'chat', route: 'chats' },
  { id: 'access', label: 'Access', icon: 'person', route: 'me' },
  { id: 'market', label: 'Market', icon: 'store', route: 'market' },
];

/**
 * Premium six-action dock. Existing tab routes remain in the TopTabs navigator;
 * Reels and Create open their existing root-level screens.
 */
export function TabBar({
  state,
  onTab,
}: {
  state: { index: number; routes: TabRoute[] };
  onTab: (routeKey: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { t } = useLang();
  const { user } = useSession();
  const [unread, setUnread] = useState(0);
  const [newOrders, setNewOrders] = useState(0);

  useEffect(
    () =>
      user
        ? subscribeChats(user.uid, (chats) =>
            setUnread(chats.reduce((count, chat) => count + ((chat.unread?.[user.uid] ?? 0) > 0 ? 1 : 0), 0)),
          )
        : undefined,
    [user],
  );

  useEffect(
    () =>
      user
        ? subscribeOrders(user.uid, 'seller', (orders) =>
            setNewOrders((orders ?? []).filter((order) => order.status === 'new').length),
          )
        : undefined,
    [user],
  );

  const activeId = pathname.startsWith('/reels')
    ? 'reels'
    : pathname.startsWith('/me')
      ? 'access'
      : state.routes[state.index]?.name === 'chats'
        ? 'chats'
        : state.routes[state.index]?.name === 'market'
          ? 'market'
          : 'home';

  const navigate = (item: TabItem) => {
    if (item.action === 'create') {
      router.push('/create');
      return;
    }
    if (item.id === 'reels') {
      router.push('/reels');
      return;
    }
    const route = state.routes.find((candidate) => candidate.name === item.route);
    if (route && route.name !== state.routes[state.index]?.name) onTab(route.key);
  };

  return (
    <View style={[styles.dockArea, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.dock}>
        {TAB_ITEMS.map((item) => {
          const focused = activeId === item.id;
          const iconColor = item.action === 'create' ? colors.navy : focused ? colors.navy : colors.muted;
          const badgeCount = item.id === 'chats' ? unread : item.id === 'market' ? newOrders : 0;

          return (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={
                item.id === 'chats' && unread > 0
                  ? `Messages, ${unread} unread`
                  : item.id === 'market' && newOrders > 0
                    ? `Market, ${newOrders} new orders`
                    : item.label
              }
              onPress={() => navigate(item)}
              hitSlop={4}
              style={({ pressed }) => [
                styles.item,
                focused && item.action !== 'create' && styles.activeItem,
                item.action === 'create' && styles.createItem,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.iconWrap}>
                <Icon
                  name={item.icon}
                  color={iconColor}
                  size={item.action === 'create' ? 25 : 22}
                />
                {badgeCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
                  </View>
                )}
              </View>
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
                style={[
                  styles.label,
                  focused && item.action !== 'create' && styles.activeLabel,
                  item.action === 'create' && styles.createLabel,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dockArea: {
    backgroundColor: 'transparent',
    paddingTop: 7,
    paddingHorizontal: 10,
  },
  dock: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: 22,
    paddingHorizontal: 5,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#E8ECF3',
    shadowColor: '#0A2253',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.10,
    shadowRadius: 14,
    elevation: 8,
  },
  item: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 15,
    paddingHorizontal: 1,
  },
  activeItem: {
    backgroundColor: colors.lime100,
  },
  createItem: {
    flex: 1,
  },
  iconWrap: {
    width: 27,
    height: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: colors.muted,
    fontSize: 9.5,
    lineHeight: 13,
    fontFamily: fonts.semibold,
    letterSpacing: -0.15,
  },
  activeLabel: {
    color: colors.navy,
    fontFamily: fonts.extrabold,
  },
  createLabel: {
    color: colors.navy,
    fontFamily: fonts.bold,
  },
  badge: {
    position: 'absolute',
    top: -7,
    right: -9,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    lineHeight: 11,
    fontFamily: fonts.extrabold,
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.97 }],
  },
});
