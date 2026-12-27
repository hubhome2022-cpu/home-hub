// Tests for calendars and weather: apps-script/Calendar.gs against a stand-in Google Calendar,
// and the app's own copy (app/js/calendar.js, app/js/weather.js).
// Run: node tests/calendar_test.mjs
process.env.TZ = 'America/Chicago';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

/* ---------- Calendar.gs ---------- */

function google(options) {
  const opts = options || {};
  const cals = {};
  let n = 0;
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function calendar(id) {
    const list = [];
    function event(title, a, b, o, allDay, rule) {
      const master = { uid: 'g' + (++n), title, a, b, allDay, rule, location: (o && o.location) || '', notes: (o && o.description) || '', tags: {}, skip: {}, guests: 0 };
      const view = (at) => {
        const len = master.b - master.a;
        const start = at || master.a;
        return {
          getId: () => master.uid, getTitle: () => master.title, setTitle: (t) => { master.title = t; },
          getLocation: () => master.location, setLocation: (t) => { master.location = t; },
          getDescription: () => master.notes, setDescription: (t) => { master.notes = t; },
          isAllDayEvent: () => master.allDay, isRecurringEvent: () => !!master.rule,
          getStartTime: () => start, getEndTime: () => new Date(start.getTime() + len),
          getAllDayStartDate: () => start, getAllDayEndDate: () => new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.round(len / 864e5)),
          getGuestList: () => Array(master.guests).fill({}),
          getTag: (k) => master.tags[k] || null, setTag: (k, v) => { master.tags[k] = v; },
          setTime: (x, y) => { master.a = x; master.b = y; master.allDay = false; },
          setAllDayDates: (x, y) => { master.a = x; master.b = y; master.allDay = true; },
          deleteEvent: () => { if (master.rule) master.skip[+start] = true; else list.splice(list.indexOf(master), 1); },
          getEventSeries: () => ({ setTitle: (t) => { master.title = t; }, setLocation: (t) => { master.location = t; }, setDescription: (t) => { master.notes = t; },
            setRecurrence: (r) => { master.rule = r; }, deleteEventSeries: () => list.splice(list.indexOf(master), 1) })
        };
      };
      master.view = view;
      list.push(master);
      return view();
    }
    return {
      list, getName: () => opts.name || id,
      createEvent: (t, a, b, o) => event(t, a, b, o, false), createAllDayEvent: (t, a, b, o) => event(t, a, b, o, true),
      createEventSeries: (t, a, b, r, o) => event(t, a, b, o, false, r), createAllDayEventSeries: (t, a, r, o) => event(t, a, new Date(+a + 864e5), o, true, r),
      getEventById: (uid) => { const m = list.find((x) => x.uid === uid); return m ? m.view() : null; },
      getEvents: (from, to) => {
        if (opts.broken === id) throw new Error('Service error: Calendar');
        const out = [];
        list.forEach((m) => {
          for (let i = 0; i < (m.rule ? 60 : 1); i++) {
            const at = new Date(m.a); at.setDate(at.getDate() + i * 7); // the stand-in only repeats weekly
            const end = new Date(+at + (m.b - m.a));
            if (!m.skip[+at] && at < to && end > from) out.push(m.view(at));
          }
        });
        return out;
      }
    };
  }
  ['jeremy@x', 'allison@x', 'family@x', 'holidays@x'].forEach((id) => { cals[id] = calendar(id); });
  const rule = { interval() { return rule; }, until(d) { rule.end = d; return rule; }, onlyOnWeekdays() { return rule; } };
  const api = {
    getCalendarById: (id) => { if (opts.noPermission) throw new Error('You do not have permission to call CalendarApp.getCalendarById. Required permissions: calendar'); return id === opts.unshared ? null : cals[id] || null; },
    subscribeToCalendar: () => { throw new Error('Calendar not found'); },
    Weekday: {}, newRecurrence: () => ({ addDailyRule: () => rule, addWeeklyRule: () => rule, addMonthlyRule: () => rule, addYearlyRule: () => rule })
  };
  const box = {
    console: { warn() {}, error() {} }, Date, CalendarApp: api,
    apiError_: (code, message) => Object.assign(new Error(message), { code }), withLock_: (fn) => fn(),
    allRows_: () => [{ id: 'mem_a', name: 'Allison', sort_order: 2, calendar_id: 'allison@x' }, { id: 'mem_j', name: 'Jeremy', sort_order: 1, calendar_id: 'jeremy@x' }, { id: 'mem_x', name: 'Old', active: false, calendar_id: 'x@x' }],
    readSettings_: () => ({ family_calendar_id: 'family@x', extra_calendar_ids: 'holidays@x' })
  };
  vm.createContext(box);
  vm.runInContext(fs.readFileSync(new URL('../apps-script/Calendar.gs', import.meta.url), 'utf8'), box);
  return { box, cals, ymd };
}

