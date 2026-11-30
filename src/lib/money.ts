import { getAuth } from '@react-native-firebase/auth';
import { addDoc, collection, doc, getDoc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from '@react-native-firebase/firestore';
import * as Clipboard from 'expo-clipboard';
import { Linking } from 'react-native';
import Constants from 'expo-constants';
import { postMessage } from './chats';
import { db } from './firebase';
import type { Chat } from './types';

/**
 * Send money with Airtel Money / TNM Mpamba. There is no EfuChat balance: the server charges the
 * sender's mobile money and then pays the receiver's mobile money number straight away.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as { callTokenUrl?: string };
const BASE = (extra.callTokenUrl ?? '').replace(/\/token$/, '');

/** charging/paying/paid/failed/payout_failed: automatic payments (switched off for now).
 * sent/received/not_received: sent with the phone's own mobile money menu (USSD). */
export type PayStatus = 'charging' | 'paying' | 'paid' | 'failed' | 'payout_failed' | 'sent' | 'received' | 'not_received';
export type Payment = {
  id: string;
  from: string;
  to: string;
  fromName: string;
  toName: string;
  amount: number;
  note?: string;
  fromOperator?: 'airtel' | 'tnm';
  method?: 'ussd';
  operator?: 'airtel' | 'tnm';
  toMobile?: string;
  ref?: string;
  status: PayStatus;
  createdAt: { toDate: () => Date } | null;
};
export type Payout = { mobile: string; operator: 'airtel' | 'tnm' };

export const mk = (n: number) => `MK ${Math.round(n).toLocaleString('en-US')}`;

/** Malawi numbers: 099/098/097 Airtel Money, 088/089/085 TNM Mpamba. */
export function localNumber(m: string) {
  const d = m.replace(/\D/g, '');
  return d.startsWith('265') ? `0${d.slice(3)}` : d.startsWith('0') ? d : d ? `0${d}` : '';
}
export function operatorOf(m: string): Payout['operator'] | null {
  const n = localNumber(m);
  if (/^0(99|98|97|96|95)\d{7}$/.test(n)) return 'airtel';
  if (/^0(88|89|87|86|85)\d{7}$/.test(n)) return 'tnm';
  return null;
}
export const OPERATOR_NAME = { airtel: 'Airtel Money', tnm: 'TNM Mpamba' } as const;

async function call<T>(path: string, body: object): Promise<T> {
  const user = getAuth().currentUser;
  if (!user || !BASE) throw new Error('Not available');
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!res.ok) {
    const e = new Error(json.message || (json.error === 'not_ready' ? 'Send money is being set up. Try again soon.' : 'Payment service is not available right now.'));
    (e as Error & { code?: string }).code = json.error;
    throw e;
  }
  return json;
}

export function startPayment(p: { to: string; amount: number; fromMobile: string; note?: string; chatId?: string }) {
  return call<{ id: string; status: PayStatus }>('/pay/start', p);
}
export function checkPayment(id: string) {
  return call<{ id: string; status: PayStatus }>('/pay/status', { id });
}

/** My own mobile money number for receiving money (only I can see it). */
export async function getPayout(uid: string): Promise<Payout | null> {
  const s = await getDoc(doc(db, 'payouts', uid));
  return s.exists() ? (s.data() as Payout) : null;
}
export function savePayout(uid: string, mobile: string) {
  const n = localNumber(mobile);
  const operator = operatorOf(n);
  if (!operator) throw new Error('Use an Airtel Money (099…) or TNM Mpamba (088…) number.');
  return setDoc(doc(db, 'payouts', uid), { mobile: n, operator, updatedAt: serverTimestamp() });
}

/** Money I sent and received, newest first. */
export function subscribePayments(uid: string, cb: (p: Payment[]) => void) {
  let sent: Payment[] = [];
  let got: Payment[] = [];
  const emit = () =>
    cb([...sent, ...got].sort((a, b) => (b.createdAt?.toDate().getTime() ?? 0) - (a.createdAt?.toDate().getTime() ?? 0)));
  const as = (d: { id: string; data: () => unknown }) => ({ id: d.id, ...(d.data() as object) }) as Payment;
  const a = onSnapshot(query(collection(db, 'payments'), where('from', '==', uid)), (s) => ((sent = s.docs.map(as)), emit()), () => emit());
  const b = onSnapshot(query(collection(db, 'payments'), where('to', '==', uid)), (s) => ((got = s.docs.map(as)), emit()), () => emit());
  return () => {
    a();
    b();
  };
}

/** The "You sent MK …" card in the chat, once the money is on its way. */
export async function postMoneyMessage(chat: Chat, from: string, p: { id: string; amount: number; note?: string }) {
  await postMessage(chat, from, { type: 'money', text: (p.note ?? '').slice(0, 120), money: { paymentId: p.id, amount: p.amount } }, `💸 ${mk(p.amount)}`);
}

/** Money that counts as gone out / come in (sent by USSD and not disputed, or paid automatically). */
export const counts = (p: Payment) => ['paid', 'paying', 'sent', 'received'].includes(p.status);

/* ---------- Sending with the phone's own Airtel Money / TNM Mpamba menu ---------- */

export const USSD = { airtel: '*211#', tnm: '*444#' } as const;

/** Copies the receiver's number and opens the mobile money menu in the phone app (the person dials it). */
export async function openUssd(operator: Payout['operator'], receiverNumber: string) {
  await Clipboard.setStringAsync(localNumber(receiverNumber)).catch(() => {});
  await Linking.openURL(`tel:${encodeURIComponent(USSD[operator])}`);
}

/** Records money the sender says they sent; the receiver confirms it. EfuChat never holds the money. */
export async function recordUssdPayment(p: {
  from: string; fromName: string; to: string; toName: string; amount: number; toMobile: string;
  operator: Payout['operator']; note?: string; ref?: string;
}) {
  const data: Record<string, unknown> = {
    from: p.from, to: p.to, members: [p.from, p.to], fromName: p.fromName.slice(0, 60), toName: p.toName.slice(0, 60),
    amount: Math.round(p.amount), toMobile: localNumber(p.toMobile), operator: p.operator,
    method: 'ussd', status: 'sent', createdAt: serverTimestamp(),
  };
  if (p.note?.trim()) data.note = p.note.trim().slice(0, 120);
  if (p.ref?.trim()) data.ref = p.ref.trim().slice(0, 40);
  const r = await addDoc(collection(db, 'payments'), data);
  return r.id;
}

/** The receiver says whether the money arrived. */
export function confirmPayment(id: string, received: boolean) {
  return updateDoc(doc(db, 'payments', id), { status: received ? 'received' : 'not_received', confirmedAt: serverTimestamp() });
}

export function subscribePayment(id: string, cb: (p: Payment | null) => void) {
  return onSnapshot(doc(db, 'payments', id), (s) => cb(s.exists() ? ({ id: s.id, ...s.data() } as Payment) : null), () => cb(null));
}
