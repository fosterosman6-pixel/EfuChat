// Checks firestore.rules against the Firestore emulator.
// Run from the project folder:
//   npx firebase-tools emulators:exec --only firestore --project demo-efuchat "npm --prefix rules-test test"
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, updateDoc, addDoc, collection, serverTimestamp, Timestamp, arrayUnion, deleteDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';

let env;
const E = 'e1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
const A = 'alice', B = 'bob', EVE = 'eve';
const phone = { [A]: '+265991111111', [B]: '+265882222222', [EVE]: '+265993333333' };
const as = (uid, extra = {}) => env.authenticatedContext(uid, { phone_number: phone[uid], ...extra }).firestore();

const profile = (name) => ({
  name, about: 'Available', photoURL: null, lang: 'ny', accountType: 'personal', verified: false, plan: 'free', plus: false,
  walletLinked: false, status: 'active', counts: { posts: 0, followers: 0, following: 0, sales: 0 }, createdAt: serverTimestamp(),
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-efuchat',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, name] of [[A, 'Alice Banda'], [B, 'Bob Phiri'], [EVE, 'Eve Mwale']]) {
      await setDoc(doc(db, 'users', uid), { ...profile(name), createdAt: Timestamp.now() });
    }
    await setDoc(doc(db, 'users', EVE), { status: 'suspended' }, { merge: true });
    await setDoc(doc(db, 'chats', 'alice_bob'), { type: 'direct', members: [A, B], names: {}, unread: { [A]: 0, [B]: 0 }, updatedAt: Timestamp.now() });
    await setDoc(doc(db, 'posts', 'p1'), { uid: B, status: 'live', counts: { likes: 0 }, poll: { options: ['a', 'b'], votes: [0, 0], endsAt: Timestamp.fromMillis(Date.now() + 3600_000) } });
    await setDoc(doc(db, 'orders', 'o1'), { members: [A, B], status: 'paid' });
    await setDoc(doc(db, 'ledger', 'l1'), { members: [A], amountMWK: 100 });
  });
});

test('reels: one video, in my own reels folder only', async () => {
  const base = { kind: 'reel', text: 'hi', status: 'live', featured: false, counts: { likes: 0, comments: 0, reposts: 0, views: 0, tips: 0 } };
  const post = (uid, media) => addDoc(collection(as(uid), 'posts'), { uid, ...base, media });
  await assertSucceeds(post(A, [{ path: `reels/${A}/k1x9.mp4`, type: 'video' }]));
  await assertFails(post(A, [{ path: `reels/${B}/k1x9.mp4`, type: 'video' }]), 'someone else\'s file');
  await assertFails(post(A, [{ path: `posts/${A}/reel-1.mp4`, type: 'video' }]), 'wrong folder');
  await assertFails(post(A, [{ path: `reels/${A}/../${B}/x.mp4`, type: 'video' }]), 'path tricks');
  await assertFails(post(A, [{ path: `reels/${A}/x.html`, type: 'video' }]), 'not a video file');
  await assertFails(post(A, []), 'no video');
  await assertFails(post(A, [{ path: `reels/${A}/a.mp4`, type: 'video' }, { path: `reels/${A}/b.mp4`, type: 'video' }]), 'two videos');
  await assertFails(post(EVE, [{ path: `reels/${EVE}/a.mp4`, type: 'video' }]), 'suspended account');
});

test('sign-up: own profile with default server fields only', async () => {
  const db = as('newbie', { phone_number: '+265994444444' });
  await assertSucceeds(setDoc(doc(db, 'users', 'newbie'), profile('New Person')));
  await assertFails(setDoc(doc(db, 'users', 'newbie2'), profile('Not Me')));
});

test('sign-up: cannot make yourself verified or a paid plan', async () => {
  const db = as('newbie', { phone_number: '+265994444444' });
  await assertFails(setDoc(doc(db, 'users', 'newbie'), { ...profile('Faker'), verified: true }));
  await assertFails(setDoc(doc(db, 'users', 'newbie'), { ...profile('Faker'), plan: 'pro' }));
});

test('profile edits cannot touch status or counts', async () => {
  await assertSucceeds(updateDoc(doc(as(A), 'users', A), { about: 'At work' }));
  await assertFails(updateDoc(doc(as(A), 'users', A), { status: 'active', 'counts.followers': 9999 }));
  await assertFails(updateDoc(doc(as(A), 'users', B), { about: 'hacked' }));
});

test('private account details: owner yes, others no, wallet is server only', async () => {
  await assertSucceeds(setDoc(doc(as(A), 'users', A, 'private', 'account'), { phone: phone[A], pushTokens: [], settings: {} }));
  await assertFails(getDoc(doc(as(B), 'users', A, 'private', 'account')));
  await assertFails(setDoc(doc(as(A), 'users', A, 'private', 'account'), { phone: phone[A], wallet: { network: 'airtel', msisdn: 'x' } }));
});

test('phone index: own number only, no listing', async () => {
  await assertSucceeds(setDoc(doc(as(A), 'phoneIndex', phone[A]), { uid: A }));
  await assertFails(setDoc(doc(as(A), 'phoneIndex', phone[B]), { uid: A }));
});

test('chats: members read and send, others cannot', async () => {
  await assertSucceeds(getDoc(doc(as(A), 'chats', 'alice_bob')));
  await assertFails(getDoc(doc(as(EVE), 'chats', 'alice_bob')));
  await assertSucceeds(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), { from: A, type: 'text', text: '', enc: E, createdAt: serverTimestamp() }));
  await assertFails(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), { from: B, type: 'text', text: '', enc: E, createdAt: serverTimestamp() }));
  await assertFails(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), { from: A, type: 'payment', text: 'fake money', createdAt: serverTimestamp() }));
});

test('chats: members cannot add strangers to a direct chat', async () => {
  await assertFails(updateDoc(doc(as(A), 'chats', 'alice_bob'), { members: [A, B, EVE] }));
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'alice_bob'), { [`unread.${A}`]: 0 }));
});

test('suspended people cannot start chats or post', async () => {
  await assertFails(setDoc(doc(as(EVE), 'chats', 'eve_alice'), { type: 'direct', members: [EVE, A], names: {}, unread: {}, updatedAt: serverTimestamp() }));
  await assertFails(addDoc(collection(as(EVE), 'posts'), { uid: EVE, kind: 'post', text: 'hi', media: [], status: 'live', featured: false, counts: { likes: 0, comments: 0, reposts: 0, views: 0, tips: 0 } }));
});