const base = { source: 'mem_j', title: 'Dentist', all_day: false, start: '2026-10-17T14:00:00.000Z', end: '2026-10-17T15:00:00.000Z', location: '', notes: '', repeat: 'none', repeat_until: '' };
const ev = (x) => Object.assign({}, base, x);
const list = (g) => JSON.parse(JSON.stringify(g.box.apiCalendarList_({ from: '2026-10-01', to: '2026-12-01' })));
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };

test('Calendar.gs lists every calendar in order, and reads events plainly', () => {
  const g = google();
  g.cals['family@x'].createAllDayEvent('Trip', new Date(2026, 9, 20), new Date(2026, 9, 23), { description: '<p>Pack &amp; go</p><b>Early</b>' });
  const r = list(g);
  assert.deepEqual(r.sources.map((s) => [s.key, s.kind, s.state]), [['mem_j', 'member', 'ok'], ['mem_a', 'member', 'ok'], ['family', 'family', 'ok'], ['extra1', 'extra', 'ok']]);
  assert.deepEqual([r.events[0].start, r.events[0].end, r.events[0].notes], ['2026-10-20', '2026-10-23', 'Pack & go\nEarly']);
});

test('Calendar.gs: one calendar failing leaves the others alone', () => {
  assert.deepEqual(list(google({ broken: 'allison@x' })).sources.map((s) => s.state), ['ok', 'error', 'ok', 'ok']);
  assert.deepEqual(list(google({ unshared: 'family@x' })).sources.map((s) => s.state), ['ok', 'ok', 'not_shared', 'ok']);
  assert.equal(code(() => google({ noPermission: true }).box.apiCalendarList_({ from: '2026-10-01', to: '2026-10-02' })), 'needs_permission');
});

test('Calendar.gs: sending the same new event twice adds it once', () => {
  const g = google();
  const a = g.box.apiCalendarUpsert_({ event: ev(), hub_id: 'evt_abc123' });
  const b = g.box.apiCalendarUpsert_({ event: ev(), hub_id: 'evt_abc123' });
  assert.equal(a.uid, b.uid);
  assert.equal(list(g).events.length, 1);
});

test('Calendar.gs: edits touch only what changed, even before the app knows Google\'s id', () => {
  const g = google();
  g.box.apiCalendarUpsert_({ event: ev({ notes: 'Bring card' }), hub_id: 'evt_abc123' });
  g.box.apiCalendarUpsert_({ event: ev({ title: 'Dentist (moved)', start: '2026-10-18T14:00:00.000Z', end: '2026-10-18T15:00:00.000Z', notes: 'ignored' }),
    was: { source: 'mem_j', uid: '', hub_id: 'evt_abc123', start: base.start, all_day: false }, changed: ['title', 'time'] });
  const e = list(g).events[0];
  assert.deepEqual([e.title, e.start, e.notes], ['Dentist (moved)', '2026-10-18T14:00:00.000Z', 'Bring card']);
});

