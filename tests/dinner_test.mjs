// Tests for planning dinners with a main, sides and desserts (app/js/meals.js).
// Run: node tests/dinner_test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
globalThis.window = globalThis; // no IndexedDB in Node, so the store keeps everything in memory
const store = await import('../app/js/store.js');
const M = await import('../app/js/meals.js');

const D1 = '2026-10-17';
const D2 = '2026-10-18';
const names = (d) => M.dishesFor(d).map(M.planTitle);

async function fresh() {
  await store.initStore('test');
  await store.ackOutbox(store.pendingOutbox().map((e) => e.seq));
  await store.applyServer({ tables: { Recipes: [
    { id: 'chicken', title: 'Lemon Chicken', tags: 'Chicken', ingredients: '2 lb chicken breast', steps: 'Cook.' },
    { id: 'salad', title: 'Greek Salad', tags: 'Salad, Side', ingredients: '1 cucumber', steps: 'Chop.' },
    { id: 'pie', title: 'Apple Pie', tags: 'Dessert', ingredients: '6 apples', steps: 'Bake.' }
  ] } }, true);
}

test('a dinner holds a main, sides and desserts', async () => {
  await fresh();
  await M.setPlan(D1, { recipe_id: 'chicken' }, 'mem_a');
  await M.addExtra(D1, { recipe_id: 'pie' }, 'dessert', 'mem_a');
  await M.addExtra(D1, { recipe_id: 'salad' }, 'side', 'mem_a');
  await M.addExtra(D1, { label: 'Garlic bread' }, 'side', 'mem_a');
  assert.deepEqual(names(D1), ['Lemon Chicken', 'Greek Salad', 'Garlic bread', 'Apple Pie']);
  assert.equal(M.extrasText(D1), 'Greek Salad, Garlic bread and Apple Pie');
});

test('changing the main keeps the sides', async () => {
  await fresh();
  await M.setPlan(D1, { recipe_id: 'chicken' }, 'mem_a');
  await M.addExtra(D1, { recipe_id: 'salad' }, 'side', 'mem_a');
  await M.setPlan(D1, { label: 'Eat out' }, 'mem_a');
  assert.deepEqual(names(D1), ['Eat out', 'Greek Salad']);
});

test('swapping, clearing and undoing move the whole dinner', async () => {
  await fresh();
  await M.setPlan(D1, { recipe_id: 'chicken' }, 'mem_a');
  await M.addExtra(D1, { recipe_id: 'salad' }, 'side', 'mem_a');
  await M.setPlan(D2, { label: 'Leftovers' }, 'mem_a');
  M.moveDinner(D1, D2, 'mem_a');
  assert.deepEqual(names(D1), ['Leftovers']);
  assert.deepEqual(names(D2), ['Lemon Chicken', 'Greek Salad']);
  const gone = M.clearDinner(D2, 'mem_a');
  assert.equal(M.planFor(D2), null);
  M.restoreDishes(gone, 'mem_a');
  assert.deepEqual(names(D2), ['Lemon Chicken', 'Greek Salad']);
});

test('a pie planned first can make way for a main', async () => {
  await fresh();
  await M.setPlan(D1, { recipe_id: 'pie' }, 'mem_a');
  await M.demoteMain(D1, 'dessert', 'mem_a');
  assert.deepEqual(names(D1), ['Apple Pie']); // stands in until there's a main
  await M.setPlan(D1, { recipe_id: 'chicken' }, 'mem_a');
  assert.deepEqual(names(D1), ['Lemon Chicken', 'Apple Pie']);
  assert.deepEqual(['chicken', 'salad', 'pie'].map((id) => M.guessCourse(store.row('Recipes', id))), ['main', 'side', 'dessert']);
});

test('sides count as cooked too', async () => {
  await fresh();
  await M.setPlan(D1, { recipe_id: 'chicken' }, 'mem_a');
  await M.addExtra(D1, { recipe_id: 'salad' }, 'side', 'mem_a');
  M.countPastDinners(D2, 'system');
  assert.equal(store.row('Recipes', 'salad').times_cooked, 1);
  assert.equal(store.row('Recipes', 'chicken').last_cooked, D1);
});
