// Tests for the rules behind Chores, Projects, Fitness and Devices.
//   node --test tests/house_test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
const store = await import('../app/js/store.js');
const ch = await import('../app/js/chores.js');
const pr = await import('../app/js/projects.js');
const fit = await import('../app/js/fitness.js');
const dev = await import('../app/js/devices.js');
const { DemoServer } = await import('../app/js/demo.js');
const { ymdOf, addDays, dateOf } = await import('../app/js/meals.js');

// The script's own functions, to compare the app against.
const gs = vm.createContext({ console });
['Schema', 'Store', 'Setup', 'Api', 'Chores', 'SmartThings', 'Photos'].forEach((f) => vm.runInContext(fs.readFileSync(new URL('../apps-script/' + f + '.gs', import.meta.url), 'utf8'), gs));

await store.initStore('test');
const today = ymdOf(new Date());
const std = (id) => ({ id: id, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted: false });
const row = (id, f) => Object.assign(std(id), f);
const at = (day, h) => { const d = dateOf(day); d.setHours(h || 9, 0, 0, 0); return d.toISOString(); };
const chore = (id, f) => row(id, Object.assign({ title: id, rule: 'daily', rule_value: '', assign_mode: 'anyone', assignees: '', next_assignee: '', est_min: 10, points: '', next_due: today, active: true }, f));

/** Starts over with just these rows on the device and nothing waiting to send. */
async function load(tables, settings) {
  await store.ackOutbox(store.pendingOutbox().map((e) => e.seq));
  await store.applyServer({ tables: tables, settings: Object.entries(settings || {}).map((s) => ({ key: s[0], value: s[1], updated_at: '2026-01-01T00:00:00.000Z' })) }, true);
}

test('the app and the Sheet work out the same due dates', () => {
  const rules = [['daily', ''], ['every_n_days', '14'], ['every_n_days', ''], ['weekly', 'TU'], ['weekly', 'we, sa'], ['weekly', ''], ['monthly', '1'], ['monthly', '31'], ['monthly', 'x'],
    ['seasonal', '10-15..11-15'], ['seasonal', '12-01..02-28'], ['seasonal', 'bad'], ['once', '2026-11-01'], ['once', '']];
  let n = 0;
  rules.forEach((r) => {
    for (let i = 0; i < 400; i += 3) {
      const day = addDays('2026-01-01', i);
      ['', day, addDays(day, -5), addDays(day, 3), addDays(day, -200)].forEach((base) => {
        assert.equal(ch.nextDue(r[0], r[1], base, day), gs.choreNextDue_(r[0], r[1], base, day), [r, base, day].join(' '));
        n += 1;
      });
    }
  });
  assert.ok(n > 9000);
});

test('marking a chore done shows the new date, points and next person at once', async () => {
  await load({ Chores: [chore('chr_a', { rule: 'every_n_days', rule_value: '14', assign_mode: 'rotate', assignees: 'mem_j, mem_a', next_assignee: 'mem_j', est_min: 20, next_due: addDays(today, -2) })] });
  const id = ch.complete('chr_a', 'mem_j');
  const c = ch.chore('chr_a');
  assert.equal(c.next_due, addDays(today, 14));
  assert.equal(c.next_assignee, 'mem_a');
  assert.deepEqual(ch.weekPoints(today), { by: { mem_j: 4 }, total: 4 });
  const item = ch.board(today, 21)[0];
  assert.equal(item.state, 'late', 'stays where it was');
  assert.equal(item.who, 'mem_j');
  assert.equal(item.log.id, id);
  ch.undo(id, 'mem_j');
  assert.equal(ch.chore('chr_a').next_due, addDays(today, -2));
  assert.equal(ch.chore('chr_a').next_assignee, 'mem_j');
  assert.equal(ch.weekPoints(today).total, 0);
});

test('skipping moves the date but gives no points and keeps the turn', async () => {
  await load({ Chores: [chore('chr_a', { rule: 'weekly', rule_value: '', assign_mode: 'rotate', assignees: 'mem_j, mem_a', next_assignee: 'mem_a' })] });
  ch.complete('chr_a', 'mem_j', true);
  assert.equal(ch.chore('chr_a').next_due, addDays(today, 7));
  assert.equal(ch.chore('chr_a').next_assignee, 'mem_a');
  assert.equal(ch.weekPoints(today).total, 0);
  assert.equal(ch.doneOn(today).length, 0);
});

