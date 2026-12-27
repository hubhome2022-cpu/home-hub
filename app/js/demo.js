// Demo mode (open the app with ?demo): a pretend Sheet that lives in this browser,
// so the app can be tried and tested without the real household data or key.
// It follows the same rules as apps-script/Api.gs: server-stamped timestamps,
// partial updates, soft deletes and a sync cursor with a 10-second overlap.

import { ApiError, NetworkError } from './api.js';
import { TABLE_NAMES } from './schema.js';
import { applyOp, repeatOut, startDay, lastDay } from './calendar.js';
import { seedHouse, demoComplete, demoUndo, demoHome, demoCommand } from './demo-house.js';

const STORAGE_KEY = 'hh.demo.server.2'; // a new number starts the demo over with fresh sample data
const LATENCY_MS = 450;

function ymd(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

const DEMO_RECIPES = [
  { title: 'Lemon Chicken with Lemon Butter Sauce', tags: 'Chicken, Weeknight', servings: 4, prep_min: 15, cook_min: 25, favorite: true, rating: 5, times_cooked: 3, last_cooked: '2026-10-02',
    ingredients: '1 ½ lb boneless skinless chicken breasts\n1/2 cup all-purpose flour\n1 tsp kosher salt\n1/2 tsp black pepper\n2 tbsp olive oil\n3 garlic cloves (minced)\n1 cup chicken broth\n1/4 cup plus 1 tbsp lemon juice\n4 tbsp butter\n2 tbsp chopped fresh parsley',
    steps: 'Slice the chicken in half so the pieces are thin, then season with salt and pepper.\nDredge the chicken in flour and shake off the extra.\nHeat the olive oil over medium-high heat. Cook the chicken until golden, 4 to 5 minutes per side. Set it aside.\nAdd the garlic and stir for 30 seconds. Pour in the broth and lemon juice and simmer for 9 minutes, until it has reduced by half.\nTurn off the heat, whisk in the butter, and return the chicken to the pan. Top with parsley.' },
  { title: 'Spaghetti Aglio e Olio', tags: 'Pasta, Vegetarian, Weeknight', servings: 4, prep_min: 5, cook_min: 15,
    ingredients: '1 lb spaghetti\n8 garlic cloves, thinly sliced\n1/2 cup olive oil\n1/2 tsp red pepper flakes\n1 cup grated Parmesan\n1 bunch parsley, chopped\nKosher salt',
    steps: 'Boil the spaghetti in salted water for 9 minutes. Save a cup of the water.\nWarm the oil and garlic over low heat until pale gold, about 5 minutes.\nAdd the pepper flakes, spaghetti and a splash of pasta water. Toss with the parsley and Parmesan.' },
  { title: 'Sheet Pan Salmon and Potatoes', tags: 'Seafood, Weeknight', servings: 2, prep_min: 10, cook_min: 35,
    ingredients: '2 salmon fillets\n1 lb baby potatoes, halved\n1 bunch asparagus\n2 tbsp olive oil\n1 lemon\n1 tsp garlic powder',
    steps: 'Heat the oven to 425. Toss the potatoes with half the oil and roast for 20 minutes.\nAdd the asparagus and salmon, then drizzle with the rest of the oil and the garlic powder.\nBake for 12 to 15 minutes and finish with lemon.' },
  { title: 'Turkey Chili', tags: 'Beans, Freezer', servings: 6, prep_min: 15, cook_min: 60,
    ingredients: '1 lb ground turkey\n1 yellow onion, diced\n2 (15 ounce) cans kidney beans, drained\n1 (28 ounce) can crushed tomatoes\n2 tbsp chili powder\n1 tsp cumin\nFor serving:\nShredded cheddar\nSour cream',
    steps: 'Brown the turkey with the onion.\nStir in the chili powder and cumin for 1 minute.\nAdd the tomatoes and beans and simmer for 45 minutes.' },
  { title: 'Greek Salad', tags: 'Salad, Side, Vegetarian', servings: 4, prep_min: 15,
    ingredients: '1 cucumber\n1 pint cherry tomatoes\n1/2 red onion\n6 oz feta\n1/2 cup Kalamata olives\n3 tbsp olive oil\n1 tbsp red wine vinegar',
    steps: 'Chop the cucumber, tomatoes and onion.\nToss with the olives, oil and vinegar. Crumble the feta on top.' }
];

function seed() {
  const now = new Date().toISOString();
  const today = ymd(new Date());
  const tomorrow = ymd(new Date(Date.now() + 864e5));
  const std = (id) => ({ id: id, created_at: now, updated_at: now, updated_by: 'system', deleted: false });
  const t = {};
  TABLE_NAMES.forEach((n) => { t[n] = {}; });
  const put = (table, fields) => { t[table][fields.id] = Object.assign(std(fields.id), fields); };

  put('Members', { id: 'mem_jeremy', name: 'Jeremy', initial: 'J', color: '#2B5C8A', chip_color: '#DCE7F3', sort_order: 1, goal_workouts_week: 3, goal_minutes_week: 80, active: true });
  put('Members', { id: 'mem_allison', name: 'Allison', initial: 'A', color: '#A64D72', chip_color: '#F5DFE8', sort_order: 2, goal_workouts_week: 3, goal_minutes_week: 120, active: true });
  seedHouse(put);
  DEMO_RECIPES.forEach((r, i) => put('Recipes', Object.assign({ id: 'rcp_demo' + (i + 1), import_status: 'manual' }, r)));
  put('Recipes', { id: 'rcp_demo9', title: 'Grandma\'s Pot Pie', tags: 'Chicken', source_url: 'https://example.com/pot-pie', import_status: 'needs_review' });
  put('MealPlan', { id: 'mpl_demo1', date: today, meal: 'dinner', recipe_id: 'rcp_demo1' });
  put('MealPlan', { id: 'mpl_demo2', date: tomorrow, meal: 'dinner', recipe_id: 'rcp_demo2' });
  put('MealPlan', { id: 'mpl_demo4', date: tomorrow, meal: 'dinner', recipe_id: 'rcp_demo5', notes: 'side' });
  put('MealPlan', { id: 'mpl_demo3', date: ymd(new Date(Date.now() + 3 * 864e5)), meal: 'dinner', label: 'Leftovers' });
  [['produce', 'Produce'], ['bakery', 'Bakery'], ['meat_seafood', 'Meat & seafood'], ['deli', 'Deli'], ['dairy_eggs', 'Dairy & eggs'], ['frozen', 'Frozen'],
    ['pantry', 'Pantry'], ['snacks', 'Snacks'], ['drinks', 'Drinks'], ['household', 'Household'], ['pet', 'Pet'], ['other', 'Other']].forEach((x, i) => {
    put('Aisles', { id: 'ais_' + x[0], name: x[1], sort_order: i + 1 });
  });
  [['Lemons', '2', 'produce', 'rcp_demo1'], ['Parsley', '1 bunch', 'produce', 'rcp_demo1, rcp_demo2'], ['Romaine', '2 heads', 'produce', ''],
    ['Feta', '4 oz', 'dairy_eggs', ''], ["Scout's kibble", '1 bag', 'pet', '']].forEach((g, i) => {
    put('Grocery', { id: 'grc_demo' + i, name: g[0], quantity: g[1], aisle_id: 'ais_' + g[2], recipe_ids: g[3], checked: i === 3, updated_by: i === 4 ? 'mem_allison' : 'system' });
  });
  [['milk', 'dairy_eggs', '1 gallon', 14], ['mini cucumber', 'produce', '1 bag', 6], ['egg', 'dairy_eggs', '12', 11]].forEach((c, i) => {
    put('GroceryCatalog', { id: 'gct_demo' + i, name: c[0], aisle_id: 'ais_' + c[1], usual_quantity: c[2], times_bought: c[3] });
  });
  put('Notes', { id: 'nte_demo1', text: "Scout's new meds are on the top pantry shelf. One pill with dinner.", author: 'mem_allison',
    color: 'yellow', pinned: false, expires_at: new Date(Date.now() + 3 * 864e5).toISOString() });
  return {
    tables: t,
    settings: { timezone: 'America/Chicago', night_start: '21:00', night_end: '05:00', ambient_after_min: '5', nightly_reload: '03:00', units_distance: 'mi', week_starts_on: 'SUN', points_goal_week: '60', latitude: '41.88', longitude: '-87.63', weather_place: 'Sampletown' }
  };
}

/** Made-up events around today, for the demo's pretend Google calendars. */
function seedEvents() {
  const at = (days, h, m) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, m || 0, 0, 0); return d.toISOString(); };
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  let n = 0;
  const ev = (source, title, start, end, more) => Object.assign({ uid: 'demo' + (++n) + '@google.com', source: source, title: title, all_day: start.length === 10,
    start: start, end: end, location: '', notes: '', repeats: false, guests: 0 }, more);
  const J = 'mem_jeremy';
  const A = 'mem_allison';
  const both = ev(J, 'Dinner with friends', at(4, 18, 30), at(4, 21), { location: 'Their place', guests: 1 });
  return [
    ev(J, 'Dentist', at(0, 9), at(0, 10), { location: 'Main Street Dental' }), ev(A, 'Yoga', at(0, 17, 30), at(0, 18, 30)),
    ev('family', 'Movie night', at(0, 20), at(0, 23)), ev(A, 'Haircut', at(1, 10, 15), at(1, 11)), ev(J, 'Oil change', at(1, 10), at(1, 11, 30)),
    ev('family', 'Scout to the vet', at(2, 14), at(2, 15), { notes: 'Bring the vaccine card.' }), both, Object.assign({}, both, { source: A }),
    ev('family', 'Weekend at the lake', day(6), day(9)), ev('extra1', 'Sample holiday', day(5), day(6)), ev(J, 'Late shift', at(3, 22), at(4, 2))
  ].concat(repeatOut(ev(A, 'Book club', at(-19, 19), at(-19, 20, 30), { repeats: true }), 'weekly', ''));
}

