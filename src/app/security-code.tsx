import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Header, T } from '../components/ui';
import { codeFor } from '../lib/e2ee';
import { colors, fonts } from '../lib/theme';

/** Both people see the same eight numbers when no one is listening in. Verified marks are kept on this phone. */
export default function SecurityCode() {
  const { uid, name } = useLocalSearchParams<{ uid: string; name: string }>();
  const [code, setCode] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const verified = useVerified(uid);

  useEffect(() => {
    if (!uid) return;
    codeFor(uid).then(setCode, (e) => setError(e instanceof Error ? e.message : 'Could not load the code.'));
  }, [uid]);

  const first = (name ?? 'them').split(' ')[0];
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
      <Header title="Security code" onBack={() => router.back()} />
      <View style={{ padding: 20, gap: 14 }}>
        <T style={{ fontSize: 17, lineHeight: 24, color: colors.ink }}>
          To check that your chat with <T style={{ fontFamily: fonts.bold }}>{name}</T> is private, compare these numbers on both phones. Meet in person or call each other.
        </T>
        {code ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginVertical: 8 }}>
            {code.map((g, i) => (
              <T key={i} style={{ width: '25%', textAlign: 'center', fontSize: 22, fontFamily: fonts.bold, color: colors.navy, paddingVertical: 8, letterSpacing: 1 }}>
                {g}
              </T>
            ))}
          </View>
        ) : (
          <T style={{ fontSize: 16, color: error ? colors.danger : colors.muted }}>{error || 'Loading…'}</T>
        )}
        <T style={{ fontSize: 16, color: colors.muted, textAlign: 'center' }}>If they match, nobody is listening in on your chat with {first}.</T>
        {!!code && <Button title={verified.on ? '✓ Verified (tap to undo)' : 'Mark as verified'} variant={verified.on ? 'outline' : 'primary'} onPress={verified.toggle} />}
      </View>
    </View>
  );
}

const VERIFIED_KEY = 'efuchat.e2eeVerified';

/** "Verified" marks are kept on this phone only. */
function useVerified(uid?: string) {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    AsyncStorage.getItem(VERIFIED_KEY).then((v) => {
      try {
        if (v) setList(JSON.parse(v));
      } catch {}
    });
  }, []);
  const on = !!uid && list.includes(uid);
  return {
    on,
    toggle: () => {
      if (!uid) return;
      const next = on ? list.filter((x) => x !== uid) : [...list, uid];
      setList(next);
      AsyncStorage.setItem(VERIFIED_KEY, JSON.stringify(next));
    },
  };
}