test('Calendar.gs: moving calendars makes one copy; repeating and guest events are refused', () => {
  const g = google();
  const uid = g.box.apiCalendarUpsert_({ event: ev(), hub_id: 'evt_abc123' }).uid;
  const move = { event: ev({ source: 'family' }), hub_id: 'evt_move01', was: { source: 'mem_j', uid, start: base.start, all_day: false } };
  g.box.apiCalendarUpsert_(move);
  g.box.apiCalendarUpsert_(move); // retried after a dropped answer
  assert.deepEqual(list(g).events.map((e) => e.source), ['family']);
  const again = g.box.apiCalendarUpsert_({ event: ev(), hub_id: 'evt_guest1' }).uid;
  g.cals['jeremy@x'].list[0].guests = 2;
  assert.equal(code(() => g.box.apiCalendarUpsert_({ event: ev({ source: 'family' }), hub_id: 'evt_move02', was: { source: 'mem_j', uid: again, start: base.start } })), 'cant_move');
});

test('Calendar.gs: series: change every one, drop one, drop all', () => {
  const g = google();
  const uid = g.box.apiCalendarUpsert_({ event: ev({ repeat: 'weekly' }), hub_id: 'evt_series' }).uid;
  const was = { source: 'mem_j', uid, start: '2026-10-24T14:00:00.000Z', all_day: false };
  const before = list(g).events.length;
  g.box.apiCalendarUpsert_({ event: ev({ title: 'Checkup' }), was, changed: ['title'], scope: 'all' });
  assert.ok(list(g).events.every((e) => e.title === 'Checkup' && e.repeats));
  assert.equal(code(() => g.box.apiCalendarUpsert_({ event: ev(), was, changed: ['time'], scope: 'all' })), 'bad_value');
  g.box.apiCalendarDelete_({ was, scope: 'one' });
  assert.equal(list(g).events.length, before - 1);
  assert.ok(!list(g).events.some((e) => e.start === was.start));
  g.box.apiCalendarDelete_({ was: Object.assign({}, was, { start: '2026-10-17T14:00:00.000Z' }), scope: 'all' });
  assert.equal(list(g).events.length, 0);
});

test('Calendar.gs: deleting something already gone is fine; bad input is refused', () => {
  const g = google();
  assert.equal(g.box.apiCalendarDelete_({ was: { source: 'mem_j', uid: 'nope', start: base.start } }).deleted, true);
  assert.equal(code(() => g.box.apiCalendarUpsert_({ event: ev({ title: ' ' }) })), 'bad_value');
  assert.equal(code(() => g.box.apiCalendarUpsert_({ event: ev({ end: '2026-10-17T13:00:00.000Z' }) })), 'bad_value');
  assert.equal(code(() => g.box.apiCalendarUpsert_({ event: ev({ source: 'extra1' }) })), 'read_only');
  assert.equal(code(() => g.box.apiCalendarUpsert_({ event: ev({ source: 'mem_zz' }) })), 'unknown_calendar');
});

/* ---------- The app's copy ---------- */

