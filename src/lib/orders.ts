import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from '@react-native-firebase/firestore';
import { openDirectChat, postMessage } from './chats';
import { db } from './firebase';
import { itemsLeft, priceNow, type Listing } from './market';
import type { Chat, UserProfile } from './types';

export type OrderStatus = 'new' | 'accepted' | 'declined' | 'cancelled' | 'delivered';

export type Order = {
  id: string;
  listingId: string;
  title: string;
  cover?: string;
  /** price of one, as it was when ordered */
  priceMWK: number;
  /** how many (missing = 1) */
  qty?: number;
  sellerUid: string;
  sellerName: string;
  buyerUid: string;
  buyerName: string;
  members: string[];
  payment: 'cod' | 'mobile';
  delivery: 'pickup' | 'matola';
  note: string;
  status: OrderStatus;
  createdAt: { toDate: () => Date } | null;
  updatedAt: { toDate: () => Date } | null;
};

export type Shop = {
  name: string;
  town: string;
  about: string;
  delivery: boolean;
  /** opening hours Monday..Sunday: "08:00-17:00", or "" for closed (missing = not set) */
  hours?: string[];
  /** a daily break, e.g. "12:00-13:00", or "" */
  brk?: string;
};

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DEFAULT_HOURS = ['08:00-17:00', '08:00-17:00', '08:00-17:00', '08:00-17:00', '08:00-17:00', '09:00-14:00', ''];

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
/** Is the shop open right now (phone's time)? null when no hours are set. */
export function openNow(shop: Pick<Shop, 'hours' | 'brk'> | null, at = new Date()): boolean | null {
  if (!shop?.hours || shop.hours.length !== 7) return null;
  const today = shop.hours[(at.getDay() + 6) % 7];
  if (!today) return false;
  const now = at.getHours() * 60 + at.getMinutes();
  const [from, to] = today.split('-');
  if (now < mins(from) || now >= mins(to)) return false;
  if (shop.brk) {
    const [bf, bt] = shop.brk.split('-');
    if (now >= mins(bf) && now < mins(bt)) return false;
  }
  return true;
}

export const ORDER_STATUS: Record<OrderStatus, { label: string; bg: string; fg: string }> = {
  new: { label: 'New', bg: '#FFF4D6', fg: '#8A5A00' },
  accepted: { label: 'To deliver', bg: '#EEF7D6', fg: '#4D7300' },
  delivered: { label: 'Delivered', bg: '#E8F0FB', fg: '#2F5D8A' },
  declined: { label: 'Declined', bg: '#FDECEA', fg: '#B3261E' },
  cancelled: { label: 'Cancelled', bg: '#EEF1F6', fg: '#5B667A' },
};

const asOrder = (d: { id: string; data: () => unknown }) => ({ id: d.id, ...(d.data() as object) }) as Order;
const newest = (a: Order, b: Order) => (b.createdAt?.toDate().getTime() ?? Infinity) - (a.createdAt?.toDate().getTime() ?? Infinity);

/** Orders where I'm the seller ("received") or the buyer ("placed"), newest first. */
export function subscribeOrders(uid: string, role: 'seller' | 'buyer', cb: (orders: Order[]) => void) {
  return onSnapshot(
    query(collection(db, 'orders'), where(role === 'seller' ? 'sellerUid' : 'buyerUid', '==', uid)),
    (s) => cb(s.docs.map(asOrder).sort(newest)),
    () => cb([]),
  );
}

export function subscribeOrder(id: string, cb: (o: Order | null) => void) {
  return onSnapshot(doc(db, 'orders', id), (s) => cb(s.exists() ? asOrder(s) : null), () => cb(null));
}

/** Tells the other person in our direct chat, so they see it and get a notification. */
async function tell(me: UserProfile, otherUid: string, otherName: string, text: string) {
  try {
    const chatId = await openDirectChat(me, { uid: otherUid, name: otherName });
    const snap = await getDoc(doc(db, 'chats', chatId));
    if (snap.exists()) await postMessage({ id: snap.id, ...snap.data() } as Chat, me.uid, { type: 'text', text }, text.slice(0, 120));
  } catch {}
}

