// The rules behind the Meals screens: planning dinners, filling the grocery list,
// and remembering what was cooked. Everything saves on this device first.
import * as store from './store.js';
import { groceryKey, guessAisle, addQuantities, shoppingItems, parseTyped } from './food.js';

export function ymdOf(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function dateOf(s) {
  const p = String(s).split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
}
export function addDays(s, n) {
  const d = dateOf(s);
  d.setDate(d.getDate() + n);
  return ymdOf(d);
}

export function splitList(text) {
  return String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/* ---------- Recipes ---------- */

export function recipes() { return store.rows('Recipes'); }

export function totalMinutes(r) { return (Number(r.prep_min) || 0) + (Number(r.cook_min) || 0); }

export function minutesText(min) {
  if (!min) return '';
  if (min < 60) return min + ' min';
  const h = Math.floor(min / 60);
  return h + ' hr' + (min % 60 ? ' ' + (min % 60) + ' min' : '');
}

export function sourceName(r) {
  const m = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(r.source_url || '');
  return m ? m[1] : '';
}

export function isIncomplete(r) { return !String(r.ingredients || '').trim() && !String(r.steps || '').trim(); }

/** Tags by how often they're used: [{ tag, count }]. */
export function allTags() {
  const counts = {};
  recipes().forEach((r) => splitList(r.tags).forEach((t) => { counts[t] = (counts[t] || 0) + 1; }));
  return Object.keys(counts).map((t) => ({ tag: t, count: counts[t] })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Counts one cooking of a recipe, at most once per day. */
export function markCooked(r, date, member) {
  if (r.last_cooked && r.last_cooked >= date) return false;
  store.save('Recipes', { id: r.id, times_cooked: (Number(r.times_cooked) || 0) + 1, last_cooked: date }, member);
  return true;
}

/**
 * A planned dinner counts as cooked once its day has passed. Safe to run on every device:
 * each one works out the same answer, and a day already counted is skipped.
 */
export function countPastDinners(today, member) {
  const earliest = addDays(today, -21);
  const byRecipe = {};
  store.rows('MealPlan').forEach((p) => {
    if (p.recipe_id && p.date && p.date < today && p.date >= earliest) (byRecipe[p.recipe_id] = byRecipe[p.recipe_id] || {})[p.date] = true;
  });
  Object.keys(byRecipe).forEach((id) => {
    const r = store.row('Recipes', id);
    if (!r || r.deleted) return;
    const days = Object.keys(byRecipe[id]).filter((d) => !r.last_cooked || d > r.last_cooked).sort();
    if (!days.length) return;
    store.save('Recipes', { id: id, times_cooked: (Number(r.times_cooked) || 0) + days.length, last_cooked: days[days.length - 1] }, member);
  });
}

const NOT_DINNER = /^(side|appetizer|breakfast|dessert|snack|drink|sauce|dip|bread)s?$/i;

/** Could this be dinner on its own? (Sides, appetizers and breakfasts aren't suggested.) */
export function isDinner(r) {
  const tags = splitList(r.tags);
  if (tags.some((t) => /^dinner$/i.test(t))) return true;
  return !tags.some((t) => NOT_DINNER.test(t));
}

/** Dinners worth bringing back: longest since cooked first, favorites and good ratings ahead of the rest. */
export function overdueRecipes(today, count) {
  const planned = {};
  store.rows('MealPlan').forEach((p) => { if (p.date >= today && p.recipe_id) planned[p.recipe_id] = true; });
  const recent = addDays(today, -14);
  const seed = Number(today.replace(/-/g, '')); // a new mix each day, the same on every device
  const score = (r) => {
    let h = seed % 9973;
    for (let i = 0; i < r.id.length; i++) h = (h * 31 + r.id.charCodeAt(i)) % 9973;
    return (r.favorite ? -4000 : 0) - (Number(r.rating) || 0) * 800 + h;
  };
  return recipes()
    .filter((r) => !planned[r.id] && isDinner(r) && !isIncomplete(r) && !(r.last_cooked && r.last_cooked > recent) && !(Number(r.rating) > 0 && Number(r.rating) < 3))
    .sort((a, b) => score(a) - score(b))
    .slice(0, count);
}

/* ---------- Dinner plan ----------
 * A dinner is one main dish plus any number of sides and desserts. Each dish is its own
 * MealPlan row; a side or dessert says so in its `notes` column, and a main leaves it blank.
 */

export const COURSES = ['side', 'dessert'];

function courseOf(p) {
  const c = String(p.notes || '').trim().toLowerCase();
  return COURSES.indexOf(c) === -1 ? 'main' : c;
}

function dinnerRows(date) {
  return store.rows('MealPlan').filter((p) => p.date === date && (p.meal || 'dinner') === 'dinner');
}

function mainRow(date) {
  return dinnerRows(date).filter((p) => courseOf(p) === 'main')
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0] || null;
}

function extraRows(date) {
  return dinnerRows(date).filter((p) => courseOf(p) !== 'main')
    .sort((a, b) => COURSES.indexOf(courseOf(a)) - COURSES.indexOf(courseOf(b)) || String(a.created_at).localeCompare(String(b.created_at)));
}

/** The day's main dish. If only a side or dessert is planned, that stands in for it. */
export function planFor(date) { return mainRow(date) || extraRows(date)[0] || null; }

/** What goes with the main: [{ plan, course: 'side'|'dessert', title, recipe }]. */
export function extrasFor(date) {
  const main = planFor(date);
  return extraRows(date).filter((p) => p !== main).map((p) => ({ plan: p, course: courseOf(p), title: planTitle(p), recipe: planRecipe(p) }));
}

/** Every dish planned for a day, main first. */
export function dishesFor(date) {
  const main = planFor(date);
  return main ? [main].concat(extrasFor(date).map((x) => x.plan)) : [];
}

export function planRecipe(p) {
  const r = p && p.recipe_id ? store.row('Recipes', p.recipe_id) : null;
  return r && !r.deleted ? r : null;
}

export function planTitle(p) {
  if (!p) return '';
  const r = planRecipe(p);
  return r ? r.title : p.label || '';
}

/** "Greek Salad and Apple Pie", or '' when the main stands alone. */
export function extrasText(date) {
  const names = extrasFor(date).map((x) => x.title).filter(Boolean);
  return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
}

/** What a recipe's tags say it is: 'main', 'side' or 'dessert'. */
export function guessCourse(r) {
  if (!r || isDinner(r)) return 'main';
  return splitList(r.tags).some((t) => /^desserts?$/i.test(t)) ? 'dessert' : 'side';
}

/** Puts a recipe or a label ("Leftovers") on a day as the main dish, replacing the main that was there. Sides stay. */
export function setPlan(date, what, member) {
  const keep = mainRow(date);
  dinnerRows(date).forEach((p) => { if (keep && courseOf(p) === 'main' && p.id !== keep.id) store.remove('MealPlan', p.id, member); });
  const fields = { date: date, meal: 'dinner', recipe_id: what.recipe_id || '', label: what.label || '', servings: what.servings || '', notes: '' };
  if (keep) fields.id = keep.id;
  return store.save('MealPlan', fields, member);
}

/** Adds a side or dessert to a day. */
export function addExtra(date, what, course, member) {
  return store.save('MealPlan', { date: date, meal: 'dinner', recipe_id: what.recipe_id || '', label: what.label || '', servings: what.servings || '', notes: course }, member);
}

/** Turns the day's main into a side or dessert, making room for another main. */
export function demoteMain(date, course, member) {
  const main = mainRow(date);
  if (main) store.save('MealPlan', { id: main.id, notes: course }, member);
}

export function removeDish(p, member) { return store.remove('MealPlan', p.id, member); }

/** Takes the whole dinner off a day. Returns what was removed, for restoreDishes. */
export function clearDinner(date, member) {
  const gone = dinnerRows(date).slice();
  gone.forEach((p) => store.remove('MealPlan', p.id, member));
  return gone;
}

export function restoreDishes(list, member) {
  list.forEach((p) => store.save('MealPlan', { id: p.id, deleted: false }, member));
}

/** Moves a whole dinner to another day; if that day has one, they swap. */
export function moveDinner(from, to, member) {
  const a = dinnerRows(from).slice();
  const b = dinnerRows(to).slice();
  a.forEach((p) => store.save('MealPlan', { id: p.id, date: to }, member));
  b.forEach((p) => store.save('MealPlan', { id: p.id, date: from }, member));
}

/* ---------- Grocery list ---------- */

export function groceryAisle(g) { return g.aisle_id || aisleFor(g.name, g.quantity); }

function catalogRow(key) {
  return store.rows('GroceryCatalog').find((c) => groceryKey(c.name) === key) || null;
}

/** The aisle this household last used for an item, or a good guess. */
export function aisleFor(name, quantity) {
  const known = catalogRow(groceryKey(name));
  return known && known.aisle_id ? known.aisle_id : guessAisle(name, quantity);
}

/** Adds items, combining with the same thing already waiting on the list. */
export function addItems(items, recipeId, member) {
  const waiting = {};
  store.rows('Grocery').forEach((g) => { if (!g.checked) waiting[groceryKey(g.name)] = g; });
  items.forEach((item) => {
    const key = item.key || groceryKey(item.name);
    const hit = waiting[key];
    if (hit) {
      const from = splitList(hit.recipe_ids);
      if (recipeId && from.indexOf(recipeId) === -1) from.push(recipeId);
      const patch = { id: hit.id, quantity: addQuantities(hit.quantity, item.quantity), recipe_ids: from.join(', ') };
      store.save('Grocery', patch, member);
      waiting[key] = Object.assign({}, hit, patch);
      return;
    }
    const row = { name: item.name, quantity: item.quantity || '', aisle_id: aisleFor(item.name, item.quantity), recipe_ids: recipeId || '', checked: false };
    store.save('Grocery', row, member);
    waiting[key] = store.rows('Grocery').find((g) => !g.checked && groceryKey(g.name) === key);
  });
}

export function addTyped(text, member) {
  const item = parseTyped(text);
  if (!item.name) return null;
  addItems([item], '', member);
  return item;
}

export function onList(recipeId) {
  return store.rows('Grocery').some((g) => !g.checked && splitList(g.recipe_ids).indexOf(recipeId) !== -1);
}

/** Adds a recipe's ingredients. `have` holds ingredient lines already in the kitchen. Returns { added, staples }. */
export function addRecipe(recipe, mult, have, member) {
  const skip = have || [];
  const text = String(recipe.ingredients || '').split('\n').filter((l) => skip.indexOf(l.trim()) === -1).join('\n');
  const items = shoppingItems(text, mult || 1);
  const need = items.filter((i) => !i.staple);
  addItems(need, recipe.id, member);
  return { added: need.length, staples: items.filter((i) => i.staple) };
}

export function checkItem(g, checked, member) {
  store.save('Grocery', { id: g.id, checked: checked, checked_at: checked ? new Date().toISOString() : '', checked_by: checked ? member : '' }, member);
}

/** Takes the checked items off the list and remembers them (aisle, usual amount, how often). */
export function clearChecked(member) {
  const done = store.rows('Grocery').filter((g) => g.checked);
  const seen = {};
  done.forEach((g) => {
    const key = groceryKey(g.name);
    if (!seen[key]) {
      seen[key] = true;
      remember(g, true, member);
    }
    store.remove('Grocery', g.id, member);
  });
  return done;
}

export function putBack(rows, member) {
  rows.forEach((g) => store.save('Grocery', { id: g.id, deleted: false }, member));
}

/** Remembers an item for next time: its aisle, and (when bought) the amount and count. */
export function remember(g, bought, member) {
  const key = groceryKey(g.name);
  if (!key) return;
  const known = catalogRow(key);
  const fields = { name: known ? known.name : key, aisle_id: groceryAisle(g) };
  if (known) fields.id = known.id;
  if (bought) {
    fields.times_bought = (known ? Number(known.times_bought) || 0 : 0) + 1;
    if (g.quantity) fields.usual_quantity = g.quantity;
  }
  store.save('GroceryCatalog', fields, member);
}

/** Things bought before that match what's being typed, most-bought first. */
export function suggestItems(typed, count) {
  const q = parseTyped(typed).name.toLowerCase();
  if (q.length < 2) return [];
  const waiting = {};
  store.rows('Grocery').forEach((g) => { if (!g.checked) waiting[groceryKey(g.name)] = true; });
  return store.rows('GroceryCatalog')
    .filter((c) => c.name && !waiting[groceryKey(c.name)] && (' ' + c.name.toLowerCase()).indexOf(' ' + q) !== -1 && c.name.toLowerCase() !== q)
    .sort((a, b) => (Number(b.times_bought) || 0) - (Number(a.times_bought) || 0))
    .slice(0, count);
}

export function aisles() {
  return store.rows('Aisles').slice().sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
}