globalThis.window = globalThis; // no IndexedDB in Node, so the store keeps everything in memory
globalThis.document = { addEventListener() {}, hidden: false };
globalThis.addEventListener = () => {};
const store = await import('../app/js/store.js');
const C = await import('../app/js/calendar.js');
const W = await import('../app/js/weather.js');
const { ymdOf, addDays } = await import('../app/js/meals.js');
const T = ymdOf(new Date());
const iso = (day, h, m) => new Date(day + 'T' + String(h).padStart(2, '0') + ':' + String(m || 0).padStart(2, '0') + ':00').toISOString();
const srcs = [{ key: 'mem_j', kind: 'member', member: 'mem_j', name: 'Jeremy', state: 'ok' }, { key: 'mem_a', kind: 'member', member: 'mem_a', name: 'Allison', state: 'ok' }, { key: 'family', kind: 'family', name: 'Family', state: 'ok' }];
const e1 = (x) => Object.assign({ uid: 'u1', source: 'mem_j', title: 'Dentist', all_day: false, start: iso(T, 9), end: iso(T, 10), location: '', notes: '', repeats: false, guests: 0 }, x);
let answer;
async function fresh(events, sources) {
  await store.initStore('test');
  await store.ackOutbox(store.pendingOutbox().map((e) => e.seq));
  answer = { sources: sources || srcs, events: events };
  C.initCalendar(async () => { if (answer instanceof Error) throw answer; return JSON.parse(JSON.stringify(answer)); });
  await C.refreshCalendar(true);
}
const titles = (day) => C.eventsOn(day).map((e) => e.title);
const plain = (x) => Object.assign({ source: 'mem_j', title: 'New', all_day: false, start: iso(T, 12), end: iso(T, 13), location: '', notes: '', repeat: 'none', repeat_until: '' }, x);

test('one event on two calendars shows once, with both people', async () => {
  await fresh([e1(), e1({ source: 'mem_a' })]);
  assert.deepEqual(C.eventsOn(T).map((e) => e.on), [['mem_j', 'mem_a']]);
  assert.deepEqual(C.eventsBetween(T, addDays(T, 1), { mem_j: true }).map((e) => e.on), [['mem_a']]);
});

test('all-day and past-midnight events cover the right days', async () => {
  const d = (n) => addDays(T, n);
  await fresh([e1({ uid: 'trip', title: 'Trip', all_day: true, start: d(1), end: d(3) }), e1({ uid: 'late', title: 'Late', start: iso(T, 22), end: iso(d(1), 2) }), e1({ uid: 'mid', title: 'Midnight', start: iso(T, 20), end: iso(d(1), 0) })]);
  assert.deepEqual([0, 1, 2, 3].map((n) => titles(d(n))), [['Midnight', 'Late'], ['Trip', 'Late'], ['Trip'], []]);
  assert.equal(C.timeOn(C.eventsOn(d(1))[1], d(1)), 'to 2 AM');
});

test('a new event shows before it is sent, survives being confirmed, and never doubles', async () => {
  await fresh([e1()]);
  C.saveEvent(plain(), null, 'one', 'mem_j');
  assert.deepEqual(titles(T), ['Dentist', 'New']);
  const mine = C.eventsOn(T)[1];
  C.saveEvent(plain({ title: 'Newer' }), mine, 'one', 'mem_j'); // changed again while offline
  assert.deepEqual(titles(T), ['Dentist', 'Newer']);
  const queue = store.pendingOutbox();
  assert.equal(queue[1].payload.was.hub_id, queue[0].payload.hub_id);
  await C.applyCalendarResult(queue[0], { uid: 'g9' });
  assert.deepEqual(titles(T), ['Dentist', 'Newer']);
  await store.ackOutbox([queue[0].seq]);
  await C.applyCalendarResult(queue[1], { uid: 'g9' });
  await store.ackOutbox([queue[1].seq]);
  assert.deepEqual(titles(T), ['Dentist', 'Newer']);
  answer.events = [e1(), e1({ uid: 'g9', title: 'Newer', start: iso(T, 12), end: iso(T, 13) })];
  await C.refreshCalendar(false); // a write asks for a fresh read straight away
  assert.deepEqual(C.eventsOn(T).map((e) => [e.title, e.uid]), [['Dentist', 'u1'], ['Newer', 'g9']]);
});

test('a queued change that can\'t be read is skipped, and the rest still show', async () => {
  await fresh([e1()]);
  [{ event: { source: 'mem_j' } }, { event: plain({ start: '', repeat: 'weekly' }) }, {}, { event: plain(), scope: 'all' }].forEach((p) => store.queueCall('calendar.upsert', p, 'mem_j'));
  store.queueCall('calendar.delete', {}, 'mem_j');
  assert.deepEqual(titles(T), ['Dentist']);
  C.saveEvent(plain(), null, 'one', 'mem_j');
  assert.deepEqual(titles(T), ['Dentist', 'New']);
});

