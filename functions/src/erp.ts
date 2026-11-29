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
 * POST { p_since: ISO date } with header X-Erp-Key.
 * Returns people who joined or were active since then: phone, name, role, dates, Market sales and message opt-in.
 * Only a short summary: never chats, posts or money details.
 */
export const erpPeople = onRequest({ region: REGION, secrets: [ERP_KEY], timeoutSeconds: 300 }, async (req, res) => {
  if (req.method !== 'POST' || !allowed(req.get('x-erp-key') ?? '')) {
    res.status(401).send('no');
    return;
  }
  const sinceMs = Date.parse(String(req.body?.p_since ?? ''));
  const since = Timestamp.fromMillis(Number.isFinite(sinceMs) ? sinceMs : 0);
  const users = db.collection(C.users);
  const [active, joined] = await Promise.all([
    users.where('lastActiveAt', '>=', since).limit(2000).get(),
    users.where('createdAt', '>=', since).limit(2000).get(),
  ]);
  const docs = new Map([...active.docs, ...joined.docs].map((d) => [d.id, d]));
  const privateRefs = [...docs.keys()].map((uid) => db.doc(`${C.userPrivate(uid)}/account`));
  const privates = privateRefs.length ? await db.getAll(...privateRefs) : [];

  const people = privates
    .filter((p) => p.exists && typeof p.get('phone') === 'string')
    .map((p) => {
      const uid = p.ref.parent.parent!.id;
      const u = docs.get(uid)!;
      return {
        phone: p.get('phone') as string,
        name: (u.get('name') as string) ?? null,
        role: (u.get('accountType') as string) ?? 'personal',
        joined_at: (u.get('createdAt') as Timestamp | undefined)?.toDate().toISOString() ?? null,
        last_active_at: (u.get('lastActiveAt') as Timestamp | undefined)?.toDate().toISOString() ?? null,
        count: Number(u.get('counts.sales')) || 0,
        messages_consent: p.get('settings.companyMessages') === true,
      };
    });
  res.json(people);
});