test('late, today, in season and coming up', async () => {
  const mmdd = (n) => addDays(today, n).slice(5);
  const state = (f) => ch.dueState(chore('x', f), today);
  assert.equal(state({ rule: 'weekly', next_due: addDays(today, -1) }), 'late');
  assert.equal(state({ rule: 'daily', next_due: addDays(today, -4) }), 'today', 'every-day chores are never late');
  assert.equal(state({ next_due: '' }), '');
  assert.equal(state({ next_due: addDays(today, 2) }), 'soon');
  const season = (a, b) => ({ rule: 'seasonal', rule_value: mmdd(a) + '..' + mmdd(b), next_due: addDays(today, a) });
  assert.equal(state(season(-10, 20)), 'season');
  assert.equal(state(season(-10, 3)), 'today', 'the last week of its season');
  assert.equal(state(season(-20, -2)), 'late');
  await load({ Chores: [chore('chr_d', { next_due: addDays(today, 1) }), chore('chr_w', { rule: 'weekly', next_due: addDays(today, 6) }), chore('chr_far', { rule: 'monthly', next_due: addDays(today, 25) })] });
  assert.deepEqual(ch.board(today, 21).map((i) => i.key), ['chr_w']);
});

test('streaks: days in a row, and an unfinished today doesn\'t break one', async () => {
  const log = (id, day, f) => row(id, Object.assign({ chore_id: 'c', done_at: at(day), done_by: 'mem_j', points: 2, skipped: false }, f));
  await load({ ChoreLog: [log('clg_1', addDays(today, -1)), log('clg_2', addDays(today, -2)), log('clg_3', addDays(today, -4)), log('clg_4', today, { skipped: true })] });
  assert.equal(ch.streak('mem_j', today), 2);
  assert.equal(ch.streak('mem_a', today), 0);
});

test('saving a chore works out its first date; a new title leaves the date alone', async () => {
  await load({ Chores: [chore('chr_a', { next_due: addDays(today, 3) })] });
  ch.saveChore({ title: 'New', rule: 'daily', rule_value: '', assign_mode: 'anyone', assignees: '' }, ch.chore('chr_a'), 'mem_j');
  assert.equal(ch.chore('chr_a').next_due, addDays(today, 3));
  assert.equal(store.pendingOutbox()[0].change.row.rule, undefined);
  const id = await ch.saveChore({ title: 'B', rule: 'every_n_days', rule_value: '30', next_due: addDays(today, 9), assign_mode: 'fixed', assignees: 'mem_a' }, null, 'mem_j');
  assert.equal(ch.chore(id).next_due, addDays(today, 9));
  assert.equal(ch.chore(id).next_assignee, 'mem_a');
});

test('rules read as plain words', () => {
  const t = (rule, value) => ch.ruleText({ rule: rule, rule_value: value });
  assert.equal(t('weekly', 'TU'), 'Tuesdays');
  assert.equal(t('weekly', 'WE, SA'), 'Wed, Sat');
  assert.equal(t('every_n_days', '14'), 'Every 2 weeks');
  assert.equal(t('every_n_days', '90'), 'Every 90 days');
  assert.equal(t('monthly', '22'), 'Monthly on the 22nd');
  assert.equal(t('monthly', '11'), 'Monthly on the 11th');
  assert.equal(t('seasonal', '10-15..11-15'), 'Oct 15 to Nov 15');
});

test('projects: lanes, checklist, money, removing and putting back', async () => {
  await load({ Projects: [row('prj_a', { title: 'A', status: 'planned', due_date: '' }), row('prj_b', { title: 'B', status: 'planned', due_date: '2027-01-02', budget: 1200, spent: 86.5 })],
    ProjectTasks: [row('ptk_1', { project_id: 'prj_a', title: 'one', done: true, sort_order: 1 }), row('ptk_2', { project_id: 'prj_a', title: 'two', done: false, sort_order: 2 })] });
  assert.deepEqual(pr.lane('planned').map((p) => p.id), ['prj_b', 'prj_a']);
  assert.deepEqual(pr.progress('prj_a'), { done: 1, total: 2, pct: 50 });
  assert.equal(pr.moneyText(pr.project('prj_b')), '$86.50 of $1,200');
  assert.equal(pr.moneyText(pr.project('prj_a')), 'No budget set');
  pr.addTask('prj_a', 'three', 'mem_j');
  assert.equal(pr.tasksOf('prj_a')[2].title, 'three');
  const gone = pr.removeProject(pr.project('prj_a'), 'mem_j');
  assert.equal(pr.project('prj_a'), null);
  assert.equal(pr.tasksOf('prj_a').length, 0);
  pr.restoreProject(gone, 'mem_j');
  assert.equal(pr.tasksOf('prj_a').length, 3);
});