test('stories: viewers can only add themselves', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'stories', 's1'), { uid: B, viewers: [], expiresAt: Timestamp.fromMillis(Date.now() + 3600_000) }));
  await assertSucceeds(updateDoc(doc(as(A), 'stories', 's1'), { viewers: arrayUnion(A) }));
  await assertFails(updateDoc(doc(as(A), 'stories', 's1'), { viewers: arrayUnion(EVE) }));
  await assertSucceeds(updateDoc(doc(as(A), 'stories', 's1'), { [`reactions.${A}`]: '🔥' }));
  await assertFails(updateDoc(doc(as(A), 'stories', 's1'), { [`reactions.${EVE}`]: '🔥' }));
  await assertFails(updateDoc(doc(as(A), 'stories', 's1'), { text: 'changed' }));
});

test('post views: I record only myself, once; only the author lists them', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'posts', 'pv1'), { uid: B, status: 'live', text: 'hi' }));
  await assertSucceeds(setDoc(doc(as(A), 'posts', 'pv1', 'views', A), { name: 'Alice', at: serverTimestamp() }));
  await assertFails(setDoc(doc(as(A), 'posts', 'pv1', 'views', A), { name: 'Alice again', at: serverTimestamp() }));
  await assertFails(setDoc(doc(as(A), 'posts', 'pv1', 'views', EVE), { name: 'Eve', at: serverTimestamp() }));
  await assertSucceeds(getDocs(collection(as(B), 'posts', 'pv1', 'views')));
  await assertFails(getDocs(collection(as(EVE), 'posts', 'pv1', 'views')));
});

test('posts: counts start at zero and cannot be faked', async () => {
  const good = { uid: A, kind: 'post', text: 'Moni Mangochi', media: [], hashtags: [], visibility: 'everyone', status: 'live', featured: false, counts: { likes: 0, comments: 0, reposts: 0, views: 0, tips: 0 } };
  await assertSucceeds(addDoc(collection(as(A), 'posts'), good));
  await assertFails(addDoc(collection(as(A), 'posts'), { ...good, counts: { ...good.counts, likes: 5000 } }));
  await assertFails(addDoc(collection(as(A), 'posts'), { ...good, featured: true }));
  await assertFails(updateDoc(doc(as(A), 'posts', 'p1'), { 'counts.likes': 1 }));
});

test('likes and votes: one per person, only as yourself', async () => {
  await assertSucceeds(setDoc(doc(as(A), 'posts', 'p1', 'likes', A), { createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as(A), 'posts', 'p1', 'likes', B), { createdAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(as(A), 'posts', 'p1', 'votes', A), { option: 1, createdAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(A), 'posts', 'p1', 'votes', A), { option: 0 }));
});

test('money and orders are server only', async () => {
  await assertSucceeds(getDoc(doc(as(A), 'orders', 'o1')));
  await assertFails(getDoc(doc(as(EVE), 'orders', 'o1')));
  await assertFails(updateDoc(doc(as(A), 'orders', 'o1'), { status: 'completed' }));
  await assertFails(setDoc(doc(as(A), 'wallets', A), { earnedMWK: 1000000 }));
  await assertSucceeds(getDoc(doc(as(A), 'ledger', 'l1')));
  await assertFails(getDoc(doc(as(B), 'ledger', 'l1')));
  await assertFails(addDoc(collection(as(A), 'ledger'), { members: [A], amountMWK: 5 }));
});

test('staff roles: moderators hide posts, finance reads money, nobody else does', async () => {
  const mod = as('mod1', { role: 'moderator' });
  const fin = as('fin1', { role: 'finance' });
  await assertSucceeds(updateDoc(doc(mod, 'posts', 'p1'), { status: 'hidden' }));
  await assertSucceeds(getDoc(doc(fin, 'ledger', 'l1')));
  await assertFails(getDoc(doc(mod, 'ledger', 'l1')));
  await assertFails(setDoc(doc(mod, 'config', 'fees'), { marketPercent: 99 }));
  await assertSucceeds(setDoc(doc(fin, 'config', 'fees'), { marketPercent: 3 }));
  await assertFails(setDoc(doc(as(A, { role: 'owner-wannabe' }), 'config', 'pricing'), {}));
});

test('money: payments are server-only, payout number private, money cards only for my paid payment', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'payments', 'pay1'), { from: A, to: B, members: [A, B], amount: 5000, status: 'paid' });
    await setDoc(doc(ctx.firestore(), 'payments', 'pay2'), { from: A, to: B, members: [A, B], amount: 5000, status: 'failed' });
  });
  await assertSucceeds(getDoc(doc(as(B), 'payments', 'pay1')));
  await assertFails(getDoc(doc(as(EVE), 'payments', 'pay1')));
  await assertFails(setDoc(doc(as(A), 'payments', 'pay3'), { from: A, to: B, members: [A, B], amount: 1, status: 'paid' }));
  await assertSucceeds(setDoc(doc(as(A), 'payouts', A), { mobile: '0991234567', operator: 'airtel', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as(A), 'payouts', A), { mobile: '12345', operator: 'airtel' }));
  await assertSucceeds(getDoc(doc(as(B), 'payouts', A))); // a sender can see where to send
  await assertFails(setDoc(doc(as(B), 'payouts', A), { mobile: '0991234567', operator: 'airtel' }));
  const m = (paymentId) => ({ from: A, type: 'money', text: 'Transport', money: { paymentId, amount: 5000 }, createdAt: serverTimestamp() });
  await assertSucceeds(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), m('pay1')));
  await assertFails(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), m('pay2')));
  await assertFails(addDoc(collection(as(B), 'chats', 'alice_bob', 'messages'), { ...m('pay1'), from: B }));
});

