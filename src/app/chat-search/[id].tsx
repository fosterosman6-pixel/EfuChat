import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Header, IconButton, T, ScaledTextInput } from '../../components/ui';
import { searchMessages, shortTime, subscribeChat } from '../../lib/chats';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../lib/theme';
import type { Chat, Message } from '../../lib/types';

/** Search inside one chat. Messages are sealed, so this runs on this phone over the latest 1,000 messages. */
export default function ChatSearch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [chat, setChat] = useState<Chat | null>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Message[] | null>(null);
  const [busy, setBusy] = useState(false);
  const me = profile?.uid ?? '';

  useEffect(() => (id ? subscribeChat(id, setChat) : undefined), [id]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits(null);
      return;
    }
    let live = true;
    setBusy(true);
    const t = setTimeout(() => {
      searchMessages(String(id), q).then(
        (r) => live && (setHits(r), setBusy(false)),
        () => live && (setHits([]), setBusy(false)),
      );
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, id]);

  function snippet(text: string) {
    const i = text.toLowerCase().indexOf(q.trim().toLowerCase());
    if (i < 0) return <T style={{ fontSize: 16 }}>{text}</T>;
    const start = Math.max(0, i - 40);
    const end = i + q.trim().length;
    return (
      <T style={{ fontSize: 16, lineHeight: 22 }}>
        {start > 0 ? '…' : ''}
        {text.slice(start, i)}
        <T style={{ backgroundColor: colors.lime100, fontFamily: fonts.bold }}>{text.slice(i, end)}</T>
        {text.slice(end, end + 120)}
      </T>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
      <Header>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 }}>
          <IconButton name="back" label="Back" onPress={() => router.back()} />
          <ScaledTextInput
            accessibilityLabel="Search messages"
            value={q}
            onChangeText={setQ}
            autoFocus
            placeholder="Search messages"
            placeholderTextColor={colors.soft}
            style={{ flex: 1, color: '#FFFFFF', fontSize: 17, fontFamily: fonts.regular, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 14, paddingHorizontal: 14, height: 44 }}
          />
        </View>
      </Header>
      {busy ? (
        <ActivityIndicator color={colors.navy} style={{ marginTop: 24 }} />
      ) : (
        <FlatList
          data={hits ?? []}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          ListHeaderComponent={hits ? <T style={{ padding: 16, fontSize: 15, color: colors.muted }}>{hits.length === 1 ? '1 result' : `${hits.length} results`}</T> : <T style={{ padding: 16, fontSize: 15, color: colors.muted }}>Type at least 2 letters.</T>}
          ListFooterComponent={<T style={{ padding: 16, fontSize: 14, color: colors.muted }}>Searches only on this phone (the latest 1,000 messages), because messages are sealed.</T>}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.surface100 }}>
              <T style={{ fontSize: 16, fontFamily: fonts.bold, color: colors.navy }}>
                {item.from === me ? 'You' : (chat?.names[item.from] ?? 'Someone')}
                <T style={{ fontSize: 13, fontFamily: fonts.regular, color: colors.muted }}>{`  ${shortTime(item.createdAt as never)}`}</T>
              </T>
              {snippet(item.text)}
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
