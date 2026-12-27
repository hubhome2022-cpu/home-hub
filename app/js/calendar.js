// The family's Google calendars on this device.
//
// Google Calendar holds the real events. This keeps a copy of the weeks around today so
// the calendar opens instantly and works offline, and lays this device's unsent changes
// on top, so a new event shows up the moment it's saved.
//
// An event: { uid, hub_id, source, title, all_day, start, end, location, notes, repeats, guests }
//   source   which calendar: a member id, 'family', 'extra1'…
//   start    ISO time, or a plain date for all-day events; `end` is the day after the last one
//   hub_id   our own id for an event created here, until Google's uid arrives

import * as store from './store.js';
import { ymdOf, dateOf, addDays } from './meals.js';

const META = 'calendar';
const BACK_DAYS = 45;
const AHEAD_DAYS = 150;
const REFRESH_MS = 5 * 60000;

let call = null;
let problem = '';       // why the last read failed: '' | 'offline' | 'needs_update' | 'needs_permission' | 'error'
let lastTry = 0;
let stale = false;      // something changed: read again at the next chance
let writes = 0;         // answers that arrived, to spot a read that a write overtook
const extras = {};      // 'from|to' -> { from, to, events }: months outside the saved window (memory only)
const loading = {};

export function initCalendar(apiCall) { call = apiCall; }

function saved() { return store.getMeta(META) || null; }

/* ---------- Where things stand ---------- */

/** The calendars, in order: [{ key, kind: 'member'|'family'|'extra', member, name, state, color, chip }]. */
export function sources() {
  const s = saved();
  if (!s) return [];
  let extra = 0;
  return s.sources.map((x) => {
    const m = x.member ? store.row('Members', x.member) : null;
    const colors = m ? [m.color || '#5E625F', m.chip_color || '#E6E2DC']
      : x.kind === 'family' ? ['#2F6B4F', '#DDEBE2'] : EXTRA_COLORS[extra++ % EXTRA_COLORS.length];
    return Object.assign({}, x, { name: m ? m.name : x.name, color: colors[0], chip: colors[1] });
  });
}
const EXTRA_COLORS = [['#8A6516', '#F0E4C8'], ['#5E4A91', '#E3DDF0'], ['#2A6B75', '#D6E8EA']];

export function editableSources() { return sources().filter((s) => s.kind !== 'extra' && s.state !== 'not_shared'); }

/** What the calendar screens should say about themselves. */
export function calendarState() {
  const s = saved();
  return { ready: !!s && s.sources.length > 0, empty: !!s && !s.sources.length, problem: problem, fetchedAt: s ? s.fetched_at : '' };
}

/** Is this stretch of days on the device? */
export function covered(from, to) {
  const s = saved();
  const has = (r) => r.from <= from && r.to >= to;
  return !!s && (has(s) || Object.keys(extras).some((k) => has(extras[k])));
}

/* ---------- Reading from Google ---------- */

/** Runs after each sync: reads the calendars every few minutes, and right after a change. */
export async function refreshCalendar(force) {
  if (!call) return;
  if (!force && !stale && Date.now() - lastTry < REFRESH_MS) return;
  const today = ymdOf(new Date());
  const from = addDays(today, -BACK_DAYS);
  const to = addDays(today, AHEAD_DAYS);
  lastTry = Date.now();
  stale = false;
  const before = writes;
  try {
    const res = await call('calendar.list', { from: from, to: to });
    problem = '';
    if (before !== writes) { stale = true; return; } // a change landed meanwhile; this answer may predate it
    Object.keys(extras).forEach((k) => delete extras[k]);
    await store.setShared(META, { from: from, to: to, fetched_at: new Date().toISOString(), sources: res.sources, events: keepIds(res, saved()) });
  } catch (err) {
    problem = why(err);
    store.touch();
  }
}

/** Reads days outside the saved window (someone flipped to next summer). */
export async function ensureRange(from, to) {
  const key = from + '|' + to;
  if (!call || !saved() || covered(from, to) || loading[key]) return;
  loading[key] = true;
  const before = writes;
  try {
    const res = await call('calendar.list', { from: from, to: to });
    problem = '';
    if (before === writes) extras[key] = { from: from, to: to, events: keepIds(res, null) };
  } catch (err) {
    problem = why(err);
  }
  delete loading[key];
  store.touch();
}

function why(err) {
  if (err.code === 'unknown_action') return 'needs_update';
  if (err.code === 'needs_permission') return 'needs_permission';
  if (err.code === 'offline' || err.code === 'busy') return 'offline';
  console.warn(err);
  return 'error';
}

/** Keeps our own ids on events that have them, and the last copy of a calendar Google couldn't read just now. */
function keepIds(res, old) {
  if (!old) return res.events;
  const ours = {};
  old.events.forEach((e) => { if (e.hub_id && e.uid) ours[e.source + '|' + e.uid] = e.hub_id; });
  const failed = {};
  res.sources.forEach((s) => { if (s.state === 'error') failed[s.key] = true; });
  return res.events
    .map((e) => { const id = ours[e.source + '|' + e.uid]; return id ? Object.assign({}, e, { hub_id: id }) : e; })
    .concat(old.events.filter((e) => failed[e.source]));
}