test('saving with nothing changed sends nothing', async () => {
  await fresh([e1()]);
  assert.equal(C.saveEvent(plain({ title: 'Dentist', start: iso(T, 9), end: iso(T, 10) }), C.eventsOn(T)[0], 'one', 'mem_j'), false);
  assert.equal(store.pendingOutbox().length, 0);
});

test('a calendar Google can\'t read keeps its last events; an old script says so', async () => {
  await fresh([e1(), e1({ uid: 'u2', source: 'mem_a', title: 'Yoga' })]);
  answer = { sources: srcs.map((s) => (s.key === 'mem_a' ? Object.assign({}, s, { state: 'error' }) : s)), events: [] };
  await C.refreshCalendar(true);
  assert.deepEqual(titles(T), ['Yoga']);
  answer = Object.assign(new Error('?'), { code: 'unknown_action' });
  await C.refreshCalendar(true);
  assert.equal(C.calendarState().problem, 'needs_update');
  assert.deepEqual(titles(T), ['Yoga']);
});

test('repeats: weekdays skip weekends, the 31st skips short months, "until" stops, clock time holds across DST', () => {
  const first = e1({ start: iso('2026-10-30', 9), end: iso('2026-10-30', 10) }); // a Friday; DST ends Nov 1
  const days = (r, until, f) => C.repeatOut(f || first, r, until).map((e) => C.startDay(e));
  assert.deepEqual(days('weekdays', '2026-11-04'), ['2026-10-30', '2026-11-02', '2026-11-03', '2026-11-04']);
  assert.equal(new Date(C.repeatOut(first, 'weekly', '2026-11-06')[1].start).getHours(), 9);
  assert.deepEqual(days('monthly', '2027-03-31', e1({ start: iso('2026-12-31', 9), end: iso('2026-12-31', 10) })), ['2026-12-31', '2027-01-31', '2027-03-31']);
});

test('overlapping events sit side by side; later ones get the full width', () => {
  const boxes = C.layoutDay([e1({ uid: 'a', start: iso(T, 9), end: iso(T, 11) }), e1({ uid: 'b', start: iso(T, 10), end: iso(T, 12) }), e1({ uid: 'c', start: iso(T, 13), end: iso(T, 14) })], T);
  assert.deepEqual(boxes.map((b) => [b.top, b.height, b.col, b.cols]), [[540, 120, 0, 2], [600, 120, 1, 2], [780, 60, 0, 1]]);
});

test('weather reads the forecast, and hides a stale "now"', async () => {
  await store.initStore('test');
  const day = [0, 1, 2].map((n) => addDays(T, n));
  const f = W.readForecast({ current: { temperature_2m: 40.6, weather_code: 61, is_day: 1 }, daily: { time: day, weather_code: [61, 0, 73], temperature_2m_max: [45.2, 40, 30], temperature_2m_min: [31, 28, 20], sunrise: day.map((d) => d + 'T07:18'), sunset: day.map((d) => d + 'T16:32') } });
  await store.applyServer({ settings: [{ key: 'latitude', value: '41.88' }, { key: 'longitude', value: '-87.63' }] }, false);
  await store.setMeta('weather', Object.assign({ at: new Date().toISOString(), lat: 41.88, lon: -87.63 }, f));
  const w = W.weather(new Date());
  assert.deepEqual([w.now.temp, w.now.sky, w.today.hi, w.next.map((d) => d.sky)], [41, 'Rain', 45, ['Sunny', 'Snow']]);
  await store.setMeta('weather', Object.assign({ at: new Date(Date.now() - 4 * 3600e3).toISOString(), lat: 41.88, lon: -87.63 }, f));
  assert.equal(W.weather(new Date()).now, null);
});