test('money by USSD: sender records it, only the receiver confirms, card only for my own record', async () => {
  const rec = (extra = {}) => ({ from: A, to: B, members: [A, B], fromName: 'Alice Banda', toName: 'Bob Phiri', amount: 5000,
    toMobile: '0882222222', operator: 'tnm', method: 'ussd', status: 'sent', createdAt: serverTimestamp(), ...extra });
  await assertSucceeds(setDoc(doc(as(A), 'payments', 'u1'), rec({ note: 'Transport', ref: 'CI251130.1042' })));
  await assertFails(setDoc(doc(as(A), 'payments', 'u2'), rec({ status: 'received' })));
  await assertFails(setDoc(doc(as(A), 'payments', 'u3'), rec({ from: B, members: [B, A] })));
  await assertFails(setDoc(doc(as(A), 'payments', 'u4'), rec({ method: 'paychangu' })));
  await assertFails(setDoc(doc(as(A), 'payments', 'u5'), rec({ amount: 10 })));
  await assertFails(setDoc(doc(as(EVE), 'payments', 'u6'), rec({ from: EVE, members: [EVE, B] })));
  await assertSucceeds(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), { from: A, type: 'money', text: '', money: { paymentId: 'u1', amount: 5000 }, createdAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(A), 'payments', 'u1'), { status: 'received', confirmedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(B), 'payments', 'u1'), { status: 'received', confirmedAt: serverTimestamp(), amount: 1 }));
  await assertSucceeds(updateDoc(doc(as(B), 'payments', 'u1'), { status: 'received', confirmedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(B), 'payments', 'u1'), { status: 'not_received', confirmedAt: serverTimestamp() }));
});

test('orders: buyer places, seller accepts and delivers, strangers cannot', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'listings', 'lo'), { sellerUid: B, status: 'live', priceMWK: 5000, title: 'Phone' });
    for (const u of [A, B]) await setDoc(doc(ctx.firestore(), 'users', u), { name: u, status: 'active' });
  });
  const o = { listingId: 'lo', title: 'Phone', priceMWK: 5000, sellerUid: B, sellerName: 'Bob', buyerUid: A, buyerName: 'Alice', members: [A, B], payment: 'cod', delivery: 'pickup', note: 'At 4pm?', status: 'new', createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(as(A), 'orders', 'ord1'), o));
  await assertFails(setDoc(doc(as(A), 'orders', 'o2'), { ...o, priceMWK: 1 }));
  await assertFails(setDoc(doc(as(A), 'orders', 'o3'), { ...o, status: 'delivered' }));
  await assertFails(setDoc(doc(as(B), 'orders', 'o4'), { ...o, buyerUid: B, members: [B, B] }));
  await assertFails(getDoc(doc(as(EVE), 'orders', 'ord1')));
  await assertFails(updateDoc(doc(as(A), 'orders', 'ord1'), { status: 'accepted', updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as(B), 'orders', 'ord1'), { status: 'accepted', updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as(B), 'orders', 'ord1'), { status: 'delivered', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(A), 'orders', 'ord1'), { status: 'cancelled', updatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(as(B), 'shops', B), { name: 'Bob Phones', town: 'Mangochi', about: '', delivery: true, updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as(A), 'shops', B), { name: 'x', town: '', about: '', delivery: true }));
  const hours = ['08:00-17:00', '08:00-17:00', '08:00-17:00', '08:00-17:00', '08:00-17:00', '09:00-14:00', ''];
  await assertSucceeds(setDoc(doc(as(B), 'shops', B), { name: 'Bob Phones', town: 'Mangochi', about: '', delivery: true, hours, brk: '12:00-13:00', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as(B), 'shops', B), { name: 'Bob Phones', town: 'Mangochi', about: '', delivery: true, hours: hours.slice(0, 6) }));
  await assertFails(setDoc(doc(as(B), 'shops', B), { name: 'Bob Phones', town: 'Mangochi', about: '', delivery: true, hours: [...hours.slice(0, 6), '<script>'] }));
});

test('listings: sellers can mark sold but cannot boost themselves', async () => {
  const listing = { sellerUid: A, title: 'Sofa', description: 'Good', priceMWK: 1000, photos: ['x'], status: 'live', views: 0, category: 'home', condition: 'used', town: 'Mangochi', matolaDelivery: true, walletPayment: true };
  await assertSucceeds(setDoc(doc(as(A), 'listings', 'l1'), listing));
  await assertFails(setDoc(doc(as(A), 'listings', 'l2'), { ...listing, boostedUntil: Timestamp.now() }));
  await assertFails(updateDoc(doc(as(B), 'listings', 'l1'), { status: 'sold' }));
  await assertFails(deleteDoc(doc(as(B), 'listings', 'l1')));
});

test('market: stock, discount, payment and delivery options', async () => {
  const later = Timestamp.fromMillis(Date.now() + 86400_000);
  const past = Timestamp.fromMillis(Date.now() - 86400_000);
  const listing = { sellerUid: B, title: 'Fish', description: 'Chambo', priceMWK: 5000, photos: ['x'], status: 'live', views: 0, category: 'food', condition: 'new', town: 'Mangochi',
    matolaDelivery: false, walletPayment: true, pickup: true, cashPayment: false, quantity: 3, salePriceMWK: 4500, saleEndsAt: later };
  await assertSucceeds(setDoc(doc(as(B), 'listings', 'f1'), listing));
  await assertFails(setDoc(doc(as(B), 'listings', 'f2'), { ...listing, salePriceMWK: 6000 }));
  await assertFails(setDoc(doc(as(B), 'listings', 'f3'), { ...listing, quantity: 0 }));
  const o = { listingId: 'f1', title: 'Fish', priceMWK: 4500, qty: 2, sellerUid: B, sellerName: 'Bob', buyerUid: A, buyerName: 'Alice', members: [A, B],
    payment: 'mobile', delivery: 'pickup', note: '', status: 'new', createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(as(A), 'orders', 'fo1'), o));
  await assertFails(setDoc(doc(as(A), 'orders', 'fo2'), { ...o, priceMWK: 5000 }));     // discount is on: must pay the discount price
  await assertFails(setDoc(doc(as(A), 'orders', 'fo3'), { ...o, qty: 4 }));             // only 3 left
  await assertFails(setDoc(doc(as(A), 'orders', 'fo4'), { ...o, payment: 'cod' }));     // seller takes no cash
  await assertFails(setDoc(doc(as(A), 'orders', 'fo5'), { ...o, delivery: 'matola' })); // no matola offered
  // the seller counts stock down, sells out, then restocks
  await assertSucceeds(updateDoc(doc(as(B), 'listings', 'f1'), { quantity: 1 }));
  await assertSucceeds(updateDoc(doc(as(B), 'listings', 'f1'), { quantity: 0, status: 'sold' }));
  await assertFails(updateDoc(doc(as(B), 'listings', 'f1'), { status: 'live' }));          // live with 0 left
  await assertSucceeds(updateDoc(doc(as(B), 'listings', 'f1'), { quantity: 5, status: 'live' }));
  await assertFails(updateDoc(doc(as(A), 'listings', 'f1'), { quantity: 99 }));
  // the seller edits the details; strangers cannot, and the photos must stay 1 to 6
  await assertSucceeds(updateDoc(doc(as(B), 'listings', 'f1'), { title: 'Fresh chambo', priceMWK: 6000, description: 'Caught today', cover: 'data:image/jpeg;base64,AAAA', photos: ['x', 'y'] }));
  await assertFails(updateDoc(doc(as(B), 'listings', 'f1'), { photos: [] }));
  await assertFails(updateDoc(doc(as(B), 'listings', 'f1'), { title: '' }));
  await assertFails(updateDoc(doc(as(B), 'listings', 'f1'), { sellerUid: A }));
  // an ended discount: the normal price applies again
  await assertSucceeds(updateDoc(doc(as(B), 'listings', 'f1'), { saleEndsAt: past }));
  await assertFails(setDoc(doc(as(A), 'orders', 'fo6'), { ...o, qty: 1 }));
  await assertSucceeds(setDoc(doc(as(A), 'orders', 'fo7'), { ...o, title: 'Fresh chambo', qty: 1, priceMWK: 6000 }));
});