const EX = { Exercises: [row('exr_bench', { name: 'Bench press', kind: 'strength', measure: 'weight_reps', progress_metric: 'e1rm', step: 5, active: true }),
  row('exr_run', { name: 'Run', kind: 'cardio', measure: 'distance_time', progress_metric: 'pace', step: 0.1, active: true }),
  row('exr_plank', { name: 'Plank', kind: 'strength', measure: 'time_only', progress_metric: 'best_set', step: 15, active: true })] };
const wo = (id, day, f) => row(id, Object.assign({ member_id: 'mem_j', date: day, type: 'strength', title: 'Upper', duration_min: 30 }, f));

test('fitness: repeating a workout, editing it, and what counts as a best', async () => {
  await load(Object.assign({ Workouts: [wo('wko_1', addDays(today, -7))],
    WorkoutSets: [1, 2, 3].map((n) => row('wst_' + n, { workout_id: 'wko_1', exercise_id: 'exr_bench', set_no: n, reps: 5, weight: 150 })) }, EX));
  const again = fit.entriesOf('wko_1');
  assert.equal(fit.schemeText(fit.exercise('exr_bench'), again[0].sets), '3 sets × 5 reps');
  again[0].sets.forEach((s) => { s.weight = 155; });
  assert.deepEqual(fit.newBests('mem_j', again, today, ''), [{ name: 'Bench press', text: '181 lb' }]);
  const id = fit.saveWorkout({ member_id: 'mem_j', date: today, type: 'strength', title: 'Upper', duration_min: 30 }, again, null, 'mem_j');
  assert.equal(fit.setsOf(id).length, 3);
  assert.equal(fit.recentKinds('mem_j', 4).length, 1, 'one tile for the same workout done twice');
  again[0].sets.pop();
  fit.saveWorkout({ duration_min: 25 }, again, store.row('Workouts', id), 'mem_j');
  assert.equal(fit.setsOf(id).length, 2);
  assert.equal(fit.workoutText(store.row('Workouts', id)), 'Bench press 155 × 5 · 25 min');
  const undo = fit.removeWorkout(store.row('Workouts', id), 'mem_j');
  assert.equal(fit.workoutsOf('mem_j').length, 1);
  undo();
  assert.equal(fit.setsOf(id).length, 2);
});

test('fitness: pace improves by going down', async () => {
  const set = (id, w, sec) => row(id, { workout_id: w, exercise_id: 'exr_run', set_no: 1, distance: 3, duration_sec: sec });
  await load(Object.assign({ Workouts: [wo('wko_1', addDays(today, -9)), wo('wko_2', addDays(today, -2))], WorkoutSets: [set('wst_1', 'wko_1', 1800), set('wst_2', 'wko_2', 1740)] }, EX));
  const run = fit.exercise('exr_run');
  const pace = fit.metricsOf(run)[0];
  assert.deepEqual(fit.series('mem_j', 'exr_run', pace).map((p) => pace.text(p.value)), ['10:00 /mi', '9:40 /mi']);
  const go = (sec) => fit.newBests('mem_j', [{ exercise_id: 'exr_run', sets: [{ distance: 3, duration_sec: sec }] }], today, '').length;
  assert.equal(go(1700), 1);
  assert.equal(go(1790), 0);
  assert.equal(fit.entryText({ exercise_id: 'exr_run', sets: [{ distance: 3.1, duration_sec: 1725 }] }), '3.1 mi in 28:45');
});

