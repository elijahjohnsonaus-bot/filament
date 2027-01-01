import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { appCode } from '../alerts.mjs';
import { dayOf, itemKey, keepHistory, remember } from '../history.mjs';

const card = (p, ids = [1], more = {}) => ({ p, c: ids.map((id) => ['Black', `/products/a?variant=${id}`]), ...more });

test('counts days in Sydney', () => {
  assert.equal(dayOf(Date.parse('2027-01-01T12:59:00Z')), Date.parse('2027-01-01') / 864e5);
  assert.equal(dayOf(Date.parse('2027-01-01T13:01:00Z')), Date.parse('2027-01-02') / 864e5);
});

test('only writes down changes', () => {
  let h = remember(null, [card(20, [1, 2])], 100);
  assert.deepEqual(h, { from: 100, v: { 1: [100, 20], 2: [100, 20] } });
  h = remember(h, [card(20, [1, 2])], 101);
  assert.deepEqual(h.v, { 1: [100, 20], 2: [100, 20] });
  h = remember(h, [card(18, [1])], 102);
  assert.deepEqual(h, { from: 100, v: { 1: [100, 20, 102, 18], 2: [100, 20, 102, 0] } });
  h = remember(h, [card(18, [1]), card(20, [2, 3])], 105);
  assert.deepEqual(h.v, { 1: [100, 20, 102, 18], 2: [100, 20, 102, 0, 105, 20], 3: [105, 20] });
});

test('two reads in a day leave one price, the last', () => {
  let h = remember(remember(null, [card(20)], 100), [card(15)], 101);
  h = remember(h, [card(17)], 101);
  assert.deepEqual(h.v[1], [100, 20, 101, 17]);
  assert.deepEqual(remember(h, [card(20)], 101).v[1], [100, 20], 'back to what it was');
  assert.deepEqual(remember(remember(null, [card(20)], 100), [card(19)], 100).v[1], [100, 19]);
  assert.deepEqual(remember(remember(null, [card(20)], 100), [], 100).v, {}, 'never really there');
});

test('remembers US dollars as US dollars', () => {
  const h = remember(remember(null, [card(29.32)], 100, 1.5432), [card(29.64)], 101, 1.56);
  assert.deepEqual(h.v[1], [100, 19]);
});

test("a bundle price isn't the price of one roll", () => {
  const h = remember(null, [card(21.99), card(120.95, [1], { n: 'Buy 10+ rolls' })], 100);
  assert.deepEqual(h.v, { 1: [100, 21.99], '1|Buy 10+ rolls': [100, 120.95] });
});

test('forgets what is long gone, and old prices', () => {
  assert.deepEqual(remember({ from: 1, v: { 1: [1, 20, 50, 0] } }, [], 231).v, {});
  assert.deepEqual(remember({ from: 1, v: { 1: [1, 20, 50, 0] } }, [], 200).v, { 1: [1, 20, 50, 0] });
  assert.deepEqual(remember({ from: 1, v: { 1: [1, 20, 50, 19, 300, 18] } }, [card(18)], 460).v, { 1: [50, 19, 300, 18] });
});

test('a store that could not be read keeps its history, one that was dropped loses it', async () => {
  const dir = await mkdtemp(tmpdir() + '/filaoz-');
  const at = Date.parse('2027-01-05T00:00:00Z');
  const store = (key, ok, groups) => ({ meta: { key, ok }, groups });
  await keepHistory(dir, [store('a', true, [card(20)]), store('b', true, [card(30)]), store('c', true, [card(1)])], at);
  await keepHistory(dir, [store('a', true, [card(19)]), store('b', false, [])], at + 864e5);
  assert.deepEqual((await readdir(dir + '/history')).sort(), ['a.json', 'b.json']);
  const read = async (k) => JSON.parse(await readFile(`${dir}/history/${k}.json`, 'utf8'));
  const d = dayOf(at);
  assert.deepEqual([(await read('a')).v[1], (await read('b')).v[1]], [[d, 20, d + 1, 19], [d, 30]]);
  await writeFile(dir + '/history/a.json', 'broken');
  await keepHistory(dir, [store('a', true, [card(19)])], at + 2 * 864e5);
  assert.deepEqual((await read('a')).v[1], [d + 2, 19]);
});

test('the app looks items up the same way', async () => {
  const app = await appCode();
  for (const [g, link] of [[{}, '/products/a?variant=42505'], [{ n: 'Buy 10+ rolls' }, '/products/petg-basic?id=7030'], [{}, '/abs-cf/black/']]) assert.equal(app.itemKey(g, ['Black', link]), itemKey(g, ['Black', link]));
});

test("a card's price over time is the cheapest of its colours, in today's dollars", async () => {
  const { priceLine } = await appCode();
  const past = { from: 100, v: { 1: [100, 20, 110, 15, 112, 20], 2: [100, 20, 105, 18, 120, 20], 3: [103, 25] } };
  assert.deepEqual(priceLine(past, card(20, [1, 2])), [[100, 20], [105, 18], [110, 15], [112, 18], [120, 20]]);
  assert.deepEqual(priceLine(past, card(38, [3]), 1.5), [[103, 37.5]]);
  assert.deepEqual(priceLine({ from: 1, v: { 1: [1, 20, 5, 0, 9, 20] } }, card(20)), [[1, 20], [5, 0], [9, 20]]);
  assert.deepEqual(priceLine(past, card(20, [9])), []);
});