test('app flows: text story and new direct chat as the phase 1 app writes them', async () => {
  await assertSucceeds(addDoc(collection(as(A), 'stories'), {
    uid: A, name: 'Alice Banda', kind: 'text', text: 'Moni!', bg: '#1E3A78', visibleTo: 'everyone', viewers: [],
    createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 24 * 3600_000),
  }));
  await assertFails(addDoc(collection(as(A), 'stories'), {
    uid: A, name: 'Alice Banda', kind: 'text', text: 'Forever', bg: '#1E3A78', visibleTo: 'everyone', viewers: [],
    createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 30 * 24 * 3600_000),
  }));
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'alice_eve'), {
    type: 'direct', members: [A, EVE], names: { [A]: 'Alice', [EVE]: 'Eve' }, unread: { [A]: 0, [EVE]: 0 }, updatedAt: serverTimestamp(),
  }));
});

test('lists: the home feed, a profile and the story ring can be loaded', async () => {
  const { query, where, orderBy, limit, getDocs } = await import('firebase/firestore');
  const db = as(A);
  await assertSucceeds(getDocs(query(collection(db, 'posts'), where('status', '==', 'live'), orderBy('createdAt', 'desc'), limit(20))));
  await assertSucceeds(getDocs(query(collection(db, 'posts'), where('uid', '==', B), where('status', '==', 'live'))));
  await assertSucceeds(getDocs(query(collection(db, 'stories'), where('expiresAt', '>', Timestamp.now()))));
  // Hidden posts stay out of everyone else's lists.
  await assertFails(getDocs(query(collection(db, 'posts'), where('status', '==', 'hidden'))));
});

test('blocked people cannot open your post or story directly', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', B, 'blocks', A), { at: Timestamp.now() });
    await setDoc(doc(ctx.firestore(), 'stories', 's2'), { uid: B, viewers: [], expiresAt: Timestamp.fromMillis(Date.now() + 3600_000) });
  });
  await assertFails(getDoc(doc(as(A), 'posts', 'p1')));
  await assertFails(getDoc(doc(as(A), 'stories', 's2')));
});

test('phase 2 app writes: post, poll, comment, follow both sides, block', async () => {
  const { writeBatch, getCountFromServer } = await import('firebase/firestore');
  const db = as(A);
  const base = { uid: A, author: { name: 'Alice Banda', verified: false }, media: [], hashtags: ['mangochi'], visibility: 'everyone',
    counts: { likes: 0, comments: 0, reposts: 0, views: 0, tips: 0 }, status: 'live', featured: false, createdAt: serverTimestamp() };
  await assertSucceeds(addDoc(collection(db, 'posts'), { ...base, kind: 'post', text: 'Moni #Mangochi' }));
  await assertSucceeds(addDoc(collection(db, 'posts'), { ...base, kind: 'poll', text: 'Which day?', poll: { options: ['Sat', 'Sun'], votes: [0, 0], endsAt: Timestamp.fromMillis(Date.now() + 86400_000) } }));
  await assertSucceeds(addDoc(collection(db, 'posts', 'p1', 'comments'), { uid: A, name: 'Alice', text: 'Nice', likes: 0, status: 'live', createdAt: serverTimestamp() }));
  await assertSucceeds(getCountFromServer(collection(db, 'posts', 'p1', 'likes')));
  const b = writeBatch(db);
  b.set(doc(db, 'users', B, 'followers', A), { createdAt: serverTimestamp() });
  b.set(doc(db, 'users', A, 'following', B), { createdAt: serverTimestamp() });
  await assertSucceeds(b.commit());
  await assertSucceeds(setDoc(doc(db, 'users', A, 'blocks', EVE), { createdAt: serverTimestamp() }));
  // Nobody can make someone else follow them.
  await assertFails(setDoc(doc(db, 'users', A, 'followers', B), { createdAt: serverTimestamp() }));
});

test('chats: either person can look up a direct chat that does not exist yet', async () => {
  await assertSucceeds(getDoc(doc(as(A), 'chats', [A, EVE].sort().join('_'))));
  await assertFails(getDoc(doc(as(B), 'chats', [A, EVE].sort().join('_'))));
});

test('presence: only my own lastActiveAt, only server time', async () => {
  await assertSucceeds(updateDoc(doc(as(A), 'users', A), { lastActiveAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(A), 'users', A), { lastActiveAt: Timestamp.fromMillis(0) }));
  await assertFails(updateDoc(doc(as(A), 'users', B), { lastActiveAt: serverTimestamp() }));
});

test('chats: typing, pin and reactions', async () => {
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'alice_bob'), { [`typing.${A}`]: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'alice_bob'), { pinned: { id: 'm1', text: '', enc: E, from: A } }));
  const m = await addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), { from: A, type: 'text', text: '', enc: E, createdAt: serverTimestamp() });
  await assertSucceeds(updateDoc(doc(as(B), 'chats', 'alice_bob', 'messages', m.id), { [`reactions.${B}`]: '👍' }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'alice_bob', 'messages', m.id), { [`reactions.${A}`]: '😂' }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'alice_bob', 'messages', m.id), { [`reactions.${B}`]: '❤️', text: 'edited' }));
  await assertFails(updateDoc(doc(as(EVE), 'chats', 'alice_bob', 'messages', m.id), { [`reactions.${EVE}`]: '👍' }));
  await assertSucceeds(addDoc(collection(as(B), 'chats', 'alice_bob', 'messages'), { from: B, type: 'text', text: '', enc: E, createdAt: serverTimestamp() }));
});