test('fitness: weekly totals and week streaks', async () => {
  const start = ch.weekStart(today);
  await load({ Members: [row('mem_j', { name: 'J', goal_workouts_week: 2, goal_minutes_week: 50 })],
    Workouts: [wo('wko_1', start), wo('wko_2', addDays(start, -2)), wo('wko_3', addDays(start, -3)), wo('wko_4', addDays(start, -9)), wo('wko_5', addDays(start, -10)), wo('wko_6', addDays(start, -20))] });
  assert.equal(fit.week('mem_j', today).workouts, 1);
  assert.equal(fit.week('mem_j', today).days[0].minutes, 30);
  assert.equal(fit.weekStreak('mem_j', today), 2, 'this unfinished week doesn\'t break it');
});

test('SmartThings: a device is cut down to what its tile needs', () => {
  const plain = (x) => JSON.parse(JSON.stringify(x));
  const cap = (id, status) => ({ id: id, status: Object.fromEntries(Object.entries(status || {}).map((s) => [s[0], { value: s[1] }])) });
  const make = (cat, caps, more) => Object.assign({ deviceId: 'd1', label: 'Lamp', roomId: 'r1', components: [{ id: 'main', categories: [{ name: cat }], capabilities: caps }] }, more);
  const lamp = gs.stDevice_(make('Light', [cap('switch', { switch: 'on' }), cap('switchLevel', { level: 40 })]), { r1: 'Den' });
  assert.deepEqual(plain(lamp), { id: 'd1', name: 'Lamp', room: 'Den', kind: 'light', on: true, level: 40 });
  assert.equal(dev.stateText(lamp), 'On · 40%');
  assert.equal(gs.stDevice_(make('Hub', []), {}), null);
  const fridge = gs.stDevice_(make('Refrigerator', [cap('switch', { switch: 'on' })], { healthState: { state: 'ONLINE' } }), {});
  assert.equal(fridge.on, undefined, 'no off switch for the fridge');
  const washer = gs.stDevice_(make('Washer', [cap('washerOperatingState', { machineState: 'run', completionTime: new Date(Date.now() + 25 * 60000).toISOString() })]), {});
  assert.equal(dev.stateText(washer), '25 min left');
  const off = gs.stDevice_(make('SmartLock', [cap('lock', { lock: 'locked' })], { healthState: { state: 'OFFLINE' } }), {});
  assert.equal(dev.stateText(off), 'Offline');
  assert.equal(dev.canToggle(off), false);
});

test('SmartThings: only sensible commands get through', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(gs.stCommand_('level', 55.4))), { component: 'main', capability: 'switchLevel', command: 'setLevel', arguments: [55] });
  assert.equal(gs.stCommand_('unlock').capability, 'lock');
  ['level:101', 'level:', 'heat:200', 'mode:<x>', 'explode:1', 'toString:1', 'constructor:1'].forEach((c) => assert.throws(() => gs.stCommand_(c.split(':')[0], c.split(':')[1]), c));
});

test('demo household: the pretend Sheet follows the same chore rules', async () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const s = new DemoServer();
  const id = Object.keys(s.data.tables.Chores).find((k) => s.data.tables.Chores[k].rule === 'every_n_days');
  const before = s.data.tables.Chores[id];
  const res = await s.call('completeChore', { chore_id: id, log_id: 'clg_testtest22', done_at: new Date().toISOString() }, 'mem_jordan');
  assert.equal(res.chore.next_due, addDays(today, Number(before.rule_value)));
  const twice = await s.call('completeChore', { chore_id: id, log_id: 'clg_testtest22', done_at: new Date().toISOString() }, 'mem_jordan');
  assert.equal(twice.log.id, res.log.id);
  const undone = await s.call('undoChore', { log_id: 'clg_testtest22' }, 'mem_jordan');
  assert.equal(undone.chore.next_due, before.next_due);
});

/* ---------- The Sheet's script, with stand-ins for Google's services ---------- */