/** Sample weather, so the demo never asks the internet. */
export function demoWeather() {
  const codes = [2, 61, 3, 0, 73, 1, 95];
  return { temp: 41, code: 2, isDay: new Date().getHours() >= 7 && new Date().getHours() < 17,
    days: codes.map((c, i) => { const d = ymd(new Date(Date.now() + i * 864e5)); return { date: d, code: c, hi: 45 - i * 2, lo: 31 - i, sunrise: d + 'T07:18', sunset: d + 'T16:32' }; }) };
}

export class DemoServer {
  constructor() {
    this.offline = false;
    this.photos = {};
    this.home = demoHome(); // homeHubDemo.home.state = 'off' shows Devices without SmartThings
    try {
      this.data = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    } catch (e) {
      this.data = null;
    }
    if (!this.data) this.data = seed();
    if (!this.data.events) this.data.events = seedEvents();
    this.settingsStamp = this.data.settingsStamp || new Date(0).toISOString();
  }

  persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data)); } catch (e) { /* full or blocked: demo only */ }
  }

  reset() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    this.data = seed();
    this.data.events = seedEvents();
  }

  async call(action, body, who) {
    await new Promise((r) => setTimeout(r, LATENCY_MS));
    if (this.offline) throw new NetworkError('Demo: offline');
    body = body || {};
    const member = who || 'system';
    const cursor = () => new Date(Date.now() - 10000).toISOString();
    const t = this.data.tables;
    const settingsRows = (since) => Object.keys(this.data.settings)
      .filter(() => !since || this.settingsStamp > since)
      .map((k) => ({ key: k, value: String(this.data.settings[k]), updated_at: this.settingsStamp }));
    const all = (name) => Object.keys(t[name]).map((id) => t[name][id]);

    if (action === 'ping') return { app: 'home-hub', version: 'demo', serverTime: new Date().toISOString() };
    if (action === 'pair.create') return { code: '123456', expiresInSec: 600 };
    if (action === 'pair.redeem') {
      if (body.code !== '123456') throw new ApiError('bad_code', 'That code is wrong or has expired.');
      return { key: 'demo' };
    }
    if (action === 'bootstrap') {
      const tables = {};
      TABLE_NAMES.forEach((n) => { tables[n] = all(n); });
      return { cursor: cursor(), tables: tables, settings: settingsRows('') };
    }
    if (action === 'sync') {
      const rejected = [];
      (body.changes || []).forEach((ch, i) => {
        if (ch.table === 'Settings') {
          this.data.settings[ch.key] = String(ch.value);
          this.settingsStamp = this.data.settingsStamp = new Date().toISOString();
          return;
        }
        if (!t[ch.table]) { rejected.push({ index: i, code: 'unknown_table', message: 'No table ' + ch.table }); return; }
        const id = ch.deleted ? ch.id : ch.row && ch.row.id;
        const now = new Date().toISOString();
        const base = t[ch.table][id] || { id: id, created_at: now, deleted: false };
        const patch = ch.deleted ? { deleted: true } : ch.row;
        t[ch.table][id] = Object.assign({}, base, patch, { updated_at: now, updated_by: member });
      });
      this.persist();
      const since = body.since || '';
      const tables = {};
      TABLE_NAMES.forEach((n) => {
        const changed = all(n).filter((r) => !since || r.updated_at > since);
        if (changed.length) tables[n] = changed;
      });
      return { cursor: cursor(), tables: tables, settings: settingsRows(since), applied: (body.changes || []).length - rejected.length, rejected: rejected };
    }
    if (action === 'recipes.importUrl') {
      if (/blocked/.test(body.url)) throw new ApiError('blocked', 'That site refused.');
      return { recipe: { title: 'Weeknight Tomato Soup', source_url: body.url, image_url: '', servings: 4, prep_min: 10, cook_min: 25, tags: 'Soup',
        ingredients: '2 (28 ounce) cans whole tomatoes\n1 onion, chopped\n4 tbsp butter\n1/2 cup heavy cream', steps: 'Melt the butter and soften the onion for 8 minutes.\nAdd the tomatoes and simmer for 15 minutes.\nBlend, then stir in the cream.' } };
    }
    if (action === 'calendar.list') {
      const person = (id) => ({ key: id, kind: 'member', member: id, name: t.Members[id].name, state: 'ok' });
      return { from: body.from, to: body.to,
        sources: [person('mem_jeremy'), person('mem_allison'), { key: 'family', kind: 'family', member: '', name: 'Family', state: 'ok' }, { key: 'extra1', kind: 'extra', member: '', name: 'Holidays', state: 'ok' }],
        events: this.data.events.filter((e) => startDay(e) < body.to && lastDay(e) >= body.from).map((e) => { const x = Object.assign({}, e); delete x.hub_id; return x; }) };
    }
    if (action === 'calendar.upsert' || action === 'calendar.delete') {
      const uid = body.was && (!body.event || body.was.source === body.event.source) && body.was.uid ? body.was.uid : 'demo' + Date.now() + '@google.com';
      this.data.events = applyOp(this.data.events, action, body, uid);
      this.persist();
      return action === 'calendar.delete' ? { deleted: true } : { uid: uid };
    }
    if (action === 'completeChore') {
      if (!t.Chores[body.chore_id]) throw new ApiError('not_found', 'No such chore');
      const res = demoComplete(t, body, member);
      this.persist();
      return res;
    }
    if (action === 'undoChore') {
      if (!t.ChoreLog[body.log_id]) throw new ApiError('not_found', 'That entry isn\'t in the history.');
      const res = demoUndo(t, t.ChoreLog[body.log_id]);
      this.persist();
      return res;
    }
    if (action === 'photos.add') { this.photos[body.id] = body.data; return { id: body.id }; }
    if (action === 'photos.delete') { delete this.photos[body.id]; return { deleted: true }; }
    if (action === 'photos.get') {
      if (!this.photos[body.id]) throw new ApiError('not_found', 'That photo isn\'t in the hub\'s Drive.');
      return { id: body.id, data: this.photos[body.id] };
    }
    if (action === 'home.devices') return JSON.parse(JSON.stringify(this.home.state === 'ok' ? this.home : { state: this.home.state, devices: [], scenes: [] }));
    if (action === 'home.command') {
      if (body.device_id === 'd5') throw new ApiError('busy', 'The TV didn\'t answer.'); // so the "didn't work" path can be tried
      demoCommand(this.home, body);
      return { sent: true };
    }
    throw new ApiError('unknown_action', 'Demo server does not know ' + action);
  }
}