test('groups: photo, description, edit permission and mute', async () => {
  const base = { type: 'group', members: [A, B], names: {}, unread: {}, groupName: 'Crew', admins: [A], gv: 1, gkeys: { 1: { by: A, keys: {} } }, updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'g9'), base));
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'g9'), { description: 'Weekend plans', photoURL: 'data:image/jpeg;base64,AAAA' }));
  await assertFails(updateDoc(doc(as(A), 'chats', 'g9'), { description: 'x'.repeat(301) }));
  await assertFails(updateDoc(doc(as(A), 'chats', 'g9'), { photoURL: 'x'.repeat(100001) }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'g9'), { description: 'mine' }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'g9'), { adminsEdit: false }));
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'g9'), { adminsEdit: false }));
  await assertSucceeds(updateDoc(doc(as(B), 'chats', 'g9'), { description: 'ours', photoURL: null }));
  await assertSucceeds(updateDoc(doc(as(B), 'chats', 'g9'), { [`muted.${B}`]: true }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'g9'), { [`muted.${A}`]: true }));
  await assertSucceeds(updateDoc(doc(as(B), 'chats', 'g9'), { [`readAt.${B}`]: serverTimestamp(), [`unread.${B}`]: 0 }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'g9'), { [`readAt.${A}`]: serverTimestamp() }));
});

test('groups: creator is the only admin; admins manage, members cannot', async () => {
  const base = { type: 'group', members: [A, B, EVE], names: {}, unread: {}, groupName: 'Trip', gv: 1, gkeys: { 1: { by: A, keys: {} } }, updatedAt: serverTimestamp() };
  await assertFails(setDoc(doc(as(A), 'chats', 'g0'), { ...base, admins: [A, B] }));
  await assertFails(setDoc(doc(as(A), 'chats', 'g0'), { ...base, admins: [B] }));
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'g1'), { ...base, admins: [A], adminsOnly: false }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'g1'), { groupName: 'Mine now' }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'g1'), { admins: [A, B] }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'g1'), { members: [A, B] }));
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'g1'), { groupName: 'Friday trip', adminsOnly: true }));
  await assertSucceeds(addDoc(collection(as(A), 'chats', 'g1', 'messages'), { from: A, type: 'text', text: '', enc: E, createdAt: serverTimestamp() }));
  await assertFails(addDoc(collection(as(B), 'chats', 'g1', 'messages'), { from: B, type: 'text', text: '', enc: E, createdAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as(EVE), 'chats', 'g1'), { members: [A, B] }));
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'g1'), { members: [A], admins: [A] }));
});

test('calls: ring, answer, hang up; strangers and fakes refused', async () => {
  const call = { from: A, to: B, fromName: 'Alice', toName: 'Bob', kind: 'voice', status: 'ringing', createdAt: serverTimestamp() };
  await assertFails(setDoc(doc(as(A), 'calls', 'c0'), { ...call, from: B }));
  await assertFails(setDoc(doc(as(A), 'calls', 'c0'), { ...call, status: 'accepted' }));
  await assertFails(setDoc(doc(as(A), 'calls', 'c0'), { ...call, to: EVE }));
  await assertSucceeds(setDoc(doc(as(A), 'calls', 'c1'), call));
  await assertFails(getDoc(doc(as(EVE), 'calls', 'c1')));
  await assertFails(updateDoc(doc(as(A), 'calls', 'c1'), { status: 'accepted' }));
  await assertSucceeds(updateDoc(doc(as(B), 'calls', 'c1'), { status: 'accepted', answeredAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(B), 'calls', 'c1'), { status: 'missed' }));
  await assertSucceeds(updateDoc(doc(as(A), 'calls', 'c1'), { status: 'ended', endedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(as(A), 'calls', 'c2'), call));
  await assertSucceeds(updateDoc(doc(as(A), 'calls', 'c2'), { status: 'missed', endedAt: serverTimestamp() }));
  // the caller leaves a line in the chat; the callee cannot fake one for that call
  const line = (from, callId) => ({ from, type: 'call', text: '', call: { callId, kind: 'voice', outcome: 'missed' }, createdAt: serverTimestamp() });
  await assertSucceeds(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), line(A, 'c2')));
  await assertFails(addDoc(collection(as(B), 'chats', 'alice_bob', 'messages'), line(B, 'c2')));
  await assertFails(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), line(A, 'nope')));
});

test('privacy: own settings only; calls respect "nobody" and "people I chat with"', async () => {
  await assertSucceeds(updateDoc(doc(as(B), 'users', B), { privacy: { lastSeen: 'nobody', readTicks: false, calls: 'nobody' } }));
  await assertFails(updateDoc(doc(as(B), 'users', B), { privacy: { calls: 'all-my-fans' } }));
  await assertFails(updateDoc(doc(as(A), 'users', B), { privacy: { calls: 'everyone' } }));
  const call = { from: A, to: B, fromName: 'Alice', toName: 'Bob', kind: 'voice', status: 'ringing', createdAt: serverTimestamp() };
  await assertFails(setDoc(doc(as(A), 'calls', 'p1'), call));
  await assertSucceeds(updateDoc(doc(as(B), 'users', B), { privacy: { calls: 'chats' } }));
  await assertSucceeds(setDoc(doc(as(A), 'calls', 'p2'), call)); // alice_bob chat exists
  await assertSucceeds(setDoc(doc(as(B), 'handles', 'bob.banda'), { uid: B }));
  await assertFails(setDoc(doc(as(A), 'handles', 'bob.banda'), { uid: A }));
});

test('push tokens: owner writes, nobody reads', async () => {
  await assertSucceeds(setDoc(doc(as(A), 'pushTokens', A), { tokens: ['t1'], platform: 'android' }));
  await assertFails(getDoc(doc(as(A), 'pushTokens', A)));
  await assertFails(setDoc(doc(as(B), 'pushTokens', A), { tokens: ['evil'] }));
  await assertFails(setDoc(doc(as(A), 'pushTokens', A), { tokens: ['t1'], admin: true }));
});

