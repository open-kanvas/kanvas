import {afterAll, beforeAll, expect, test} from 'vitest';
import {startHarness, type Harness} from './harness.js';

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(() => h.close());

const chart = {name: 'Check', rows: ['rw', 'wr', 'rw', 'wr'], colours: {r: '#b3262b', w: '#f3ead9'}, row: 2};

async function knitting() {
  const owner = await h.account(), session = await owner.session(), display = await owner.display(session.id);
  const principal = {userId: owner.user!.id, scopes: ['read', 'publish']} as never;
  const {update} = await owner.submit(session.id, [display.id], {version: 1, template: 'knitting', data: chart});
  expect(update.status).toBe('prepared');
  const row = async () => (await h.runtime.service.display(principal, session.id, display.id)).view!.data.row;
  return {row, move: (args: object) => h.runtime.service.execute('kanvas.knitting.row', {sessionId: session.id, displayId: display.id, ...args}, principal)};
}

test('next row, back a row, and straight to a row', async () => {
  const {row, move} = await knitting();
  await move({requestId: 'a', move: 'next'}); expect(await row()).toBe(3);
  await move({requestId: 'b', move: 'back'}); expect(await row()).toBe(2);
  await move({requestId: 'c', move: 'to', row: 4}); expect(await row()).toBe(4);
});

test('a retried call never skips a row', async () => {
  const {row, move} = await knitting();
  await move({requestId: 'same', move: 'next'});
  await move({requestId: 'same', move: 'next'}); expect(await row()).toBe(3);
});

test('stops at the last row', async () => {
  const {row, move} = await knitting();
  for (const requestId of ['1', '2', '3', '4']) await move({requestId, move: 'next'});
  expect(await row()).toBe(4);
});
