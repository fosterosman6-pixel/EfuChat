import assert from 'node:assert';
import * as c from '../src/lib/e2eeCore';

(async () => {
  const a = c.newIdentity(), b = c.newIdentity(), eve = c.newIdentity();
  // direct: both sides derive the same key; a third person cannot read
  const ka = c.directKey(b.publicKey, a.secretKey), kb = c.directKey(a.publicKey, b.secretKey);
  assert.deepStrictEqual(ka, kb);
  const msg = { text: 'Ndafika! 😀 I am at the gate', replyTo: { id: 'x', text: 'ok' } };
  const w = c.encryptJson(ka, msg);
  assert(w.startsWith('e1:') && !w.includes('Ndafika'));
  assert.deepStrictEqual(c.decryptJson(kb, w), msg);
  assert.notStrictEqual(c.encryptJson(ka, msg), w, 'fresh nonce each time');
  assert.throws(() => c.decryptJson(c.directKey(a.publicKey, eve.secretKey), w));
  // tampering is detected
  const bad = w.slice(0, -3) + (w.endsWith('AAA') ? 'BBB' : 'AAA');
  assert.throws(() => c.decryptJson(kb, bad));
  // group: wrap for members, outsider cannot unwrap
  const gk = c.newGroupKey();
  const wrapped = c.wrapKey(gk, b.publicKey, a.secretKey);
  assert.deepStrictEqual(c.unwrapKey(wrapped, a.publicKey, b.secretKey), gk);
  assert.throws(() => c.unwrapKey(wrapped, a.publicKey, eve.secretKey));
  // files
  const bytes = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251)).toString('base64');
  const f = c.encryptFile(bytes);
  assert.notStrictEqual(f.data, bytes);
  assert.strictEqual(c.decryptFile(f.data, f.key), bytes);
  assert.throws(() => c.decryptFile(f.data, c.b64(c.newGroupKey())));
  // base64 round trip incl. odd lengths
  for (let n = 0; n < 40; n++) { const r = new Uint8Array(n).map((_, i) => (i * 37 + n) & 255); assert.deepStrictEqual(c.unb64(c.b64(r)), r); assert.strictEqual(c.b64(r), Buffer.from(r).toString('base64')); }
  // PIN backup (low N only to keep the test quick)
  const sealed = await c.sealSecret(a.secretKey, '482913', 1 << 10);
  assert.deepStrictEqual(await c.openSecret(sealed, '482913', 1 << 10), a.secretKey);
  await assert.rejects(c.openSecret(sealed, '000000', 1 << 10));
  // extra checks
  // a rotated group key cannot open messages sent under the new key, and the old key stays separate
  const gk2 = c.newGroupKey();
  const m2 = c.encryptJson(gk2, { text: 'after removal' });
  assert.throws(() => c.decryptJson(gk, m2));
  assert.deepStrictEqual(c.decryptJson(gk2, m2), { text: 'after removal' });
  // a wrapped key opened with the wrong sender key is refused
  assert.throws(() => c.unwrapKey(wrapped, eve.publicKey, b.secretKey));
  // empty, long and unicode messages round-trip
  for (const t of ['', 'a'.repeat(20000), '😀 Zikomo kwambiri ñ 中文']) assert.deepStrictEqual(c.decryptJson(ka, c.encryptJson(ka, { text: t })), { text: t });
  // plain text without the prefix is refused
  assert.throws(() => c.decryptJson(ka, 'hello'));
  // the PIN backup: fresh salt each time, tampering and the wrong cost setting are refused
  const s1 = await c.sealSecret(a.secretKey, '482913', 1 << 10), s2 = await c.sealSecret(a.secretKey, '482913', 1 << 10);
  assert.notStrictEqual(s1.salt, s2.salt);
  assert.notStrictEqual(s1.box, s2.box);
  await assert.rejects(c.openSecret({ salt: s1.salt, box: s1.box.slice(0, -4) + (s1.box.endsWith('AAAA') ? 'BBBB' : 'AAAA') }, '482913', 1 << 10));
  await assert.rejects(c.openSecret(s1, '482913', 1 << 11));
  // security code: same on both phones, different with a third person
  assert.deepStrictEqual(c.securityCode(a.publicKey, b.publicKey), c.securityCode(b.publicKey, a.publicKey));
  assert.notDeepStrictEqual(c.securityCode(a.publicKey, b.publicKey), c.securityCode(a.publicKey, eve.publicKey));
  assert.strictEqual(c.securityCode(a.publicKey, b.publicKey).length, 8);
  console.log('e2ee core tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