test('photos and voice notes: members only, size-limited; profile photo size-limited', async () => {
  const m = { from: A, kind: 'image', mime: 'image/jpeg', data: 'x'.repeat(1000), enc: true, createdAt: serverTimestamp() };
  const ref = await addDoc(collection(as(A), 'chats', 'alice_bob', 'media'), m);
  await assertSucceeds(getDoc(doc(as(B), 'chats', 'alice_bob', 'media', ref.id)));
  await assertFails(getDoc(doc(as(EVE), 'chats', 'alice_bob', 'media', ref.id)));
  await assertFails(addDoc(collection(as(A), 'chats', 'alice_bob', 'media'), { ...m, data: 'x'.repeat(700001) }));
  await assertFails(addDoc(collection(as(A), 'chats', 'alice_bob', 'media'), { ...m, from: B }));
  // long voice notes in pieces
  const v = { from: A, kind: 'voice', mime: 'audio/mp4', data: 'x'.repeat(1000), enc: true, createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'alice_bob', 'media', 'long-p1'), { ...v, part: 1 }));
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'alice_bob', 'media', 'long'), { ...v, parts: 2 }));
  await assertFails(setDoc(doc(as(A), 'chats', 'alice_bob', 'media', 'img'), { ...m, parts: 2 }));
  await assertFails(setDoc(doc(as(A), 'chats', 'alice_bob', 'media', 'big'), { ...v, parts: 41 }));
  // documents, videos and audio
  const f = { from: A, kind: 'file', mime: 'application/pdf', data: 'x'.repeat(1000), enc: true, createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'alice_bob', 'media', 'doc1'), { ...f, parts: 3 }));
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'alice_bob', 'media', 'vid1'), { ...f, kind: 'video', mime: 'video/mp4' }));
  await assertFails(setDoc(doc(as(A), 'chats', 'alice_bob', 'media', 'bad1'), { ...f, kind: 'virus' }));
  await assertFails(setDoc(doc(as(A), 'chats', 'alice_bob', 'media', 'bad2'), { ...f, kind: 'image', mime: 'application/pdf' }));
  await assertSucceeds(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), { from: A, type: 'document', text: '', enc: E, media: { id: 'doc1', kind: 'file' }, createdAt: serverTimestamp() }));
  await assertSucceeds(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), { from: A, type: 'location', text: '', enc: E, createdAt: serverTimestamp() }));
  await assertFails(addDoc(collection(as(EVE), 'chats', 'alice_bob', 'media'), { ...m, from: EVE }));
  await assertSucceeds(addDoc(collection(as(A), 'chats', 'alice_bob', 'messages'), { from: A, type: 'image', text: '', enc: E, media: { id: ref.id, kind: 'image' }, createdAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as(A), 'users', A), { photoURL: 'data:image/jpeg;base64,' + 'x'.repeat(30000) }));
  await assertFails(updateDoc(doc(as(A), 'users', A), { photoURL: 'x'.repeat(150000) }));
});

test('market: listing photos owner-only, listings created live by the seller', async () => {
  const ph = await addDoc(collection(as(A), 'listingMedia'), { owner: A, data: 'x'.repeat(500), createdAt: serverTimestamp() });
  await assertSucceeds(getDoc(doc(as(B), 'listingMedia', ph.id)));
  await assertFails(addDoc(collection(as(A), 'listingMedia'), { owner: B, data: 'x', createdAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(as(B), 'listingMedia', ph.id)));
  const l = { sellerUid: A, seller: { name: 'Alice', verified: false }, title: 'Sofa', description: '', priceMWK: 220000, category: 'home', condition: 'used', town: 'Mangochi', photos: [ph.id], cover: 'data:image/jpeg;base64,x', matolaDelivery: false, walletPayment: false, status: 'live', views: 0, createdAt: serverTimestamp() };
  const ref = await addDoc(collection(as(A), 'listings'), l);
  await assertSucceeds(getDoc(doc(as(B), 'listings', ref.id)));
  await assertFails(updateDoc(doc(as(B), 'listings', ref.id), { status: 'sold' }));
  await assertSucceeds(updateDoc(doc(as(A), 'listings', ref.id), { status: 'paused' }));
  await assertFails(updateDoc(doc(as(B), 'listings', ref.id), { priceMWK: 1 }));
  await assertSucceeds(deleteDoc(doc(as(A), 'listingMedia', ph.id)));
});

test('end-to-end encryption: plain text refused everywhere, keys and backup are private', async () => {
  const msgs = collection(as(A), 'chats', 'alice_bob', 'messages');
  // plain messages and plain extras are refused; sealed ones pass
  await assertFails(addDoc(msgs, { from: A, type: 'text', text: 'Moni', createdAt: serverTimestamp() }));
  await assertFails(addDoc(msgs, { from: A, type: 'text', text: 'Moni', enc: E, createdAt: serverTimestamp() }));
  await assertFails(addDoc(msgs, { from: A, type: 'text', text: '', enc: 'plain words', createdAt: serverTimestamp() }));
  await assertFails(addDoc(msgs, { from: A, type: 'text', text: '', enc: E, replyTo: { id: 'x', from: B, name: 'Bob', text: 'secret' }, createdAt: serverTimestamp() }));
  await assertFails(addDoc(msgs, { from: A, type: 'location', text: '', enc: E, location: { lat: -14.4, lng: 35.2 }, createdAt: serverTimestamp() }));
  await assertFails(addDoc(msgs, { from: A, type: 'image', text: '', enc: E, media: { id: 'x', kind: 'image', thumb: 'data:image/jpeg;base64,AAAA' }, createdAt: serverTimestamp() }));
  await assertSucceeds(addDoc(msgs, { from: A, type: 'text', text: '', enc: E, createdAt: serverTimestamp() }));
  // unencrypted files are refused
  await assertFails(addDoc(collection(as(A), 'chats', 'alice_bob', 'media'), { from: A, kind: 'image', mime: 'image/jpeg', data: 'x', createdAt: serverTimestamp() }));
  // the chat-list preview and the pinned message cannot hold plain text
  await assertFails(updateDoc(doc(as(A), 'chats', 'alice_bob'), { lastMessage: { text: 'Moni', from: A, at: serverTimestamp() } }));
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'alice_bob'), { lastMessage: { text: '', enc: E, from: A, at: serverTimestamp() } }));
  await assertFails(updateDoc(doc(as(A), 'chats', 'alice_bob'), { pinned: { id: 'm1', text: 'secret', from: A } }));
  // delete for everyone clears the sealed text
  const m = await addDoc(msgs, { from: A, type: 'text', text: '', enc: E, createdAt: serverTimestamp() });
  const { deleteField } = await import('firebase/firestore');
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'alice_bob', 'messages', m.id), { deleted: true, text: '', enc: deleteField() }));
  // groups must start with keys; only admins change them
  await assertFails(setDoc(doc(as(A), 'chats', 'gx'), { type: 'group', members: [A, B], names: {}, unread: {}, groupName: 'Crew', admins: [A], updatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'gk'), { type: 'group', members: [A, B], names: {}, unread: {}, groupName: 'Crew', admins: [A], gv: 1, gkeys: { 1: { by: A, keys: { [A]: 'k', [B]: 'k' } } }, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'gk'), { gv: 2, 'gkeys.2': { by: B, keys: { [B]: 'k' } } }));
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'gk'), { gv: 2, 'gkeys.2': { by: A, keys: { [A]: 'k' } } }));
  // public key: own profile, 32 bytes in base64 (44 characters)
  const pk = 'A'.repeat(43) + '=';
  await assertSucceeds(updateDoc(doc(as(A), 'users', A), { e2eePk: pk }));
  await assertFails(updateDoc(doc(as(A), 'users', A), { e2eePk: 'short' }));
  await assertFails(updateDoc(doc(as(A), 'users', B), { e2eePk: pk }));
  // PIN backup: only its owner reads or writes it, staff included
  await assertSucceeds(setDoc(doc(as(A), 'users', A, 'e2ee', 'backup'), { salt: 'abc', box: 'def', v: 1, updatedAt: serverTimestamp() }));
  await assertSucceeds(getDoc(doc(as(A), 'users', A, 'e2ee', 'backup')));
  await assertFails(getDoc(doc(as(B), 'users', A, 'e2ee', 'backup')));
  await assertFails(getDoc(doc(as('mod', { role: 'owner' }), 'users', A, 'e2ee', 'backup')));
  await assertFails(setDoc(doc(as(B), 'users', A, 'e2ee', 'backup'), { salt: 'abc', box: 'def', v: 1 }));
});

