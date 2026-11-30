import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  getDocs,
  deleteField,
  Timestamp,
} from '@react-native-firebase/firestore';
import { db } from './firebase';
import { File, Paths } from 'expo-file-system';
import { avatarDataUri, shrinkPhoto } from './media';
import type { UserProfile } from './types';

export type Category = 'food' | 'phones' | 'clothes' | 'home' | 'bikes' | 'electronics' | 'farming' | 'services' | 'other';
export type Condition = 'new' | 'like_new' | 'used';
export type Listing = {
  id: string;
  sellerUid: string;
  seller: { name: string; verified: boolean };
  title: string;
  description: string;
  priceMWK: number;
  category: Category;
  condition: Condition;
  /** listingMedia ids */
  photos: string[];
  /** small square cover as a data URI, so the grid loads in one read */
  cover?: string;
  town: string;
  /** delivery: buyer picks up (missing = yes) / matola */
  pickup?: boolean;
  matolaDelivery: boolean;
  /** payment: cash (missing = yes) / mobile money to the seller's Wallet number */
  cashPayment?: boolean;
  walletPayment: boolean;
  /** how many are left (missing = 1) */
  quantity?: number;
  /** discount: the lower price, and when it ends (missing = no end) */
  salePriceMWK?: number;
  saleEndsAt?: { toDate: () => Date } | null;
  status: 'live' | 'sold' | 'paused' | 'removed';
  views: number;
  createdAt: { toDate: () => Date } | null;
};

export const CATEGORIES: { id: Category | 'all'; label: string; icon: 'grid' | 'fish' | 'phonedev' | 'shirt' | 'sofa' | 'bike' | 'tag' | 'tv' | 'leaf' | 'tool' }[] = [
  { id: 'all', label: 'All', icon: 'grid' },
  { id: 'food', label: 'Food', icon: 'fish' },
  { id: 'phones', label: 'Phones', icon: 'phonedev' },
  { id: 'clothes', label: 'Clothes', icon: 'shirt' },
  { id: 'home', label: 'Home', icon: 'sofa' },
  { id: 'bikes', label: 'Vehicles', icon: 'bike' },
  { id: 'electronics', label: 'Electronics', icon: 'tv' },
  { id: 'farming', label: 'Farming', icon: 'leaf' },
  { id: 'services', label: 'Services', icon: 'tool' },
  { id: 'other', label: 'Other', icon: 'tag' },
];
export const CONDITION_LABEL: Record<Condition, string> = { new: 'New', like_new: 'Like new', used: 'Used' };
export const mwk = (n: number) => `MWK ${Math.round(n).toLocaleString('en-US')}`;

/** Is the discount on right now? It switches off by itself when its end time passes. */
export function onSale(l: Pick<Listing, 'priceMWK' | 'salePriceMWK' | 'saleEndsAt'>, now = Date.now()) {
  return !!l.salePriceMWK && l.salePriceMWK < l.priceMWK && (!l.saleEndsAt || l.saleEndsAt.toDate().getTime() > now);
}
/** The price a buyer pays today. */
export const priceNow = (l: Pick<Listing, 'priceMWK' | 'salePriceMWK' | 'saleEndsAt'>) => (onSale(l) ? l.salePriceMWK! : l.priceMWK);
export const pctOff = (l: Pick<Listing, 'priceMWK' | 'salePriceMWK' | 'saleEndsAt'>) => (onSale(l) ? Math.round((1 - l.salePriceMWK! / l.priceMWK) * 100) : 0);
export const itemsLeft = (l: Pick<Listing, 'quantity'>) => (typeof l.quantity === 'number' ? l.quantity : 1);
/** "Ends in 3 days" / "Ends today" */
export function saleEndsLabel(l: Pick<Listing, 'saleEndsAt'>) {
  if (!l.saleEndsAt) return '';
  const days = Math.ceil((l.saleEndsAt.toDate().getTime() - Date.now()) / 86400000);
  return days <= 1 ? 'Ends today' : `Ends in ${days} days`;
}
export const canPickup = (l: Pick<Listing, 'pickup'>) => l.pickup !== false;
export const takesCash = (l: Pick<Listing, 'cashPayment'>) => l.cashPayment !== false;

/** Selling options chosen on the Sell screen (and changeable later by the seller). */
export type SellOptions = {
  quantity: number;
  pickup: boolean;
  matolaDelivery: boolean;
  cashPayment: boolean;
  walletPayment: boolean;
  /** 0 = no discount */
  salePriceMWK: number;
  /** null = no end */
  saleEndsAt: Date | null;
};