/** Buy now: creates an order for a live listing and tells the seller. */
export const orderQty = (o: Pick<Order, 'qty'>) => o.qty ?? 1;
export const orderTotal = (o: Pick<Order, 'qty' | 'priceMWK'>) => orderQty(o) * o.priceMWK;

export async function placeOrder(me: UserProfile, l: Listing, opts: { delivery: Order['delivery']; payment: Order['payment']; qty: number; note: string }) {
  const qty = Math.max(1, Math.min(itemsLeft(l), Math.round(opts.qty)));
  const ref = await addDoc(collection(db, 'orders'), {
    listingId: l.id,
    title: l.title.slice(0, 80),
    ...(l.cover ? { cover: l.cover } : {}),
    priceMWK: priceNow(l),
    qty,
    sellerUid: l.sellerUid,
    sellerName: l.seller.name.slice(0, 60),
    buyerUid: me.uid,
    buyerName: me.name.slice(0, 60),
    members: [me.uid, l.sellerUid],
    payment: opts.payment,
    delivery: opts.delivery,
    note: opts.note.trim().slice(0, 300),
    status: 'new',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await tell(me, l.sellerUid, l.seller.name, `🛍️ New order: ${qty > 1 ? `${qty} × ` : ''}${l.title}${opts.payment === 'mobile' ? ' (paying by mobile money)' : ''}${opts.note.trim() ? `\n“${opts.note.trim().slice(0, 200)}”` : ''}\nOpen Me → My shop and orders to accept it.`);
  return ref.id;
}

const MESSAGES: Partial<Record<OrderStatus, (o: Order) => string>> = {
  accepted: (o) => `✅ Order accepted: ${o.title}. ${o.delivery === 'matola' ? 'I will send it by matola.' : 'You can pick it up.'}`,
  declined: (o) => `❌ Sorry, I can't sell ${o.title} right now.`,
  delivered: (o) => `📦 ${o.title} is marked as delivered. Thank you!`,
  cancelled: (o) => `Order cancelled: ${o.title}.`,
};

/** Moves an order on, and tells the other person in chat. Delivered takes the items off the stock; none left = sold out. */
export async function setOrderStatus(me: UserProfile, o: Order, status: OrderStatus) {
  await updateDoc(doc(db, 'orders', o.id), { status, updatedAt: serverTimestamp() });
  if (status === 'delivered') {
    try {
      const s = await getDoc(doc(db, 'listings', o.listingId));
      if (s.exists()) {
        const left = Math.max(0, itemsLeft(s.data() as Listing) - orderQty(o));
        await updateDoc(doc(db, 'listings', o.listingId), left > 0 ? { quantity: left } : { quantity: 0, status: 'sold' });
      }
    } catch {}
  }
  const other = me.uid === o.sellerUid ? { uid: o.buyerUid, name: o.buyerName } : { uid: o.sellerUid, name: o.sellerName };
  const msg = MESSAGES[status]?.(o);
  if (msg) await tell(me, other.uid, other.name, msg);
}

export async function getShop(uid: string): Promise<Shop | null> {
  const s = await getDoc(doc(db, 'shops', uid));
  return s.exists() ? (s.data() as Shop) : null;
}

export function saveShop(uid: string, shop: Shop) {
  return setDoc(doc(db, 'shops', uid), {
    name: shop.name.trim().slice(0, 60),
    town: shop.town.trim().slice(0, 60),
    about: shop.about.trim().slice(0, 300),
    delivery: !!shop.delivery,
    ...(shop.hours && shop.hours.length === 7 ? { hours: shop.hours } : {}),
    ...(shop.brk !== undefined ? { brk: shop.brk } : {}),
    updatedAt: serverTimestamp(),
  });
}