test('delete my account: only my own records can be removed', async () => {
  await assertSucceeds(setDoc(doc(as(A), 'phoneIndex', phone[A]), { uid: A }));
  await assertSucceeds(setDoc(doc(as(A), 'pushTokens', A), { tokens: ['t'], platform: 'android' }));
  await assertSucceeds(setDoc(doc(as(A), 'users', A, 'e2ee', 'backup'), { salt: 's', box: 'b', v: 1 }));
  await assertSucceeds(setDoc(doc(as(A), 'users', A, 'private', 'account'), { phone: phone[A], pushTokens: [], settings: {} }));
  await assertFails(deleteDoc(doc(as(B), 'phoneIndex', phone[A])));
  await assertFails(deleteDoc(doc(as(B), 'users', A)));
  await assertFails(deleteDoc(doc(as(B), 'pushTokens', A)));
  await assertFails(deleteDoc(doc(as(B), 'users', A, 'e2ee', 'backup')));
  await assertFails(deleteDoc(doc(as(B), 'users', A, 'private', 'account')));
  await assertSucceeds(deleteDoc(doc(as(A), 'phoneIndex', phone[A])));
  await assertSucceeds(deleteDoc(doc(as(A), 'pushTokens', A)));
  await assertSucceeds(deleteDoc(doc(as(A), 'users', A, 'e2ee', 'backup')));
  await assertSucceeds(deleteDoc(doc(as(A), 'users', A, 'private', 'account')));
  // leaving a group stays possible for anyone in it
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'gl'), { type: 'group', members: [A, B], names: {}, unread: {}, groupName: 'Crew', admins: [A], gv: 1, gkeys: { 1: { by: A, keys: {} } }, updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as(B), 'chats', 'gl'), { members: [A] }));
  await assertSucceeds(deleteDoc(doc(as(A), 'users', A)));
});

test('groups: invite links (admin makes it; a newcomer may add only themselves with their own key copy)', async () => {
  const C = 'carol';
  phone[C] = '+265994444444';
  await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'users', C), { ...profile('Carol Zulu'), createdAt: Timestamp.now() }));
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'gi'), { type: 'group', members: [A, B], names: { [A]: 'A', [B]: 'B' }, unread: { [A]: 0, [B]: 0 }, groupName: 'Crew', admins: [A], gv: 1, gkeys: { 1: { by: A, keys: { [A]: 'k', [B]: 'k' } } }, updatedAt: serverTimestamp() }));
  const inv = { sealed: 'abc', epoch: 1, name: 'Crew', createdBy: A, createdAt: serverTimestamp() };
  // only an admin makes, lists or removes invites
  await assertFails(setDoc(doc(as(B), 'chats', 'gi', 'invites', 'i1'), { ...inv, createdBy: B }));
  await assertFails(setDoc(doc(as(A), 'chats', 'gi', 'invites', 'i1'), { ...inv, epoch: 2 }));
  await assertFails(setDoc(doc(as(A), 'chats', 'gi', 'invites', 'i1'), { ...inv, extra: 1 }));
  await assertSucceeds(setDoc(doc(as(A), 'chats', 'gi', 'invites', 'i1'), inv));
  await assertSucceeds(getDocs(collection(as(A), 'chats', 'gi', 'invites')));
  await assertFails(getDocs(collection(as(C), 'chats', 'gi', 'invites')));
  // anyone signed in who knows the id can read it
  await assertSucceeds(getDoc(doc(as(C), 'chats', 'gi', 'invites', 'i1')));
  const join = (over = {}) => ({
    members: arrayUnion(C), [`names.${C}`]: 'Carol Zulu', [`unread.${C}`]: 0,
    [`gkeys.1.keys.${C}`]: 'wrapped', [`gkeys.1.from.${C}`]: C, joinVia: 'i1', ...over,
  });
  // joining: works with a real invite, only as myself
  await assertFails(updateDoc(doc(as(C), 'chats', 'gi'), join({ joinVia: 'nope' })));
  await assertFails(updateDoc(doc(as(C), 'chats', 'gi'), join({ [`gkeys.1.keys.${B}`]: 'swapped' })));
  await assertFails(updateDoc(doc(as(C), 'chats', 'gi'), join({ [`names.${B}`]: 'Hacked' })));
  await assertFails(updateDoc(doc(as(C), 'chats', 'gi'), join({ admins: [C] })));
  await assertFails(updateDoc(doc(as(C), 'chats', 'gi'), join({ members: arrayUnion(C, EVE) })));
  await assertFails(updateDoc(doc(as(EVE), 'chats', 'gi'), join({ members: arrayUnion(EVE), joinVia: 'i1' })));
  await assertSucceeds(updateDoc(doc(as(C), 'chats', 'gi'), join()));
  // a member cannot set joinVia or change keys later
  await assertFails(updateDoc(doc(as(C), 'chats', 'gi'), { joinVia: 'x' }));
  // after the key changes (someone removed) the old invite no longer works
  await assertSucceeds(updateDoc(doc(as(A), 'chats', 'gi'), { members: [A, C], gv: 2, 'gkeys.2': { by: A, keys: { [A]: 'k', [C]: 'k' } } }));
  await assertFails(updateDoc(doc(as(B), 'chats', 'gi'), { members: arrayUnion(B), [`names.${B}`]: 'B', [`unread.${B}`]: 0, [`gkeys.2.keys.${B}`]: 'w', [`gkeys.2.from.${B}`]: B, joinVia: 'i1' }));
  // admin removes the invite
  await assertSucceeds(deleteDoc(doc(as(A), 'chats', 'gi', 'invites', 'i1')));
  await assertFails(updateDoc(doc(as(B), 'chats', 'gi'), { members: arrayUnion(B), [`names.${B}`]: 'B', [`unread.${B}`]: 0, joinVia: 'i1' }));
});

