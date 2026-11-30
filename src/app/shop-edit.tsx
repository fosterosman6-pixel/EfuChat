import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dialog } from '../components/Dialog';
import { Button, Header, Icon, ScaledTextInput, T, Toggle } from '../components/ui';
import { DAYS, DEFAULT_HOURS, getShop, openNow, saveShop } from '../lib/orders';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';

/** Times every 30 minutes from 05:00 to 23:00. */
const TIMES = Array.from({ length: 37 }, (_, i) => {
  const m = 5 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? '30' : '00'}`;
});
type Pick = { day: number | 'brk'; end: 'from' | 'to' } | null;

/** Shop name, town, about, opening hours (with a break), and matola delivery. */
export default function ShopEdit() {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [town, setTown] = useState('');
  const [about, setAbout] = useState('');
  const [delivery, setDelivery] = useState(false);
  const [hours, setHours] = useState<string[]>(DEFAULT_HOURS);
  const [brk, setBrk] = useState('');
  const [pick, setPick] = useState<Pick>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!profile) return;
    getShop(profile.uid).then((s) => {
      setName(s?.name ?? `${profile.name.split(' ')[0]}'s shop`);
      setTown(s?.town ?? profile.town ?? '');
      setAbout(s?.about ?? '');
      setDelivery(!!s?.delivery);
      if (s?.hours?.length === 7) setHours(s.hours);
      setBrk(s?.brk ?? '');
    }, () => {});
  }, [profile]);

  const open = openNow({ hours, brk });
  const remembered = (d: number) => hours[d] || '08:00-17:00';

  function setDay(d: number, v: string) {
    setHours((h) => h.map((x, i) => (i === d ? v : x)));
  }
  function choose(t: string) {
    if (!pick) return;
    const cur = pick.day === 'brk' ? brk || '12:00-13:00' : remembered(pick.day);
    let [from, to] = cur.split('-');
    if (pick.end === 'from') from = t;
    else to = t;
    if (from >= to) return dialog('Check the times', 'The closing time must be after the opening time.');
    const v = `${from}-${to}`;
    if (pick.day === 'brk') setBrk(v);
    else setDay(pick.day, v);
    setPick(null);
  }
  function sameForAll() {
    const first = hours.find(Boolean) ?? '08:00-17:00';
    setHours((h) => h.map((x) => (x ? first : x)));
  }

  async function save() {
    if (!profile) return;
    if (name.trim().length < 2) return dialog('Shop name', 'Give your shop a name.');
    setBusy(true);
    try {
      await saveShop(profile.uid, { name, town, about, delivery, hours, brk });
      router.back();
    } catch {
      dialog('Could not save', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const field = { minHeight: 54, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, fontSize: 17 } as const;
  const label = (t: string) => <T style={{ fontSize: 13, fontFamily: fonts.bold, color: colors.muted, marginTop: 8, letterSpacing: 0.4 }}>{t}</T>;

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.surface100 }}>
      <Header title="Edit shop" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        {label('SHOP NAME')}
        <ScaledTextInput accessibilityLabel="Shop name" value={name} onChangeText={setName} maxLength={60} style={field} />
        {label('TOWN')}
        <View style={[field, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
          <Icon name="pin" color={colors.lime600} size={20} />
          <ScaledTextInput accessibilityLabel="Town" value={town} onChangeText={setTown} maxLength={60} placeholder="e.g. Mangochi" placeholderTextColor={colors.muted} style={{ flex: 1, fontSize: 17, color: colors.ink }} />
        </View>
        {label('ABOUT')}
        <ScaledTextInput accessibilityLabel="About your shop" value={about} onChangeText={setAbout} maxLength={300} multiline placeholder="What you sell, where to find you…" placeholderTextColor={colors.muted} style={[field, { minHeight: 96, paddingVertical: 12, textAlignVertical: 'top' }]} />

        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, marginTop: 10, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T style={{ flex: 1, fontFamily: fonts.extrabold, fontSize: 18 }}>Opening hours</T>
            {open !== null && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: open ? colors.lime600 : colors.danger }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: open ? colors.lime600 : colors.danger }} />
                <T style={{ fontSize: 14, fontFamily: fonts.bold, color: open ? colors.lime600 : colors.danger }}>{open ? 'Open now' : 'Closed now'}</T>
              </View>
            )}
          </View>
          <Pressable accessibilityRole="button" onPress={sameForAll} hitSlop={6} style={{ alignSelf: 'flex-end', paddingVertical: 6 }}>
            <T style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.lime600, textDecorationLine: 'underline' }}>Same hours for all open days</T>
          </Pressable>
          {DAYS.map((d, i) => {
            const v = hours[i];
            const [from, to] = remembered(i).split('-');
            return (
              <View key={d} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 }}>
                <T style={{ width: 104, fontFamily: fonts.bold, fontSize: 16, color: v ? colors.ink : colors.muted }}>{d}</T>
                {v ? (
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <TimeBtn t={from} a11y={`${d} opens`} onPress={() => setPick({ day: i, end: 'from' })} />
                    <T style={{ color: colors.muted }}>–</T>
                    <TimeBtn t={to} a11y={`${d} closes`} onPress={() => setPick({ day: i, end: 'to' })} />
                  </View>
                ) : (
                  <T style={{ flex: 1, color: colors.muted, fontSize: 16 }}>Closed</T>
                )}
                <Toggle value={!!v} onChange={(on) => setDay(i, on ? remembered(i) : '')} label={`${d} open`} />
              </View>
            );
          })}
          <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.line, marginTop: 6, paddingTop: 10 }}>
            {brk ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }}>
                <T style={{ width: 104, fontFamily: fonts.bold, fontSize: 16 }}>Break</T>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <TimeBtn t={brk.split('-')[0]} a11y="Break starts" onPress={() => setPick({ day: 'brk', end: 'from' })} />
                  <T style={{ color: colors.muted }}>–</T>
                  <TimeBtn t={brk.split('-')[1]} a11y="Break ends" onPress={() => setPick({ day: 'brk', end: 'to' })} />
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Remove break" onPress={() => setBrk('')} hitSlop={8} style={{ padding: 6 }}>
                  <Icon name="close" color={colors.danger} size={20} />
                </Pressable>
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={() => setBrk('12:00-13:00')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                <Icon name="plus" color={colors.lime600} size={20} />
                <T style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.lime600 }}>Add break time</T>
              </Pressable>
            )}
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, marginTop: 8 }}>
          <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: colors.lime100, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="truck" color={colors.lime600} size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <T style={{ fontFamily: fonts.bold, fontSize: 16 }}>I can deliver by matola</T>
            <T style={{ fontSize: 14, color: colors.muted }}>Buyers can choose matola delivery on your items</T>
          </View>
          <Toggle value={delivery} onChange={setDelivery} label="I can deliver by matola" />
        </View>
        <Button title="Save shop" onPress={save} loading={busy} style={{ marginTop: 12 }} />
      </ScrollView>

      <Modal visible={!!pick} transparent animationType="slide" onRequestClose={() => setPick(null)}>
        <Pressable accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(10,34,83,0.55)' }} onPress={() => setPick(null)} />
        <View style={{ maxHeight: '60%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: insets.bottom + 16, gap: 12 }}>
          <T style={{ fontFamily: fonts.extrabold, fontSize: 20 }}>
            {pick ? `${pick.day === 'brk' ? 'Break' : DAYS[pick.day]} · ${pick.end === 'from' ? (pick.day === 'brk' ? 'starts' : 'opens') : pick.day === 'brk' ? 'ends' : 'closes'}` : ''}
          </T>
          <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {TIMES.map((t) => {
              const cur = pick ? (pick.day === 'brk' ? brk : remembered(pick.day)).split('-')[pick.end === 'from' ? 0 : 1] : '';
              const on = t === cur;
              return (
                <Pressable key={t} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => choose(t)} style={{ width: '23%', minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.navy : colors.surface100 }}>
                  <T style={{ fontFamily: fonts.bold, fontSize: 16, color: on ? '#FFFFFF' : colors.ink }}>{t}</T>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function TimeBtn({ t, a11y, onPress }: { t: string; a11y: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${a11y} ${t}. Change`} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 42, paddingHorizontal: 10, borderRadius: 10, backgroundColor: colors.surface100 }}>
      <Icon name="clock" color={colors.navy} size={15} />
      <T style={{ fontFamily: fonts.bold, fontSize: 16 }}>{t}</T>
    </Pressable>
  );
}