const asListing = (d: { id: string; data: () => unknown }) => ({ id: d.id, ...(d.data() as object) }) as Listing;

/** Live listings, newest first. Falls back to sorting on the phone while the database index is still being built. */
export function subscribeListings(category: Category | 'all', cb: (l: Listing[]) => void) {
  const base = collection(db, 'listings');
  const ordered =
    category === 'all'
      ? query(base, where('status', '==', 'live'), orderBy('createdAt', 'desc'), limit(80))
      : query(base, where('status', '==', 'live'), where('category', '==', category), orderBy('createdAt', 'desc'), limit(80));
  let fallback: (() => void) | null = null;
  const unsub = onSnapshot(
    ordered,
    (s) => cb(s.docs.map(asListing)),
    () => {
      const q = category === 'all' ? query(base, where('status', '==', 'live'), limit(150)) : query(base, where('status', '==', 'live'), where('category', '==', category), limit(150));
      fallback = onSnapshot(
        q,
        (s) => cb(s.docs.map(asListing).sort((a, b) => (b.createdAt?.toDate().getTime() ?? 0) - (a.createdAt?.toDate().getTime() ?? 0))),
        () => cb([]),
      );
    },
  );
  return () => {
    unsub();
    fallback?.();
  };
}

export function subscribeMyListings(uid: string, cb: (l: Listing[]) => void) {
  return onSnapshot(
    query(collection(db, 'listings'), where('sellerUid', '==', uid), orderBy('createdAt', 'desc'), limit(100)),
    (s) => cb(s.docs.map(asListing)),
    () => cb([]),
  );
}

export function subscribeListing(id: string, cb: (l: Listing | null) => void) {
  return onSnapshot(
    doc(db, 'listings', id),
    (s) => cb(s.exists() ? asListing(s) : null),
    () => cb(null),
  );
}

// ---------- photos (database, free plan) ----------
const photoCache = new Map<string, string>();
export async function listingPhoto(id: string) {
  const hit = photoCache.get(id);
  if (hit) return hit;
  const s = await getDoc(doc(db, 'listingMedia', id));
  const data = (s.data()?.data as string | undefined) ?? '';
  const uri = `data:image/jpeg;base64,${data}`;
  if (photoCache.size > 30) photoCache.delete(photoCache.keys().next().value as string);
  photoCache.set(id, uri);
  return uri;
}

export type NewListing = Pick<Listing, 'title' | 'description' | 'priceMWK' | 'category' | 'condition' | 'town'>;

/** Uploads the photos, then creates the listing. */
function optionFields(o: SellOptions, priceMWK: number) {
  const sale = o.salePriceMWK > 0 && o.salePriceMWK < priceMWK;
  return {
    quantity: Math.max(1, Math.min(9999, Math.round(o.quantity))),
    pickup: o.pickup,
    matolaDelivery: o.matolaDelivery,
    cashPayment: o.cashPayment,
    walletPayment: o.walletPayment,
    ...(sale ? { salePriceMWK: Math.round(o.salePriceMWK) } : {}),
    ...(sale && o.saleEndsAt ? { saleEndsAt: Timestamp.fromDate(o.saleEndsAt) } : {}),
  };
}

