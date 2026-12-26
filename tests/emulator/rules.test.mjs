import test, { before, after, beforeEach } from 'node:test';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, getDocs, collection, serverTimestamp } from 'firebase/firestore';

let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-bell-lap', firestore: { host: '127.0.0.1', port: 8080, rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8') } }); });
after(() => env.cleanup());
beforeEach(async () => { await env.clearFirestore(); await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'athletes/amy'), { settings: { ev: '800' } })); });
const as = uid => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const good = () => ({ settings: { ev: '1600', meets: [] }, settingsT: 5, others: [], checks: { '2027-01-04': { d: 1, t: 1 } }, updatedAt: serverTimestamp() });

test('an athlete can read, write and delete their own document', async () => {
  const me = doc(as('amy'), 'athletes/amy');
  await assertSucceeds(getDoc(me)); await assertSucceeds(setDoc(me, good(), { merge: true })); await assertSucceeds(deleteDoc(me));
  await assertSucceeds(getDoc(doc(as('new'), 'athletes/new'))); await assertSucceeds(setDoc(doc(as('new'), 'athletes/new'), good()));
});
test('the version of the app that is live today can still save', () =>
  assertSucceeds(setDoc(doc(as('amy'), 'athletes/amy'), { settings: { ev: '1600' }, updatedAt: serverTimestamp() }, { merge: true })));
for (const who of ['bob', null]) test(`${who || 'a signed-out visitor'} cannot reach someone else's document`, async () => {
  const d = doc(as(who), 'athletes/amy');
  await assertFails(getDoc(d)); await assertFails(setDoc(d, good())); await assertFails(deleteDoc(d));
  await assertFails(getDocs(collection(as(who), 'athletes')));
});
test('unexpected fields, shapes and places are refused', async () => {
  const me = doc(as('amy'), 'athletes/amy');
  for (const bad of [{ email: 'a@b.c' }, { settings: 'x' }, { checks: [] }, { others: [1, 2, 3, 4, 5, 6] }, { settingsT: 'x' }, { updatedAt: new Date(0) }]) await assertFails(setDoc(me, { ...good(), ...bad }));
  await assertFails(setDoc(doc(as('amy'), 'athletes/amy/private/x'), { a: 1 }));
  await assertFails(setDoc(doc(as('amy'), 'other/amy'), { a: 1 }));
  await assertFails(getDocs(collection(as('amy'), 'athletes')));
});
