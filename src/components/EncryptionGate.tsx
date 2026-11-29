import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type E2eeStatus, isPinOk, resetEncryption, restoreWithPin, savePinBackup, startE2ee } from '../lib/e2ee';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';
import { Button, T } from './ui';

const MAX = 12;

/**
 * Starts encryption after sign-in and shows the PIN screen when it is needed:
 * "needs_backup" = new key, choose a PIN (twice); "needs_pin" = key lives elsewhere, enter the PIN or start fresh.
 */
export function EncryptionGate() {
  const { profile } = useSession();
  const uid = profile?.uid;
  const [status, setStatus] = useState<E2eeStatus | 'loading'>('loading');
  const [skipped, setSkipped] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    startE2ee(uid).then(
      (s) => alive && setStatus(s),
      () => alive && setStatus('ready'),
    );
    return () => {
      alive = false;
    };
  }, [uid]);

  if (!uid || status === 'loading' || status === 'ready' || (status === 'needs_backup' && skipped)) return null;
  return (
    <Modal visible animationType="slide" onRequestClose={() => {}}>
      <PinScreen mode={status} onDone={() => setStatus('ready')} onSkip={status === 'needs_backup' ? () => setSkipped(true) : undefined} />
    </Modal>
  );
}

function PinScreen({ mode, onDone, onSkip }: { mode: 'needs_pin' | 'needs_backup'; onDone: () => void; onSkip?: () => void }) {
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState('');
  const [first, setFirst] = useState<string | null>(null); // the PIN typed the first time, while confirming
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const restoring = mode === 'needs_pin';

  const press = useCallback((k: string) => {
    setError('');
    setPin((p) => (k === 'del' ? p.slice(0, -1) : p.length < MAX ? p + k : p));
  }, []);

  const submit = async () => {
    if (!isPinOk(pin)) return setError('Use 6 to 12 digits.');
    if (!restoring && first === null) {
      setFirst(pin);
      setPin('');
      return;
    }
    if (!restoring && first !== pin) {
      setFirst(null);
      setPin('');
      return setError('The two PINs were different. Start again.');
    }
    setBusy(true);
    try {
      if (restoring) await restoreWithPin(pin);
      else await savePinBackup(pin);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const startFresh = () =>
    Alert.alert('Start fresh?', 'You will not be able to read your old chats on this phone, and nobody can get them back. New chats work as normal.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Start fresh',
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          resetEncryption().then(onDone, () => {
            setBusy(false);
            setError('Could not start fresh. Try again.');
          });
        },
      },
    ]);

  const title = restoring ? 'Enter your PIN' : first === null ? 'Protect your chats' : 'Type the PIN again';
  const text = restoring
    ? 'Your chats are private. Type the PIN you chose to open them on this phone.'
    : first === null
      ? 'Choose a PIN. If you change phones, this PIN brings your chats back.'
      : 'Type the same PIN once more to be sure.';

  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + 16, paddingBottom: 18, paddingHorizontal: 20 }}>
        <T style={{ color: '#FFFFFF', fontSize: 22, fontFamily: fonts.bold }}>{title}</T>
      </View>
      <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <T style={{ fontSize: 17, lineHeight: 24, color: colors.ink, marginTop: 8 }}>{text}</T>
        <T style={{ fontSize: 17, lineHeight: 24, color: colors.ink, marginTop: 10 }}>
          <T style={{ fontFamily: fonts.bold }}>EfuChat cannot reset it.</T> {restoring ? 'Forget it and you can only start fresh.' : 'Forget it and old chats are lost.'}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 14, justifyContent: 'center', marginVertical: 24, minHeight: 24 }}>
        {Array.from({ length: Math.max(6, pin.length) }, (_, i) => (
          <View key={i} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: colors.navy, backgroundColor: i < pin.length ? colors.navy : 'transparent' }} />
        ))}
      </View>
      {!!error && <T style={{ color: colors.danger, textAlign: 'center', fontSize: 16, marginBottom: 8 }}>{error}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 28, gap: 12, justifyContent: 'center' }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k, i) =>
          k === '' ? (
            <View key={i} style={{ width: '30%' }} />
          ) : (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={k === 'del' ? 'Delete' : k}
              onPress={() => press(k)}
              style={({ pressed }) => ({ width: '30%', paddingVertical: 14, borderRadius: 14, alignItems: 'center', backgroundColor: pressed ? colors.greyTint : colors.surface100 })}
            >
              <T style={{ fontSize: 26, fontFamily: fonts.semibold, color: colors.navy }}>{k === 'del' ? '⌫' : k}</T>
            </Pressable>
          ),
        )}
      </View>
      <View style={{ paddingHorizontal: 20, marginTop: 20, gap: 8 }}>
        <Button title={restoring ? 'Open my chats' : first === null ? 'Next' : 'Save PIN'} onPress={submit} loading={busy} disabled={pin.length < 6} />
        {restoring && <T onPress={startFresh} style={{ textAlign: 'center', fontSize: 16, color: colors.danger, paddingVertical: 10 }}>Forgot my PIN: start fresh</T>}
        {onSkip && <T onPress={onSkip} style={{ textAlign: 'center', fontSize: 16, color: colors.muted, paddingVertical: 10 }}>Not now</T>}
      </View>
    </View>
  );
}