export async function createListing(me: UserProfile, input: NewListing, photoUris: string[], opts: SellOptions) {
  const ids: string[] = [];
  for (const uri of photoUris.slice(0, 6)) {
    const img = await shrinkPhoto(uri);
    const ref = await addDoc(collection(db, 'listingMedia'), { owner: me.uid, data: img.base64, createdAt: serverTimestamp() });
    ids.push(ref.id);
  }
  const cover = await avatarDataUri(photoUris[0]);
  const ref = await addDoc(collection(db, 'listings'), {
    sellerUid: me.uid,
    seller: { name: me.name, verified: !!me.verified },
    title: input.title.trim(),
    description: input.description.trim(),
    priceMWK: Math.round(input.priceMWK),
    category: input.category,
    condition: input.condition,
    town: input.town.trim(),
    photos: ids,
    cover,
    ...optionFields(opts, Math.round(input.priceMWK)),
    status: 'live',
    views: 0,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

/** Change stock, discount, delivery and payment on an existing listing. Back in stock puts a sold item live again. */
export function updateSellOptions(l: Listing, o: SellOptions) {
  const f = optionFields(o, l.priceMWK) as Record<string, unknown>;
  if (!('salePriceMWK' in f)) f.salePriceMWK = deleteField();
  if (!('saleEndsAt' in f)) f.saleEndsAt = deleteField();
  return updateDoc(doc(db, 'listings', l.id), f);
}

export const setListingStatus = (id: string, status: 'live' | 'paused' | 'sold') => updateDoc(doc(db, 'listings', id), { status });
/** A photo on the edit screen: one already saved (id) or a new one from the phone (uri). */
export type EditPhoto = { id?: string; uri: string };

/** Saves every change to my listing: details, photos (new ones uploaded, removed ones deleted) and selling options. */
export async function saveListingEdit(me: UserProfile, l: Listing, input: Omit<NewListing, 'category'> & { category?: Category }, photos: EditPhoto[], opts: SellOptions) {
  const ids: string[] = [];
  for (const p of photos.slice(0, 6)) {
    if (p.id) ids.push(p.id);
    else {
      const img = await shrinkPhoto(p.uri);
      const ref = await addDoc(collection(db, 'listingMedia'), { owner: me.uid, data: img.base64, createdAt: serverTimestamp() });
      ids.push(ref.id);
    }
  }
  const data: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description.trim(),
    priceMWK: Math.round(input.priceMWK),
    condition: input.condition,
    town: input.town.trim(),
    photos: ids,
  };
  if (ids[0] !== l.photos[0]) {
    // New first photo: make a new small cover from it.
    let uri = photos[0].uri;
    if (photos[0].id) {
      const f = new File(Paths.cache, `cover-${photos[0].id}.jpg`);
      f.create({ overwrite: true });
      await f.write(uri.replace(/^data:image\/\w+;base64,/, ''), { encoding: 'base64' });
      uri = f.uri;
    }
    data.cover = await avatarDataUri(uri);
  }
  const opt = optionFields(opts, Math.round(input.priceMWK)) as Record<string, unknown>;
  if (!('salePriceMWK' in opt)) opt.salePriceMWK = deleteField();
  if (!('saleEndsAt' in opt)) opt.saleEndsAt = deleteField();
  await updateDoc(doc(db, 'listings', l.id), { ...data, ...opt, ...(l.status === 'sold' ? { status: 'live' } : {}) });
  // Remove the photos that were taken out.
  await Promise.all(l.photos.filter((id) => !ids.includes(id)).map((id) => deleteDoc(doc(db, 'listingMedia', id)).catch(() => {})));
}

export const updateListing = (id: string, data: Partial<Pick<Listing, 'title' | 'description' | 'priceMWK' | 'condition' | 'town'>>) => updateDoc(doc(db, 'listings', id), data);

export async function deleteListing(l: Listing) {
  await deleteDoc(doc(db, 'listings', l.id));
  await Promise.all(l.photos.map((p) => deleteDoc(doc(db, 'listingMedia', p)).catch(() => {})));
}

/** Saved items live in users/{uid}/saved/{listingId}. */
export const saveListing = (uid: string, id: string, on: boolean) =>
  on ? setDoc(doc(db, 'users', uid, 'saved', id), { kind: 'listing', at: serverTimestamp() }) : deleteDoc(doc(db, 'users', uid, 'saved', id));
export function subscribeSaved(uid: string, id: string, cb: (on: boolean) => void) {
  return onSnapshot(doc(db, 'users', uid, 'saved', id), (s) => cb(s.exists()), () => cb(false));
}

/** My saved items (newest saved first), with the listings that still exist. */
export async function savedListings(uid: string) {
  const s = await getDocs(query(collection(db, 'users', uid, 'saved'), orderBy('at', 'desc'), limit(100)));
  const out = await Promise.all(s.docs.map((d) => getDoc(doc(db, 'listings', d.id)).then((l) => (l.exists() ? asListing(l) : null), () => null)));
  return out.filter((l): l is Listing => !!l && l.status !== 'removed');
}

/** The ids of everything I saved, live. */
export function subscribeSavedIds(uid: string, cb: (ids: Set<string>) => void) {
  return onSnapshot(collection(db, 'users', uid, 'saved'), (s) => cb(new Set(s.docs.map((d) => d.id))), () => cb(new Set()));
}

export const MALAWI_TOWNS = ['Lilongwe', 'Blantyre', 'Mzuzu', 'Zomba', 'Mangochi', 'Kasungu', 'Salima', 'Balaka', 'Liwonde', 'Karonga', 'Dedza', 'Nkhotakota', 'Mulanje', 'Thyolo', 'Monkey Bay', 'Nkhata Bay'];