/* ---------- Changing events ---------- */

/** How a change points at an event. */
function refOf(e) { return { source: e.source, uid: e.uid || '', hub_id: e.hub_id || '', start: e.start, all_day: !!e.all_day }; }

function newHubId() {
  let s = 'evt_';
  for (let i = 0; i < 12; i++) s += 'abcdefghijkmnpqrstuvwxyz23456789'.charAt(Math.floor(Math.random() * 32));
  return s;
}

/**
 * Saves a new event, or changes one.
 *   event: every field as it should be now; was: the event as it was (null for a new one)
 *   scope: 'one' or 'all' of a repeating series
 */
export function saveEvent(event, was, scope, member) {
  const e = {};
  ['source', 'title', 'all_day', 'start', 'end', 'location', 'notes', 'repeat', 'repeat_until'].forEach((k) => { e[k] = event[k] === undefined ? '' : event[k]; });
  e.repeat = e.repeat || 'none';
  const payload = { event: e, scope: scope || 'one' };
  if (was) {
    payload.was = refOf(was);
    payload.changed = changedParts(e, was);
    if (!payload.changed.length && was.source === e.source) return false;
  }
  if (!was || was.source !== e.source) payload.hub_id = newHubId();
  store.queueCall('calendar.upsert', payload, member);
  return true;
}

export function changedParts(e, was) {
  const out = [];
  if (e.title !== was.title) out.push('title');
  if (!!e.all_day !== !!was.all_day || e.start !== was.start || e.end !== was.end) out.push('time');
  if (e.location !== (was.location || '')) out.push('location');
  if (e.notes !== (was.notes || '')) out.push('notes');
  if (!was.repeats && e.repeat !== 'none') out.push('repeat');
  return out;
}

export function deleteEvent(was, scope, member) {
  store.queueCall('calendar.delete', { was: refOf(was), scope: scope || 'one' }, member);
}

function pointsAt(ref, e, all) {
  if (ref.source !== e.source) return false;
  if (!(ref.uid && ref.uid === e.uid) && !(ref.hub_id && ref.hub_id === e.hub_id)) return false;
  return all || ref.start === e.start;
}

/** The list of events after one change. Used for unsent changes and again when Google confirms them. */
export function applyOp(events, action, p, uid) {
  if (!readable(action, p)) return events; // never let one bad entry stop the app; the hub refuses it when it's sent
  const all = p.scope === 'all';
  if (action === 'calendar.delete') return events.filter((e) => !pointsAt(p.was, e, all));
  const next = p.event;
  if (all) {
    const patch = {};
    ['title', 'location', 'notes'].forEach((k) => { if (p.changed.indexOf(k) !== -1) patch[k] = next[k]; });
    return events.map((e) => (pointsAt(p.was, e, true) ? Object.assign({}, e, patch) : e));
  }
  let old = null;
  const rest = events.filter((e) => {
    if (p.was && pointsAt(p.was, e, false)) { old = e; return false; }
    return !(p.hub_id && e.hub_id === p.hub_id);
  });
  const moved = p.was && p.was.source !== next.source;
  const made = {
    uid: uid || (moved || !p.was ? '' : p.was.uid || (old && old.uid) || ''), hub_id: p.hub_id || (p.was ? p.was.hub_id : ''),
    source: next.source, title: next.title, all_day: !!next.all_day, start: next.start, end: next.end,
    location: next.location, notes: next.notes, repeats: next.repeat !== 'none' || !!(old && old.repeats), guests: old ? old.guests : 0
  };
  return rest.concat(next.repeat === 'none' ? [made] : repeatOut(made, next.repeat, next.repeat_until));
}

function readable(action, p) {
  if (!p) return false;
  if (action === 'calendar.delete') return !!p.was;
  if (!p.event) return false;
  if (p.scope === 'all') return !!p.was && Array.isArray(p.changed);
  return !isNaN(new Date(p.event.start)) && !isNaN(new Date(p.event.end));
}

/** The first dates of a repeating event, so they show before Google works out the rest. */
export function repeatOut(first, repeat, until) {
  const out = [];
  const span = first.all_day ? 0 : new Date(first.end) - new Date(first.start);
  const days = first.all_day ? Math.round((dateOf(first.end) - dateOf(first.start)) / 864e5) : 0;
  const base = first.all_day ? dateOf(first.start) : new Date(first.start);
  const last = until && until < addDays(ymdOf(base), 366) ? until : addDays(ymdOf(base), 366);
  for (let i = 0; i < 400; i++) {
    const d = new Date(base);
    if (repeat === 'daily' || repeat === 'weekdays') d.setDate(d.getDate() + i);
    else if (repeat === 'weekly') d.setDate(d.getDate() + i * 7);
    else if (repeat === 'biweekly') d.setDate(d.getDate() + i * 14);
    else if (repeat === 'monthly') d.setMonth(d.getMonth() + i);
    else d.setFullYear(d.getFullYear() + i);
    if (ymdOf(d) > last) break;
    if ((repeat === 'monthly' || repeat === 'yearly') && d.getDate() !== base.getDate()) continue; // no 31st this month
    if (repeat === 'weekdays' && (d.getDay() === 0 || d.getDay() === 6)) continue;
    out.push(Object.assign({}, first, first.all_day
      ? { start: ymdOf(d), end: addDays(ymdOf(d), days) }
      : { start: d.toISOString(), end: new Date(d.getTime() + span).toISOString() }));
  }
  return out;
}