/** Loads the script fresh, over a pretend Sheet held in memory. */
function script(tables) {
  const props = {};
  const cache = {};
  const c = vm.createContext({ console: { warn: () => {}, log: () => {}, error: () => {} } });
  ['Schema', 'Store', 'Setup', 'Api', 'Chores', 'SmartThings', 'Photos'].forEach((f) => vm.runInContext(fs.readFileSync(new URL('../apps-script/' + f + '.gs', import.meta.url), 'utf8'), c));
  const t = Object.assign({ Chores: {}, ChoreLog: {} }, tables);
  c.readTable_ = (n) => ({ headers: [], rows: Object.values(t[n]), index: Object.fromEntries(Object.keys(t[n]).map((k, i) => [k, i])) });
  c.rowToObj_ = (n, h, r) => Object.assign({}, r);
  c.findRow_ = (n, id) => (t[n][id] ? Object.assign({}, t[n][id]) : null);
  c.allRows_ = (n) => Object.values(t[n]);
  c.upsertRows_ = (n, list) => list.map((r) => { const id = r.id || 'new_' + Object.keys(t[n]).length; t[n][id] = Object.assign({ deleted: false }, t[n][id], r, { id: id }); return Object.assign({}, t[n][id]); });
  c.softDelete_ = (n, id) => c.upsertRows_(n, [{ id: id, deleted: true }])[0];
  c.readSettings_ = () => ({ points_per_minute: '0.2' });
  c.localYmd_ = (iso) => ymdOf(new Date(iso));
  c.todayLocal_ = () => today;
  c.withLock_ = (fn) => { assert.ok(!c.locked, 'the lock is never taken twice'); c.locked = true; try { return fn(); } finally { c.locked = false; } };
  c.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, setProperties: (o) => Object.assign(props, o), deleteProperty: (k) => { delete props[k]; } }) };
  c.CacheService = { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; }, removeAll: (ks) => ks.forEach((k) => { delete cache[k]; }) }) };
  c.HtmlService = { createHtmlOutput: (h) => ({ html: h, setTitle() { return this; } }) };
  c.Utilities = { base64Encode: (x) => Buffer.from(x).toString('base64'), base64Decode: (x) => Array.from(new Int8Array(Buffer.from(x, 'base64'))), newBlob: (b, type, name) => ({ b: b, name: name }) };
  c.calls = [];
  c.reply = () => ({ code: 200, body: {} });
  c.UrlFetchApp = { fetch: (url, opts) => { c.calls.push({ url: url, opts: opts }); const r = c.reply(url, opts); return { getResponseCode: () => r.code, getContentText: () => JSON.stringify(r.body) }; } };
  return Object.assign(c, { t: t, props: props, cache: cache });
}

test('script: a chore done twice by a retry counts once, and undo puts everything back', () => {
  const was = chore('chr_a', { rule: 'every_n_days', rule_value: '14', assign_mode: 'rotate', assignees: 'mem_j, mem_a', next_assignee: 'mem_j', next_due: addDays(today, -2), last_done_at: '' });
  const s = script({ Chores: { chr_a: was } });
  const now = new Date().toISOString();
  s.completeChore_('chr_a', 'mem_j', false, '', now, 'clg_aaaaaaaaaa');
  s.completeChore_('chr_a', 'mem_j', false, '', now, 'clg_aaaaaaaaaa');
  assert.equal(Object.keys(s.t.ChoreLog).length, 1);
  assert.equal(s.t.Chores.chr_a.next_assignee, 'mem_a');
  assert.equal(s.t.Chores.chr_a.next_due, addDays(today, 14));
  s.undoChore_('clg_aaaaaaaaaa', 'mem_j');
  s.undoChore_('clg_aaaaaaaaaa', 'mem_j');
  assert.deepEqual([s.t.Chores.chr_a.next_due, s.t.Chores.chr_a.next_assignee, s.t.Chores.chr_a.last_done_at], [was.next_due, 'mem_j', '']);
});

test('script: undoing an older entry leaves the newer one\'s date alone', () => {
  const s = script({ Chores: { chr_a: chore('chr_a', {}) } });
  s.completeChore_('chr_a', 'mem_j', false, '', at(addDays(today, -1)), 'clg_aaaaaaaaaa');
  s.completeChore_('chr_a', 'mem_a', false, '', at(today), 'clg_bbbbbbbbbb');
  const due = s.t.Chores.chr_a.next_due;
  s.undoChore_('clg_aaaaaaaaaa', 'mem_j');
  assert.equal(s.t.Chores.chr_a.next_due, due);
});

test('script: a new chore keeps the first date it was given', () => {
  const s = script();
  const touched = [];
  s.applyChange_({ table: 'Chores', row: { id: 'chr_n', rule: 'daily', next_due: '2030-01-01' } }, 'mem_j', touched);
  s.applyChange_({ table: 'Chores', row: { id: 'chr_n', rule: 'weekly' } }, 'mem_j', touched);
  assert.deepEqual(touched.map((x) => x.force), [false, true]);
});

