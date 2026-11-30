import { doc, getDoc } from '@react-native-firebase/firestore';
import { getAuth } from '@react-native-firebase/auth';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Header, Icon, ScaledTextInput, T } from '../components/ui';
import { dialog } from '../components/Dialog';
import { openDirectChat, subscribeChats, chatTitle } from '../lib/chats';
import { db } from '../lib/firebase';
import { getPayout, localNumber, mk, openUssd, OPERATOR_NAME, operatorOf, postMoneyMessage, recordUssdPayment, USSD, type Payout } from '../lib/money';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';
import type { Chat } from '../lib/types';

const QUICK = [2000, 5000, 10000, 20000];
type Op = Payout['operator'];

/**
 * Send money with the phone's own Airtel Money / TNM Mpamba menu (USSD). EfuChat copies the receiver's
 * number and opens the menu; the sender enters the PIN there. EfuChat never holds or moves the money:
 * it records what was sent and the receiver confirms it arrived.
 */
export default function SendMoney() {
  const params = useLocalSearchParams<{ uid?: string; name?: string; chatId?: string; amount?: string; note?: string }>();
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [to, setTo] = useState<{ uid: string; name: string; chatId?: string } | null>(params.uid ? { uid: params.uid, name: params.name ?? 'EfuChat user', chatId: params.chatId } : null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [amount, setAmount] = useState(params.amount ?? '');
  const [toNumber, setToNumber] = useState('');
  const [payWith, setPayWith] = useState<Op>('airtel');
  const [note, setNote] = useState(params.note ?? '');
  const [ref, setRef] = useState('');
  const [stage, setStage] = useState<'form' | 'confirm' | 'done'>('form');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const me = profile?.uid ?? '';

  // Pick a person from my direct chats when opened from the Create menu.
  useEffect(() => (me && !to ? subscribeChats(me, (c) => setChats(c.filter((x) => x.type !== 'group'))) : undefined), [me, to]);
  // "Pay with": the network of my own number.
  useEffect(() => {
    if (!me) return;
    getPayout(me).then((p) => {
      const mine = p?.mobile ?? (getAuth().currentUser?.phoneNumber?.startsWith('+265') ? localNumber(getAuth().currentUser!.phoneNumber!) : '');
      const op = operatorOf(mine);
      if (op) setPayWith(op);
    }, () => {});
  }, [me]);
  // "Receives on": the receiving number the other person saved in their Wallet.
  useEffect(() => {
    if (!to) return;
    getPayout(to.uid).then((p) => p?.mobile && setToNumber(p.mobile), () => {});
  }, [to]);

  const value = Number(amount.replace(/\D/g, '')) || 0;
  const toOp = operatorOf(toNumber);
  const first = to?.name.split(' ')[0] ?? '';

  async function openMenu() {
    if (!to) return;
    if (value < 50) return setError('Enter at least MK 50.');
    if (!toOp) return setError(`Enter ${first}'s Airtel Money (099…) or TNM Mpamba (088…) number.`);
    setError('');
    try {
      await openUssd(payWith, toNumber);
      setStage('confirm');
    } catch {
      setError(`Could not open the phone app. Dial ${USSD[payWith]} yourself and send to ${localNumber(toNumber)}.`);
      setStage('confirm');
    }
  }

  async function confirmSent() {
    if (!profile || !to) return;
    setBusy(true);
    try {
      const id = await recordUssdPayment({
        from: profile.uid, fromName: profile.name, to: to.uid, toName: to.name, amount: value,
        toMobile: toNumber, operator: payWith, note, ref,
      });
      const chatId = to.chatId ?? (await openDirectChat(profile, to));
      const snap = await getDoc(doc(db, 'chats', chatId));
      if (snap.exists()) await postMoneyMessage({ id: snap.id, ...snap.data() } as Chat, profile.uid, { id, amount: value, note });
      setStage('done');
    } catch {
      dialog('Could not save', 'Check your internet and try again. The money itself is not affected.');
    } finally {
      setBusy(false);
    }
  }

  if (!to) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
        <Header title="Send money" subtitle="Who are you sending to?" onBack={() => router.back()} />
        <ScrollView contentContainerStyle={{ padding: 12, gap: 8, paddingBottom: insets.bottom + 20 }}>
          {!chats.length && <T style={{ color: colors.muted, padding: 12 }}>Start a chat with someone first, then send them money from here or from the chat.</T>}
          {chats.map((c) => {
            const uid = c.members.find((m) => m !== me) ?? '';
            const name = chatTitle(c, me);
            return (
              <Pressable key={c.id} accessibilityRole="button" onPress={() => setTo({ uid, name, chatId: c.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: '#FFFFFF', borderRadius: 16 }}>
                <Avatar name={name} size={48} rounded={999} />
                <T style={{ flex: 1, fontFamily: fonts.bold, fontSize: 16 }} numberOfLines={1}>{name}</T>
                <Icon name="chev" color={colors.muted} size={18} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  if (stage === 'done') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
        <Header title="Send money" subtitle={`To ${to.name}`} onBack={() => router.back()} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime }}>
            <Icon name="check" color={colors.navy} size={40} />
          </View>
          <T style={{ fontFamily: fonts.extrabold, fontSize: 28 }}>{mk(value)}</T>
          <T style={{ fontFamily: fonts.bold, fontSize: 18, textAlign: 'center' }}>{`Card sent to ${first} in your chat`}</T>
          <T style={{ color: colors.muted, textAlign: 'center' }}>{`${first} will tap "Got it" when the money arrives.`}</T>
          <Button title="Done" onPress={() => router.back()} style={{ alignSelf: 'stretch', marginTop: 10 }} />
        </View>
      </View>
    );
  }

  if (stage === 'confirm') {
    return (
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.surface100 }}>
        <Header title="Send money" subtitle={`To ${to.name}`} onBack={() => setStage('form')} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, gap: 6 }}>
            <T style={{ fontFamily: fonts.extrabold, fontSize: 22 }}>Did the money go?</T>
            <T style={{ fontSize: 16, color: colors.muted }}>{`${mk(value)} to ${first} · ${localNumber(toNumber)}`}</T>
            <T style={{ fontSize: 14, color: colors.muted }}>{`Sent with ${OPERATOR_NAME[payWith]} (${USSD[payWith]}). ${first}'s number was copied: paste it when the menu asks.`}</T>
          </View>
          {!!error && <T style={{ color: colors.danger }}>{error}</T>}
          <T style={{ fontSize: 13, fontFamily: fonts.bold, color: colors.muted }}>TRANSACTION ID FROM THE SMS (OPTIONAL)</T>
          <ScaledTextInput
            accessibilityLabel="Transaction ID from the SMS"
            value={ref}
            onChangeText={setRef}
            maxLength={40}
            autoCapitalize="characters"
            placeholder="CI251130.1042.H12345"
            placeholderTextColor={colors.muted}
            style={{ minHeight: 54, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, fontSize: 17 }}
          />
          <Button title={busy ? 'Saving…' : 'Yes, I sent it'} icon="check" loading={busy} onPress={confirmSent} />
          <Button title="Open the menu again" variant="outline" onPress={openMenu} />
          <Button title="Not yet / cancel" variant="outline" onPress={() => setStage('form')} />
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.surface100 }}>
      <Header title="Send money" subtitle={`To ${to.name}`} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, alignItems: 'center', gap: 10 }}>
          <T style={{ fontSize: 13, fontFamily: fonts.bold, color: colors.muted }}>AMOUNT</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T style={{ fontSize: 30, fontFamily: fonts.extrabold }}>MK</T>
            <ScaledTextInput
              accessibilityLabel="Amount in kwacha"
              value={amount}
              onChangeText={(v) => setAmount(v.replace(/\D/g, '').slice(0, 7))}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={colors.line}
              style={{ fontSize: 30, fontFamily: fonts.extrabold, minWidth: 120, textAlign: 'center' }}
            />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {QUICK.map((q) => (
              <Pressable key={q} accessibilityRole="button" onPress={() => setAmount(String(q))} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: value === q ? colors.navy : colors.surface100 }}>
                <T style={{ fontFamily: fonts.bold, color: value === q ? '#FFFFFF' : colors.ink }}>{q.toLocaleString('en-US')}</T>
              </Pressable>
            ))}
          </View>
        </View>

        <T style={{ fontSize: 13, fontFamily: fonts.bold, color: colors.muted }}>{`${first.toUpperCase()} RECEIVES ON`}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 16, paddingHorizontal: 14, minHeight: 58, borderWidth: 1, borderColor: colors.line }}>
          <Icon name="phone" color={colors.lime600} size={22} />
          <ScaledTextInput
            accessibilityLabel={`${first}'s mobile money number`}
            value={toNumber}
            onChangeText={setToNumber}
            keyboardType="phone-pad"
            placeholder="099… or 088…"
            placeholderTextColor={colors.muted}
            style={{ flex: 1, fontSize: 18 }}
          />
          <T style={{ fontSize: 14, fontFamily: fonts.bold, color: toOp ? colors.navy : colors.muted }}>{toOp ? OPERATOR_NAME[toOp] : ''}</T>
        </View>

        <T style={{ fontSize: 13, fontFamily: fonts.bold, color: colors.muted }}>PAY WITH</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['airtel', 'tnm'] as Op[]).map((o) => (
            <Pressable key={o} accessibilityRole="radio" accessibilityState={{ selected: payWith === o }} onPress={() => setPayWith(o)} style={{ flex: 1, minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: payWith === o ? colors.navy : '#FFFFFF', borderWidth: payWith === o ? 0 : 1, borderColor: colors.line }}>
              <T style={{ fontFamily: fonts.bold, fontSize: 16, color: payWith === o ? '#FFFFFF' : colors.ink }}>{OPERATOR_NAME[o]}</T>
            </Pressable>
          ))}
        </View>

        <ScaledTextInput
          accessibilityLabel="What it's for (optional)"
          value={note}
          onChangeText={setNote}
          maxLength={120}
          placeholder="What it's for (optional), e.g. Transport"
          placeholderTextColor={colors.muted}
          style={{ minHeight: 52, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, fontSize: 16 }}
        />
        {!!error && <T style={{ color: colors.danger }}>{error}</T>}
        <Button title={`Open ${OPERATOR_NAME[payWith]} (${USSD[payWith]})`} icon="send" disabled={!value} onPress={openMenu} />
        <T style={{ fontSize: 14, color: colors.muted, textAlign: 'center' }}>{`Your phone opens the ${OPERATOR_NAME[payWith]} menu. ${first}'s number is copied, ready to paste. You enter your PIN there. EfuChat never holds your money.`}</T>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