/** Google confirmed a change: make it part of the saved copy, then read the calendars again. */
export async function applyCalendarResult(entry, res) {
  writes += 1;
  stale = true;
  const s = saved();
  if (!s) return;
  const events = applyOp(s.events, entry.action, entry.payload, res && res.uid);
  await store.setShared(META, Object.assign({}, s, { events: events }));
}

/* ---------- Reading for the screens ---------- */

function current() {
  const s = saved();
  if (!s) return [];
  let list = s.events;
  Object.keys(extras).forEach((k) => {
    list = list.concat(extras[k].events.filter((e) => { const day = startDay(e); return day < s.from || day >= s.to; }));
  });
  store.pendingOutbox().forEach((e) => {
    if (e.kind === 'call' && /^calendar\./.test(e.action)) list = applyOp(list, e.action, e.payload, '');
  });
  return list;
}

export function startDay(e) { return e.all_day ? e.start : ymdOf(new Date(e.start)); }

/** The last day an event touches. Ending at midnight doesn't count as the next day. */
export function lastDay(e) {
  if (e.all_day) return addDays(e.end, -1);
  const end = new Date(e.end);
  return e.end > e.start ? ymdOf(new Date(end.getTime() - 1)) : ymdOf(end);
}

/**
 * Events touching the days `from` up to (not including) `to`, in order: all-day first, then by time.
 * The same event on two people's calendars comes back once, with both in `on`.
 * hidden: { sourceKey: true } leaves calendars out.
 */
export function eventsBetween(from, to, hidden) {
  const order = {};
  sources().forEach((s, i) => { order[s.key] = i; });
  const byKey = {};
  const out = [];
  current().forEach((e) => {
    if (order[e.source] === undefined || (hidden && hidden[e.source])) return;
    if (startDay(e) >= to || lastDay(e) < from) return;
    const key = (e.uid || e.hub_id) + '|' + e.start;
    const twin = byKey[key];
    if (twin) {
      if (twin.on.indexOf(e.source) === -1) twin.on.push(e.source);
      twin.on.sort((a, b) => order[a] - order[b]);
      return;
    }
    byKey[key] = Object.assign({}, e, { key: key, on: [e.source] });
    out.push(byKey[key]);
  });
  const extra = {};
  sources().forEach((s) => { extra[s.key] = s.kind === 'extra' ? 1 : 0; });
  return out.sort((a, b) => (b.all_day - a.all_day) || (a.all_day ? extra[a.source] - extra[b.source] : 0) ||
    String(a.start).localeCompare(String(b.start)) || String(a.title).localeCompare(String(b.title)));
}

export function touchesDay(e, day) { return startDay(e) <= day && lastDay(e) >= day; }

export function eventsOn(day, hidden) { return eventsBetween(day, addDays(day, 1), hidden); }

/** Not over yet at `now`. */
export function isAhead(e, now) { return e.all_day ? e.end > ymdOf(now) : new Date(e.end) > now; }

/** "9 AM", "1:30 PM" */
export function clock(d) {
  const h = d.getHours();
  const m = d.getMinutes();
  return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM');
}

/** The time to show beside an event on a given day; '' when it fills the day. */
export function timeOn(e, day) {
  if (e.all_day) return '';
  if (startDay(e) === day) return clock(new Date(e.start));
  return lastDay(e) === day ? 'to ' + clock(new Date(e.end)) : '';
}

/* ---------- Side by side in the day view ---------- */

/** Places timed events in columns so overlaps sit next to each other: [{ event, top, height, col, cols }] in minutes. */
export function layoutDay(events, day) {
  const at = (iso) => {
    const d = new Date(iso);
    const k = ymdOf(d);
    return k < day ? 0 : k > day ? 1440 : d.getHours() * 60 + d.getMinutes();
  };
  const boxes = events.filter((e) => !e.all_day).map((e) => {
    const top = Math.min(at(e.start), 1440 - 30);
    const end = lastDay(e) > day ? 1440 : at(e.end) || 1440;
    return { event: e, top: top, height: Math.max(30, end - top) };
  }).sort((a, b) => a.top - b.top || b.height - a.height);
  let group = [];
  let groupEnd = -1;
  const close = () => { const n = group.reduce((x, b) => Math.max(x, b.col + 1), 0); group.forEach((b) => { b.cols = n; }); };
  boxes.forEach((b) => {
    if (b.top >= groupEnd) { close(); group = []; groupEnd = -1; }
    let col = 0;
    while (group.some((g) => g.col === col && g.top + g.height > b.top)) col += 1;
    b.col = col;
    group.push(b);
    groupEnd = Math.max(groupEnd, b.top + b.height);
  });
  close();
  return boxes;
}
