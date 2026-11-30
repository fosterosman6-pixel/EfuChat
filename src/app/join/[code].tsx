import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { dialog } from '../../components/Dialog';
import { Button, Header, T } from '../../components/ui';
import { joinByInvite, parseInviteCode, previewInvite } from '../../lib/chats';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../lib/theme';

/** Opens from efuchat://join/<code> (or a scanned QR): shows the group name, then joins. */
export default function Join() {
  const { code: raw } = useLocalSearchParams<{ code: string }>();
  const { profile } = useSession();
  const code = parseInviteCode(String(raw ?? ''));
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<'load' | 'ready' | 'bad'>('load');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code) return setState('bad');
    previewInvite(code).then(
      (inv) => {
        setName(inv?.name ?? null);
        setState(inv ? 'ready' : 'bad');
      },
      () => setState('bad'),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw]);

  async function join() {
    if (!code || !profile) return;
    setBusy(true);
    try {
      const id = await joinByInvite(profile, code);
      router.dismissAll();
      router.push({ pathname: '/chat/[id]', params: { id } });
    } catch (e) {
      dialog('Could not join', e instanceof Error && e.message.startsWith('This link') ? e.message : 'The link may be old, or the group is full. Ask an admin for a new link.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
      <Header title="Join group" onBack={() => router.back()} />
      <View style={{ padding: 24, gap: 16, alignItems: 'center' }}>
        {state === 'load' && <ActivityIndicator color={colors.navy} />}
        {state === 'bad' && <T style={{ fontSize: 17, textAlign: 'center' }}>This invite link is not valid any more. Ask a group admin for a new one.</T>}
        {state === 'ready' && (
          <>
            <T style={{ fontSize: 17, textAlign: 'center' }}>You are invited to join</T>
            <T style={{ fontSize: 24, fontFamily: fonts.extrabold, textAlign: 'center' }}>{name ?? 'a group'}</T>
            <Button title="Join group" onPress={join} loading={busy} style={{ alignSelf: 'stretch' }} />
          </>
        )}
      </View>
    </View>
  );
}
