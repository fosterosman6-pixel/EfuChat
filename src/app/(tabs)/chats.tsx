import { useBarScroll } from '../../lib/barVisibility';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRefresh } from '../../lib/useRefresh';
import { Wordmark } from '../../components/Logo';
import { StoriesRow } from '../../components/StoriesRow';
import { Avatar, Chip, Icon, IconButton, ScaledTextInput, T } from '../../components/ui';
import { ReadTicks } from '../../components/ReadTicks';
import { dialog } from '../../components/Dialog';
import { chatTitle, setMuted, shortTime, subscribeChats, whoIsTyping } from '../../lib/chats';
import { useLang } from '../../lib/i18n';
import { isOnline } from '../../lib/presence';
import { canSeePresence, ticksOn } from '../../lib/profile';
import { usePeople } from '../../lib/usePeople';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../lib/theme';
import { SkeletonBlock } from '../../components/Skeleton';
import type { Chat, UserProfile } from '../../lib/types';

type Filter = 'all' | 'unread' | 'groups' | 'people';
const PIN_KEY = 'efuchat.pinnedChats';
const MAX_PINS = 3;

export default function Chats() {
  const barScroll = useBarScroll();
  const { t } = useLang();
  const { user, profile } = useSession();
  const insets = useSafeAreaInsets();
  const [chats, setChats] = useState<Chat[]>([]);
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [loadError, setLoadError] = useState('');
  const [q, setQ] = useState('');
  const [pins, setPins] = useState<string[]>([]);
  useEffect(() => {
    AsyncStorage.getItem(PIN_KEY).then((v) => v && setPins(JSON.parse(v) as string[]), () => {});
  }, []);
  function togglePin(id: string) {
    const next = pins.includes(id) ? pins.filter((p) => p !== id) : [id, ...pins];
    if (next.length > MAX_PINS) return dialog('Up to 3 pinned chats', 'Unpin a chat first.');
    setPins(next);
    AsyncStorage.setItem(PIN_KEY, JSON.stringify(next)).catch(() => {});
  }

  const { key, refreshing, onRefresh } = useRefresh();
  useEffect(() => {
    if (!user) return;
    setLoadError('');
    return subscribeChats(user.uid, (c) => {
      setChats(c);
      setReady(true);
      setLoadError('');
    }, setLoadError);
  }, [user, key]);

  const shown = useMemo(() => {
    if (!user) return [];
    const needle = q.trim().toLowerCase();
    let list = chats;
    if (filter === 'unread') list = list.filter((c) => (c.unread?.[user.uid] ?? 0) > 0);
    if (filter === 'groups') list = list.filter((c) => c.type === 'group');
    if (filter === 'people') list = list.filter((c) => c.type !== 'group');
    if (needle) list = list.filter((c) => chatTitle(c, user.uid).toLowerCase().includes(needle) || (c.lastMessage?.text ?? '').toLowerCase().includes(needle));
    // pinned chats first, in the order they were pinned
    const pinned = pins.map((id) => list.find((c) => c.id === id)).filter((c): c is Chat => !!c);
    return [...pinned, ...list.filter((c) => !pins.includes(c.id))];
  }, [chats, filter, user, q, pins]);
  const pinnedShown = shown.filter((c) => pins.includes(c.id)).length;

  const firstName = profile?.name.split(' ')[0] ?? '';
  const me = user?.uid ?? '';
  const otherOf = (c: Chat) => c.members.find((m) => m !== me) ?? '';
  const people = usePeople(chats.filter((c) => c.type !== 'group').map(otherOf));
  const unreadCount = chats.filter((c) => (c.unread?.[me] ?? 0) > 0).length;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + 6, paddingBottom: 12, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6 }}>
          <View style={{ flex: 1 }}>
            <Wordmark size={28} tagline />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start a new chat"
            onPress={() => router.push('/new-chat')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, marginRight: 4, borderRadius: 999, backgroundColor: colors.lime }}
          >
            <Icon name="edit" color={colors.navy} size={18} />
            <T style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.navy }}>New chat</T>
          </Pressable>
          <IconButton name="bell" label="Notifications" onPress={() => router.push('/notifications')} />
          <IconButton
            name="dots"
            label="More"
            onPress={() =>
              dialog('EfuChat', undefined, [
                { text: 'Scan a QR code', onPress: () => router.push('/scan') },
                { text: t('newChat'), onPress: () => router.push('/new-chat') },
                { text: 'Cancel', style: 'cancel' },
              ])
            }
          />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, marginHorizontal: 12, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FFFFFF' }}>
          <Icon name="search" color={colors.muted} size={20} />
          <ScaledTextInput
            accessibilityLabel="Search chats"
            value={q}
            onChangeText={setQ}
            placeholder={firstName ? `Search chats, ${firstName}` : 'Search chats'}
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            style={{ flex: 1, fontSize: 16, color: colors.ink, paddingVertical: 10 }}
          />
          {!!q && (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQ('')} hitSlop={10}>
              <Icon name="close" color={colors.muted} size={18} />
            </Pressable>
          )}
        </View>
      </View>
      <View style={{ backgroundColor: '#FFFFFF', paddingTop: 10, borderBottomWidth: 8, borderColor: colors.surface100 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingTop: 10 }}>
          <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={unreadCount ? `Unread · ${unreadCount}` : 'Unread'} active={filter === 'unread'} onPress={() => setFilter('unread')} />
          <Chip label="Groups" active={filter === 'groups'} onPress={() => setFilter('groups')} />
          <Chip label="People" active={filter === 'people'} onPress={() => setFilter('people')} />
        </ScrollView>
        <View style={{ paddingHorizontal: 6, paddingBottom: 10 }}>
          <StoriesRow light />
        </View>
      </View>

      <FlatList onScroll={barScroll} scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.navy} colors={[colors.navy]} />}
        data={shown}
        keyExtractor={(c) => c.id}
        style={{ backgroundColor: colors.surface100 }}
        contentContainerStyle={{ paddingTop: 10, paddingBottom: 110, gap: 10 }}
        ListEmptyComponent={
          !ready && !loadError ? (
            <View style={{ paddingTop: 8 }}>{[0, 1, 2, 3].map((i) => (<View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}><SkeletonBlock w={56} h={56} r={28} /><View style={{ flex: 1, gap: 8 }}><SkeletonBlock w="60%" h={14} /><SkeletonBlock w="85%" h={12} /></View></View>))}</View>
          ) : q.trim() ? (
            <View style={{ alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 24 }}>
              <T style={{ textAlign: 'center', color: colors.muted }}>{`No chats match “${q.trim()}”.`}</T>
              <Pressable accessibilityRole="button" onPress={() => router.push('/new-chat')} style={{ minHeight: 48, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 999, backgroundColor: colors.lime }}>
                <T style={{ fontFamily: fonts.extrabold, color: colors.navy }}>Find people</T>
              </Pressable>
            </View>
          ) : (
            <View style={{ alignItems: 'center', gap: 14, marginTop: 40, paddingHorizontal: 24 }}>
              <T style={{ textAlign: 'center', color: loadError ? colors.danger : colors.muted }}>{loadError ? `Chats could not load: ${loadError}. Pull down to try again.` : t('noChats')}</T>
              {!loadError && (
                <Pressable accessibilityRole="button" onPress={() => router.push('/new-chat')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 20, borderRadius: 999, backgroundColor: colors.lime }}>
                  <Icon name="edit" color={colors.navy} size={18} />
                  <T style={{ fontFamily: fonts.extrabold, color: colors.navy }}>New chat</T>
                </Pressable>
              )}
            </View>
          )
        }
        renderItem={({ item, index }) => (
          <View>
            {pinnedShown > 0 && index === 0 && <Section icon="pin" label="PINNED" />}
            {pinnedShown > 0 && index === pinnedShown && <Section label="ALL CHATS" />}
            <ChatCard
              chat={item}
              me={me}
              other={item.type === 'group' ? undefined : people[otherOf(item)]}
              mine={profile}
              pinned={pins.includes(item.id)}
              onLongPress={() =>
                dialog(chatTitle(item, me), undefined, [
                  { text: pins.includes(item.id) ? 'Unpin chat' : 'Pin to top', onPress: () => togglePin(item.id) },
                  { text: item.muted?.[me] ? 'Unmute notifications' : 'Mute notifications', onPress: () => setMuted(item.id, me, !item.muted?.[me]).catch(() => {}) },
                  ...(item.type === 'group' ? [{ text: 'Group info', onPress: () => router.push({ pathname: '/group/[id]', params: { id: item.id } }) }] : []),
                  { text: 'Cancel', style: 'cancel' as const },
                ])
              }
            />
          </View>
        )}
      />
    </View>
  );
}