test('script: SmartThings stays off, and asks Samsung nothing, until it\'s set up', () => {
  const s = script();
  assert.equal(s.apiHomeDevices_({ hub_url: 'https://script.google.com/macros/s/abc_-1/exec' }).state, 'off');
  assert.equal(s.props.WEB_APP_URL, 'https://script.google.com/macros/s/abc_-1/exec');
  s.apiHomeDevices_({ hub_url: 'https://evil.example/macros/s/abc/exec' });
  assert.equal(s.props.WEB_APP_URL, 'https://script.google.com/macros/s/abc_-1/exec');
  s.stKeepSignedIn_();
  assert.equal(s.calls.length, 0);
});

test('script: SmartThings sign-in needs the one-time code, and renews itself', () => {
  const s = script();
  Object.assign(s.props, { ST_CLIENT_ID: 'id', ST_CLIENT_SECRET: 'sec', WEB_APP_URL: 'https://script.google.com/macros/s/a/exec', ST_STATE: 'good:' + (Date.now() + 60000) });
  assert.match(s.stFinishSignIn_({ state: 'bad', code: 'x' }).html, /expired/);
  assert.equal(s.calls.length, 0);
  let n = 0;
  s.reply = (url) => {
    if (/oauth\/token/.test(url)) { n += 1; return { code: 200, body: { access_token: 'a' + n, refresh_token: 'r' + n, expires_in: 86400 } }; }
    if (/\/rooms$/.test(url)) return { code: 200, body: { items: [{ roomId: 'r1', name: 'Den' }] } };
    if (/\/locations$/.test(url)) return { code: 200, body: { items: [{ locationId: 'l1' }] } };
    if (/\/scenes$/.test(url)) return { code: 200, body: { items: [{ sceneId: 's', sceneName: 'Night' }] } };
    return { code: 200, body: { items: [{ deviceId: 'd', label: 'Lamp', roomId: 'r1', components: [] }] } };
  };
  assert.match(s.stFinishSignIn_({ state: 'good', code: 'x' }).html, /connected/);
  assert.match(s.stFinishSignIn_({ state: 'good', code: 'x' }).html, /expired/, 'works once');
  const home = s.apiHomeDevices_({});
  assert.equal(home.state, 'ok');
  assert.equal(home.devices[0].room, 'Den');
  const before = s.calls.length;
  s.apiHomeDevices_({});
  assert.equal(s.calls.length, before, 'shared for a few seconds');
  s.stKeepSignedIn_();
  assert.equal(s.props.ST_REFRESH, 'r2', 'the new single-use token replaced the old one');
  assert.ok(!JSON.stringify(home).includes('a1'), 'no token reaches the app');
  s.reply = () => ({ code: 401, body: {} });
  assert.equal(s.apiHomeDevices_({ fresh: true }).state, 'signed_out');
});

test('script: photos only take JPEGs and proper ids, and a retry adds one file', () => {
  const s = script();
  const files = [];
  const folder = { getId: () => 'F', isTrashed: () => false, getFilesByName: (n) => { const l = files.filter((f) => f.name === n); return { hasNext: () => l.length > 0, next: () => { const f = l.shift(); return { isTrashed: () => !!f.gone, setTrashed: () => { f.gone = true; }, getBlob: () => ({ getBytes: () => Buffer.from(Uint8Array.from(f.b)) }) }; } }; }, createFile: (b) => files.push(b) };
  s.DriveApp = { getFolderById: () => folder, createFolder: () => folder };
  const jpg = Buffer.from([0xFF, 0xD8, 0xFF, 1, 2]).toString('base64');
  s.apiPhotoAdd_({ id: 'pho_abcdefghij', data: jpg });
  s.apiPhotoAdd_({ id: 'pho_abcdefghij', data: jpg });
  assert.equal(files.length, 1);
  assert.equal(s.apiPhotoGet_({ id: 'pho_abcdefghij' }).data, jpg);
  assert.throws(() => s.apiPhotoAdd_({ id: '../secret', data: jpg }));
  assert.throws(() => s.apiPhotoAdd_({ id: 'pho_abcdefghik', data: Buffer.from('<html>').toString('base64') }));
  s.apiPhotoDelete_({ id: 'pho_abcdefghij' });
  assert.throws(() => s.apiPhotoGet_({ id: 'pho_abcdefghij' }));
});
