import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dialog } from './Dialog';
import { Icon, ScaledTextInput, T } from './ui';
import { nearestTown, REGIONS, TOWNS } from '../lib/towns';
import { colors, fonts } from '../lib/theme';

const RECENT_KEY = 'efuchat.marketRecentTowns';
const SHOW = 6;

/** "Where are you shopping?": my location, recent towns, towns by region with how many items each has. */
export function TownPicker({
  visible, onClose, current, anywhere, counts, total, onPick, noCounts,
}: {
  visible: boolean;
  onClose: () => void;
  current: string;
  anywhere: string;
  /** how many items each town has right now (lower-case town name → count) */
  counts: (town: string) => number;
  total: number;
  onPick: (town: string) => void;
  /** hide the item counts (when picking a place for a post) */
  noCounts?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (visible) AsyncStorage.getItem(RECENT_KEY).then((v) => setRecent(v ? (JSON.parse(v) as string[]) : []), () => {});
  }, [visible]);

  function pick(t: string) {
    if (t !== anywhere) {
      const next = [t, ...recent.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 4);
      setRecent(next);
      AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
    }
    setQ('');
    onPick(t);
  }

  async function useLocation() {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return dialog('Location is off', 'Allow location for EfuChat to find your town, or pick it from the list.');
      const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const { town, km } = nearestTown(pos.coords.latitude, pos.coords.longitude);
      if (km > 150) return dialog('Outside Malawi?', 'Your location looks far from Malawi. Pick a town from the list.');
      pick(town.name);
    } catch {
      dialog('Could not find you', 'Turn on location (GPS) and try again, or pick your town from the list.');
    } finally {
      setLocating(false);
    }
  }

  const needle = q.trim().toLowerCase();
  const found = useMemo(() => (needle ? TOWNS.filter((t) => t.name.toLowerCase().includes(needle)) : []), [needle]);
  const byCount = (a: string, b: string) => counts(b) - counts(a);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(10,34,83,0.55)' }} onPress={onClose} />
      <View style={{ maxHeight: '88%', backgroundColor: colors.surface100, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingBottom: insets.bottom + 12 }}>
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 999, backgroundColor: colors.line, marginBottom: 8 }} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 8 }}>
          <T style={{ fontFamily: fonts.extrabold, fontSize: 22 }}>Where are you shopping?</T>
          <ScaledTextInput
            accessibilityLabel="Search towns and areas"
            value={q}
            onChangeText={setQ}
            placeholder={`Search ${TOWNS.length} towns and areas`}
            placeholderTextColor={colors.muted}
            onSubmitEditing={() => q.trim().length >= 2 && pick(found[0]?.name ?? q.trim())}
            style={{ minHeight: 54, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, fontSize: 17 }}
          />

          {needle ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {found.map((t) => (
                <TownChip key={t.name} name={t.name} n={noCounts ? undefined : counts(t.name)} on={current === t.name} onPress={() => pick(t.name)} />
              ))}
              {q.trim().length >= 2 && !found.some((t) => t.name.toLowerCase() === needle) && (
                <TownChip name={`Use “${q.trim()}”`} n={-1} on={false} onPress={() => pick(q.trim())} />
              )}
            </View>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={useLocation}
                disabled={locating}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, padding: 12, borderRadius: 16, backgroundColor: colors.navy }}
              >
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
                  {locating ? <ActivityIndicator color={colors.navy} /> : <Icon name="pin" color={colors.navy} size={22} />}
                </View>
                <View style={{ flex: 1 }}>
                  <T style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 17 }}>{locating ? 'Finding your town…' : 'Use my location'}</T>
                  <T style={{ color: colors.soft, fontSize: 14 }}>Finds your town and shows items near you</T>
                </View>
              </Pressable>

              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: current === anywhere }}
                onPress={() => pick(anywhere)}
                style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 14, borderRadius: 16, backgroundColor: current === anywhere ? colors.navy : '#FFFFFF', borderWidth: current === anywhere ? 0 : 1, borderColor: colors.line }}
              >
                <T style={{ flex: 1, fontFamily: fonts.bold, fontSize: 17, color: current === anywhere ? '#FFFFFF' : colors.ink }}>{anywhere}</T>
                {!noCounts && <T style={{ fontSize: 15, color: current === anywhere ? colors.lime : colors.muted }}>{`${total} ${total === 1 ? 'item' : 'items'}`}</T>}
              </Pressable>

              {recent.length > 0 && (
                <>
                  <Label>RECENT</Label>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {recent.map((t) => (
                      <TownChip key={t} name={t} n={noCounts ? undefined : counts(t)} on={current === t} onPress={() => pick(t)} />
                    ))}
                  </View>
                </>
              )}

              {REGIONS.map((r) => {
                const names = TOWNS.filter((t) => t.region === r).map((t) => t.name).sort(byCount);
                const all = open[r] || names.length <= SHOW;
                const shown = all ? names : names.slice(0, SHOW);
                return (
                  <View key={r} style={{ gap: 8 }}>
                    <Label>{`${r.toUpperCase()} REGION`}</Label>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {shown.map((t) => (
                        <TownChip key={t} name={t} n={noCounts ? undefined : counts(t)} on={current === t} onPress={() => pick(t)} />
                      ))}
                      {!all && (
                        <Pressable accessibilityRole="button" onPress={() => setOpen({ ...open, [r]: true })} style={chip(false)}>
                          <T style={{ fontFamily: fonts.bold, color: colors.lime600 }}>{`All ${names.length} ▾`}</T>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const chip = (on: boolean) =>
  ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, backgroundColor: on ? colors.navy : '#FFFFFF', borderWidth: on ? 0 : 1, borderColor: colors.line }) as const;

function TownChip({ name, n, on, onPress }: { name: string; n?: number; on: boolean; onPress: () => void }) {
  const empty = n === 0;
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={n != null && n >= 0 ? `${name}, ${n} items` : name} onPress={onPress} style={chip(on)}>
      <T style={{ fontFamily: fonts.bold, fontSize: 16, color: on ? '#FFFFFF' : empty ? colors.muted : colors.ink }}>
        {`${name}${n != null && n > 0 ? ` · ${n}` : ''}${on ? ' ✓' : ''}`}
      </T>
    </Pressable>
  );
}

function Label({ children }: { children: string }) {
  return <T style={{ fontSize: 13, fontFamily: fonts.bold, color: colors.muted, letterSpacing: 0.4, marginTop: 4 }}>{children}</T>;
}