function Section({ label, icon }: { label: string; icon?: 'pin' }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2 }}>
      {icon && <Icon name={icon} color={colors.muted} size={15} />}
      <T style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.muted, letterSpacing: 0.4 }}>{label}</T>
    </View>
  );
}

function ChatCard({ chat, me, other, mine, pinned, onLongPress }: { chat: Chat; me: string; other?: UserProfile; mine?: UserProfile | null; pinned?: boolean; onLongPress?: () => void }) {
  const group = chat.type === 'group';
  const title = chatTitle(chat, me);
  const unread = chat.unread?.[me] ?? 0;
  const last = chat.lastMessage;
  const typing = whoIsTyping(chat, me);
  const muted = !!chat.muted?.[me];
  const online = !group && !!other && canSeePresence(other, mine, true) && isOnline(other);
  const fromMe = !!last && last.from === me;
  const read = fromMe && (group ? chat.members.every((m) => m === me || (chat.unread?.[m] ?? 0) === 0) : (chat.unread?.[chat.members.find((m) => m !== me) ?? ''] ?? 0) === 0 && ticksOn(other, mine));
  const sender = last && group && !fromMe ? `${(chat.names[last.from] ?? 'Someone').split(' ')[0]}: ` : '';
  const text = typing.length ? (group ? `${typing[0].split(' ')[0]} is typing…` : 'typing…') : last ? last.text : 'Say hello';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${group ? 'Group ' : ''}${title}. ${unread ? `${unread} unread. ` : ''}${sender}${text}`}
      accessibilityHint="Hold for pin and mute"
      onPress={() => router.push({ pathname: '/chat/[id]', params: { id: chat.id } })}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 12, paddingLeft: 14, borderRadius: 18, backgroundColor: pressed ? colors.lime100 : '#FFFFFF', shadowColor: '#0A1F44', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 })}
    >
      {group ? (
        <View>
          {chat.photoURL ? (
            <Avatar name={title} size={56} rounded={18} uri={chat.photoURL} />
          ) : (
            <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="group" color={colors.lime} size={28} />
            </View>
          )}
          <View style={{ position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.lime, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="group" color={colors.navy} size={12} />
          </View>
        </View>
      ) : (
        <View>
          <Avatar name={title} size={56} rounded={999} uri={other?.photoURL} />
          {online && <View style={{ position: 'absolute', right: 1, bottom: 1, width: 16, height: 16, borderRadius: 8, backgroundColor: '#22C55E', borderWidth: 3, borderColor: '#FFFFFF' }} />}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 4, paddingVertical: 14, paddingRight: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
            <T style={{ fontFamily: fonts.display, fontSize: 17, flexShrink: 1 }} numberOfLines={1}>
              {title}
            </T>

          </View>
          <T style={{ fontSize: 15, color: unread ? colors.lime600 : colors.muted, fontFamily: unread ? fonts.extrabold : fonts.regular }}>{shortTime(chat.updatedAt ?? null)}</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {!typing.length && fromMe && <ReadTicks read={read} />}
          <T style={{ flex: 1, fontSize: 15, color: typing.length ? colors.lime600 : colors.muted, fontFamily: typing.length ? fonts.bold : fonts.regular }} numberOfLines={1}>
            {!typing.length && !!sender && <T style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.ink }}>{sender}</T>}
            {text}
          </T>
          {pinned && <Icon name="pin" color={colors.muted} size={16} />}
          {muted && <Icon name="bell" color={colors.muted} size={16} />}
          {unread > 0 && (
            <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 999, backgroundColor: muted ? colors.soft : colors.lime, alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontSize: 15, fontFamily: fonts.extrabold, color: colors.navy }}>{unread > 99 ? '99+' : String(unread)}</T>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}
