import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dialog } from '../../components/Dialog';
import { QrCode } from '../../components/QrCode';
import { Button, Card, Header, T } from '../../components/ui';
import { createInvite, currentInvite, isAdmin, revokeInvites, subscribeChat } from '../../lib/chats';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../lib/theme';
import type { Chat } from '../../lib/types';

/**
 * Invite link for a group. The group key inside the invite is sealed with a secret that lives only in the link,
 * so the link is shown right after it is made on this phone. If the link is lost, "Reset link" makes a new one.
 */
export default function GroupInvite() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [chat, setChat] = useState<Chat | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [exists, setExists] = useState<boolean | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const me = profile?.uid ?? '';

  useEffect(() => (id ? subscribeChat(id, setChat) : undefined), [id]);
  useEffect(() => {
    if (id) currentInvite(id).then((i) => setExists(!!i), () => setExists(false));
  }, [id]);

  if (!chat) return <View style={{ flex: 1, backgroundColor: colors.surface100 }} />;
  if (!isAdmin(chat, me)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
        <Header title="Invite to group" onBack={() => router.back()} />
        <T style={{ padding: 20, fontSize: 16 }}>Only group admins can see and reset the invite link.</T>
      </View>
    );
  }

  async function make() {
    setBusy(true);
    try {
      setLink(await createInvite(chat!, me));
      setExists(true);
    } catch {
      dialog('Could not make the link', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    dialog('Reset link?', 'The old link and QR code stop working straight away.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: make },
    ]);
  }
  function stop() {
    dialog('Turn off the link?', 'Nobody can join with the old link or QR code.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Turn off',
        style: 'destructive',
        onPress: () =>
          revokeInvites(chat!.id).then(
            () => {
              setLink(null);
              setExists(false);
            },
            () => dialog('Could not turn it off', 'Try again.'),
          ),
      },
    ]);
  }
  const name = chat.groupName ?? 'Group';
  const message = link ? `Join "${name}" on EfuChat: ${link}` : '';

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
      <Header title="Invite to group" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
        <T style={{ fontSize: 17, lineHeight: 25 }}>
          Anyone with this link can join <T style={{ fontFamily: fonts.extrabold }}>{name}</T> (up to 256 people). Messages stay sealed: the link carries the key.
        </T>
        {exists === null || busy ? (
          <ActivityIndicator color={colors.navy} />
        ) : link ? (
          <>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14 }}>
              <T style={{ fontSize: 14, color: colors.ink }}>{link}</T>
            </View>
            <Button title="Copy link" icon="copy" onPress={() => Clipboard.setStringAsync(link).then(() => dialog('Copied', 'The invite link is copied.'))} />
            <Button title="Share on WhatsApp" variant="navy" icon="share" onPress={() => Share.share({ message })} />
            <Pressable accessibilityRole="button" onPress={() => setShowQr((v) => !v)} style={{ paddingVertical: 8 }}>
              <T style={{ fontSize: 16, fontFamily: fonts.bold, color: colors.navy }}>{showQr ? 'Hide QR code' : 'Show QR code (scan to join)'}</T>
            </Pressable>
            {showQr && (
              <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                <QrCode value={link} size={260} />
              </View>
            )}
          </>
        ) : exists ? (
          <Card style={{ padding: 16, gap: 10 }}>
            <T style={{ fontSize: 16, lineHeight: 23 }}>A link is on. For safety it cannot be shown again, because only the link itself holds the secret. Make a new link to copy or share it.</T>
            <Button title="Make a new link" onPress={reset} />
          </Card>
        ) : (
          <Button title="Make an invite link" onPress={make} />
        )}
        {(link || exists) && (
          <>
            {link && (
              <Pressable accessibilityRole="button" onPress={reset} style={{ paddingVertical: 10 }}>
                <T style={{ fontSize: 16, fontFamily: fonts.bold, color: colors.danger }}>Reset link</T>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" onPress={stop} style={{ paddingVertical: 10 }}>
              <T style={{ fontSize: 16, fontFamily: fonts.bold, color: colors.danger }}>Turn off link</T>
            </Pressable>
          </>
        )}
        <T style={{ fontSize: 14, color: colors.muted }}>Only admins can see and reset the link. When someone is removed from the group, old links stop working.</T>
      </ScrollView>
    </View>
  );
}
