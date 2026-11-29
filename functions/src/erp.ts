/**
 * Read-only numbers for the EfuLogistix and Technologies back office (ERP).
 * Secret: firebase functions:secrets:set ERP_READ_KEY (same value as Apps__EfuChat__ErpKey in the back office settings).
 *
 * Both functions only read. They never change anything in EfuChat.
 */
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { timingSafeEqual } from 'node:crypto';
import type { Query } from 'firebase-admin/firestore';
import { db, REGION, Timestamp } from './common.js';
import { C } from './schema.js';

const ERP_KEY = defineSecret('ERP_READ_KEY');
const DAY_MS = 24 * 60 * 60 * 1000;

function allowed(got: string): boolean {
  const secret = ERP_KEY.value();
  return !!secret && got.length === secret.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret));
}

/** A Malawi calendar day (UTC+2) as a [from, to) range. */
function malawiDay(v: unknown): { from: Timestamp; to: Timestamp } {
  const day = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
  const from = new Date(`${day}T00:00:00+02:00`).getTime();
  return { from: Timestamp.fromMillis(from), to: Timestamp.fromMillis(from + DAY_MS) };
}

async function count(q: Query): Promise<number> {
  return (await q.count().get()).data().count;
}

/**
 * POST { p_day: "2026-11-29" } with header X-Erp-Key.
 * Returns { day, stats: { active_users, new_users, listings_new, reports_open, market_fees, messages_opted_in } }.
 */
export const erpSummary = onRequest({ region: REGION, secrets: [ERP_KEY] }, async (req, res) => {
  if (req.method !== 'POST' || !allowed(req.get('x-erp-key') ?? '')) {
    res.status(401).send('no');
    return;
  }
  const { from, to } = malawiDay(req.body?.p_day);
  const users = db.collection(C.users);
  const [activeUsers, newUsers, listingsNew, reportsOpen, optedIn, ledger] = await Promise.all([
    count(users.where('lastActiveAt', '>=', from).where('lastActiveAt', '<', to)),
    count(users.where('createdAt', '>=', from).where('createdAt', '<', to)),
    count(db.collection(C.listings).where('createdAt', '>=', from).where('createdAt', '<', to)),
    count(db.collection(C.reports).where('status', '==', 'open')),
    // Needs the "Messages from EfuLogistix and Technologies" switch in EfuChat settings (settings.companyMessages).
    count(db.collectionGroup('private').where('settings.companyMessages', '==', true)),
    db.collection(C.ledger).where('createdAt', '>=', from).where('createdAt', '<', to).select('feeMWK').get(),
  ]);
  const marketFees = ledger.docs.reduce((sum, d) => sum + (Number(d.get('feeMWK')) || 0), 0);

  res.json({
    day: from.toDate().toISOString().slice(0, 10),
    stats: {
      active_users: activeUsers,
      new_users: newUsers,
      listings_new: listingsNew,
      reports_open: reportsOpen,
      market_fees: marketFees,
      messages_opted_in: optedIn,
    },
  });
});

/**
 * POST { p_since: ISO date, p_after?: phone, p_limit?: 1..5000 } with header X-Erp-Key.
 * Returns people who joined, were active, or changed their message choice since then: phone, name, role,
 * dates, Market sales and message opt-in. Sorted by phone; the back office asks for the next page with
 * p_after = the last phone it got. Only a short summary: never chats, posts or money details.
 * The "Messages from EfuLogistix and Technologies" switch must also write settings.companyMessagesAt.
 */
export const erpPeople = onRequest({ region: REGION, secrets: [ERP_KEY], timeoutSeconds: 300 }, async (req, res) => {
  if (req.method !== 'POST' || !allowed(req.get('x-erp-key') ?? '')) {
    res.status(401).send('no');
    return;
  }
  const sinceMs = Date.parse(String(req.body?.p_since ?? ''));
  const since = Timestamp.fromMillis(Number.isFinite(sinceMs) ? sinceMs : 0);
  const after = typeof req.body?.p_after === 'string' ? req.body.p_after : '';
  const limit = Math.max(1, Math.min(Number(req.body?.p_limit) || 1000, 5000));

  // Every match, read in pages of 1,000 so no one is cut off.
  async function all(q: FirebaseFirestore.Query) {
    const out: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    let last: FirebaseFirestore.QueryDocumentSnapshot | undefined;
    for (;;) {
      const snap = await (last ? q.startAfter(last) : q).limit(1000).get();
      out.push(...snap.docs);
      if (snap.size < 1000) return out;
      last = snap.docs[snap.docs.length - 1];
    }
  }
  const users = db.collection(C.users);
  const [active, joined, consent] = await Promise.all([
    all(users.where('lastActiveAt', '>=', since).orderBy('lastActiveAt')),
    all(users.where('createdAt', '>=', since).orderBy('createdAt')),
    all(db.collectionGroup('private').where('settings.companyMessagesAt', '>=', since).orderBy('settings.companyMessagesAt')),
  ]);
  const uids = new Set([...active, ...joined].map((d) => d.id));
  for (const p of consent) if (p.ref.parent.parent) uids.add(p.ref.parent.parent.id);

  const ids = [...uids];
  const privates: FirebaseFirestore.DocumentSnapshot[] = [];
  const profiles = new Map<string, FirebaseFirestore.DocumentSnapshot>();
  for (let i = 0; i < ids.length; i += 300) {
    const part = ids.slice(i, i + 300);
    const [ps, us] = await Promise.all([
      db.getAll(...part.map((uid) => db.doc(`${C.userPrivate(uid)}/account`))),
      db.getAll(...part.map((uid) => users.doc(uid))),
    ]);
    privates.push(...ps);
    us.forEach((u) => profiles.set(u.id, u));
  }

  const people = privates
    .filter((p) => p.exists && typeof p.get('phone') === 'string' && profiles.get(p.ref.parent.parent!.id)?.exists)
    .map((p) => {
      const u = profiles.get(p.ref.parent.parent!.id)!;
      return {
        phone: p.get('phone') as string,
        name: (u.get('name') as string) ?? null,
        role: (u.get('accountType') as string) ?? 'personal',
        joined_at: (u.get('createdAt') as Timestamp | undefined)?.toDate().toISOString() ?? null,
        last_active_at: (u.get('lastActiveAt') as Timestamp | undefined)?.toDate().toISOString() ?? null,
        count: Number(u.get('counts.sales')) || 0,
        messages_consent: p.get('settings.companyMessages') === true,
      };
    })
    .filter((p) => p.phone > after)
    .sort((a, b) => (a.phone < b.phone ? -1 : a.phone > b.phone ? 1 : 0))
    .slice(0, limit);
  res.json(people);
});