test('photo and video stories: own picture or own video file only', async () => {
  const exp = () => Timestamp.fromMillis(Date.now() + 23 * 3600_000);
  const story = (uid, extra) => addDoc(collection(as(uid), 'stories'), { uid, name: 'Alice Banda', text: 'Sunset', bg: '#000000', visibleTo: 'everyone', createdAt: serverTimestamp(), expiresAt: exp(), viewers: [], ...extra });
  const pic = await addDoc(collection(as(A), 'storyMedia'), { owner: A, data: 'abc', createdAt: serverTimestamp() });
  await assertSucceeds(story(A, { kind: 'image', photo: pic.id }));
  await assertSucceeds(story(A, { kind: 'video', video: `reels/${A}/k1x9.mp4` }));
  await assertFails(story(A, { kind: 'video', video: `reels/${B}/k1x9.mp4` }), 'someone else\'s video');
  await assertFails(story(A, { kind: 'video', video: `reels/${A}/x.html` }), 'not a video file');
  await assertFails(story(A, { kind: 'image' }), 'photo story without a picture');
  await assertFails(story(A, { kind: 'image', photo: pic.id, video: `reels/${A}/k1x9.mp4` }), 'both at once');
  await assertFails(story(A, { kind: 'text', photo: pic.id }), 'text story with a picture');
  await assertFails(story(A, { kind: 'image', photo: pic.id, extra: 1 }), 'unknown field');
  await assertFails(addDoc(collection(as(A), 'storyMedia'), { owner: B, data: 'abc', createdAt: serverTimestamp() }), 'picture as someone else');
  await assertFails(deleteDoc(doc(as(B), 'storyMedia', pic.id)), 'deleting someone else\'s picture');
  await assertSucceeds(deleteDoc(doc(as(A), 'storyMedia', pic.id)));
});

test('push tokens: own doc, optional callRing flag must be true/false', async () => {
  await assertSucceeds(setDoc(doc(as(A), 'pushTokens', A), { tokens: ['t1'], platform: 'android', callRing: true }));
  await assertFails(setDoc(doc(as(A), 'pushTokens', A), { tokens: ['t1'], platform: 'android', callRing: 'yes' }), 'flag not a boolean');
  await assertFails(setDoc(doc(as(A), 'pushTokens', A), { tokens: ['t1'], platform: 'android', other: 1 }), 'unknown field');
  await assertFails(setDoc(doc(as(B), 'pushTokens', A), { tokens: ['t1'], platform: 'android', callRing: true }), 'someone else');
});

test('posts: up to 4 photos or one own video; polls have none', async () => {
  const base = { kind: 'post', text: 'hi', status: 'live', featured: false, counts: { likes: 0, comments: 0, reposts: 0, views: 0, tips: 0 } };
  const post = (uid, media, extra = {}) => addDoc(collection(as(uid), 'posts'), { uid, ...base, media, ...extra });
  const img = (id) => ({ path: `postMedia/${id}`, type: 'image' });
  await assertSucceeds(post(A, []));
  await assertSucceeds(post(A, [img('abcdefghij12')]));
  await assertSucceeds(post(A, [img('abcdefghij12'), img('bbcdefghij12'), img('cbcdefghij12'), img('dbcdefghij12')]));
  await assertFails(post(A, [img('abcdefghij12'), img('bbcdefghij12'), img('cbcdefghij12'), img('dbcdefghij12'), img('ebcdefghij12')]), 'five photos');
  await assertSucceeds(post(A, [{ path: `reels/${A}/v1x9.mp4`, type: 'video' }]));
  await assertFails(post(A, [{ path: `reels/${B}/v1x9.mp4`, type: 'video' }]), 'someone else\'s video');
  await assertFails(post(A, [img('abcdefghij12'), { path: `reels/${A}/v1x9.mp4`, type: 'video' }]), 'photo and video together');
  await assertFails(post(A, [{ path: 'https://evil.example/x.jpg', type: 'image' }]), 'outside link');
  await assertFails(post(A, [{ path: 'postMedia/abcdefghij12', type: 'image', extra: 1 }]), 'unknown field');
  await assertFails(post(A, [img('abcdefghij12')], { kind: 'poll' }), 'poll with a photo');
  const pic = await addDoc(collection(as(A), 'postMedia'), { owner: A, data: 'abc', createdAt: serverTimestamp() });
  await assertFails(addDoc(collection(as(A), 'postMedia'), { owner: B, data: 'abc', createdAt: serverTimestamp() }), 'photo as someone else');
  await assertFails(deleteDoc(doc(as(B), 'postMedia', pic.id)), 'deleting someone else\'s photo');
  await assertSucceeds(deleteDoc(doc(as(A), 'postMedia', pic.id)));
});
