import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../lib/icons';
import { useLang, StringKey } from '../lib/i18n';
import { colors, fonts } from '../lib/theme';
import { Avatar, Icon } from './ui';
import { useEffect, useState } from 'react';
import { subscribeChats } from '../lib/chats';
import { useSession } from '../lib/session';

const TABS: Record<string, { icon: IconName; label: StringKey | 'Me' }> = {
  home: { icon: 'home', label: 'home' },
  chats: { icon: 'chat', label: 'chats' },
  market: { icon: 'store', label: 'market' },
  me: { icon: 'person', label: 'Me' },
};

/** Full-width navy bar along the bottom: Home · Chats · + · Market · Me (Jakob's law: home far left, profile far right, create in the middle). */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  const { user, profile } = useSession();
  const [unread, setUnread] = useState(0);
  useEffect(() => (user ? subscribeChats(user.uid, (cs) => setUnread(cs.reduce((n, c) => n + ((c.unread?.[user.uid] ?? 0) > 0 ? 1 : 0), 0))) : undefined), [user]);
  const dark = false;

  return (
    <View style={[styles.wrap, { backgroundColor: dark ? colors.navy : colors.surface100 }]}>
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {state.routes.map((route, i) => {
          if (route.name === 'plus') {
            return (
              <View key={route.key} style={styles.slot}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Create"
                  onPress={() => router.push('/create')}
                  style={styles.plus}
                >
                  <Icon name="plus" color={colors.navy} size={38} />
                </Pressable>
              </View>
            );
          }
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = state.index === i;
          const col = focused ? '#FFFFFF' : colors.soft;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={route.name === 'chats' && unread ? `Chats, ${unread} unread` : undefined}
              onPress={() => {
                if (!focused) navigateToTab(route.key);
              }}
              style={styles.slot}
            >
              <View>
                {route.name === 'me' && profile?.photoURL ? (
                  <View style={{ borderRadius: 11, borderWidth: 2, borderColor: col }}>
                    <Avatar name={profile?.name ?? 'Me'} uri={profile.photoURL} size={28} rounded={9} />
                  </View>
                ) : (
                  <Icon name={tab.icon} color={col} size={32} />
                )}
                {route.name === 'chats' && unread > 0 && (
                  <View style={{ position: 'absolute', top: -8, right: -16, minWidth: 24, height: 24, paddingHorizontal: 5, borderRadius: 12, backgroundColor: colors.danger, borderWidth: 2, borderColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#FFFFFF', fontSize: 13, fontFamily: fonts.extrabold }}>{unread > 99 ? '99+' : unread}</Text>
                  </View>
                )}
              </View>
              <Text maxFontSizeMultiplier={1.4} style={{ color: col, fontSize: 15, fontFamily: focused ? fonts.extrabold : fonts.semibold }}>{tab.label === 'Me' ? 'Me' : t(tab.label)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 10 },
  bar: { minHeight: 84, paddingTop: 12, backgroundColor: colors.navy, borderTopLeftRadius: 26, borderTopRightRadius: 26, flexDirection: 'row', alignItems: 'flex-start' },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 60 },
  plus: {
    width: 80,
    height: 74,
    marginTop: -34,
    borderRadius: 24,
    backgroundColor: colors.lime,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    alignItems: 'center',
    justifyContent: 'center',
  },
});
