import { signOut } from '@react-native-firebase/auth';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dialog } from '../components/Dialog';
import { Button, Header, ScaledTextInput, T, styles as ui } from '../components/ui';
import { deleteMyAccount, needsFreshSignIn, sendFreshCode } from '../lib/account';
import { auth } from '../lib/firebase';
import { colors, fonts } from '../lib/theme';

type Confirmation = { confirm: (code: string) => Promise<unknown> };

/** Delete my account. Asks for a new SMS code first when the last sign-in is not recent. */
export default function DeleteAccount() {
  const insets = useSafeAreaInsets();
  const [word, setWord] = useState('');
  const [code, setCode] = useState('');
  const [conf, setConf] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      await deleteMyAccount();
      await signOut(auth).catch(() => {});
      router.replace('/welcome');
    } catch (e) {
      dialog('Not deleted', e instanceof Error && e.message ? 'Something went wrong. Check your connection and try again.' : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    if (word.trim().toUpperCase() !== 'DELETE') return dialog('Type DELETE', 'Type the word DELETE to confirm.');
    if (!needsFreshSignIn()) return run();
    setBusy(true);
    try {
      setConf(await sendFreshCode());
    } catch {
      dialog('Could not send the code', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode() {
    if (!conf) return;
    setBusy(true);
    try {
      await conf.confirm(code.trim());
    } catch {
      setBusy(false);
      return dialog('Wrong code', 'Check the code and try again.');
    }
    setBusy(false);
    await run();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.surface100 }} behavior="padding">
      <Header title="Delete my account" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: colors.dangerTint, borderRadius: 14, padding: 14, gap: 6 }}>
          <T style={{ fontSize: 17, fontFamily: fonts.bold, color: '#7A1A12' }}>This cannot be undone.</T>
          {[
            'Your profile, username, posts, stories and listings are removed.',
            'Your PIN backup is deleted, so your old chats can never be read again, by anyone.',
            'Messages you sent stay in other people’s chats, locked.',
            'Money you sent or received is not affected, and payment records we must keep by law stay.',
          ].map((l) => (
            <T key={l} style={{ fontSize: 16, lineHeight: 22, color: '#7A1A12' }}>
              • {l}
            </T>
          ))}
        </View>
        {conf ? (
          <>
            <T style={{ fontSize: 17, lineHeight: 24, paddingHorizontal: 4 }}>We sent a new code by SMS to confirm it is you. Type it here.</T>
            <ScaledTextInput value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={8} placeholder="SMS code" style={ui.input} />
            <Button title="Delete my account" onPress={confirmCode} loading={busy} disabled={code.trim().length < 6} style={{ backgroundColor: colors.danger }} />
          </>
        ) : (
          <>
            <T style={{ fontSize: 17, paddingHorizontal: 4 }}>
              Type <T style={{ fontFamily: fonts.bold }}>DELETE</T> to confirm.
            </T>
            <ScaledTextInput value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" style={ui.input} />
            <Button title="Delete my account" onPress={start} loading={busy} disabled={word.trim().length < 6} style={{ backgroundColor: colors.danger }} />
            <T style={{ fontSize: 15, color: colors.muted, paddingHorizontal: 4 }}>You may be asked to confirm with a new SMS code first.</T>
          </>
        )}
        <Button title="Cancel" variant="outline" onPress={() => router.back()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
