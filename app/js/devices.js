// The rules behind Devices. SmartThings is reached only through the Sheet's script, which keeps
// the sign-in; this side sees names and on/off states. Shortcut tiles just open another app.
// Commands go straight out and are never queued: a light shouldn't come on hours later.
import * as store from './store.js';

const META = 'home';
const HOLD_MS = 8000; // how long a tap's result is trusted over an older reading
let api = null;
let busy = null;
const held = new Map(); // device id -> { patch, until }

export const KINDS = {
  light: 'Light', switch: 'Switch', plug: 'Plug', lock: 'Lock', thermostat: 'Thermostat', tv: 'TV', fridge: 'Fridge', washer: 'Washer',
  dryer: 'Dryer', dishwasher: 'Dishwasher', garage: 'Garage door', camera: 'Camera', contact: 'Door or window', motion: 'Motion', leak: 'Leak sensor', temperature: 'Temperature', other: 'Device'
};
export const SHORTCUT_ICONS = [['thermostat', 'Thermostat'], ['camera', 'Camera'], ['light', 'Lights'], ['lock', 'Lock'], ['tv', 'TV'], ['washer', 'Washer'], ['plug', 'Plug'], ['other', 'Other']];
export const PLACES = [['Google Home', 'https://home.google.com/'], ['SmartThings', 'https://my.smartthings.com/']];

export function initDevices(call) { api = call; }

/** { state, at, message, devices, scenes }. state: '' (not asked yet), ok, off, signed_out, needs_update, offline, error. */
export function home() { return store.getMeta(META) || { state: '', devices: [], scenes: [] }; }

/** Fetches the current states. `fresh` skips the script's few-second memory. */
export function refreshHome(fresh) {
  if (!api) return Promise.resolve();
  if (busy) return busy;
  busy = api('home.devices', { fresh: !!fresh })
    .then((r) => ({ state: r.state, message: r.message || '', at: new Date().toISOString(), devices: r.devices || [], scenes: r.scenes || [] }))
    .catch((e) => {
      const old = home();
      return Object.assign({}, old, { state: e.code === 'unknown_action' ? 'needs_update' : e.code === 'offline' || e.code === 'busy' ? 'offline' : 'error', message: e.message });
    })
    .then((next) => store.setShared(META, next))
    .then(() => { busy = null; }, (e) => { busy = null; throw e; });
  return busy;
}

const rowFor = (id) => store.rows('Devices').find((r) => r.source === 'smartthings' && r.external_id === id);

/** SmartThings devices with this household's names, rooms and hiding applied. */
export function devices(withHidden) {
  const now = Date.now();
  return home().devices.map((d) => {
    const r = rowFor(d.id);
    const h = held.get(d.id);
    return Object.assign({}, d, h && h.until > now ? h.patch : null, { row: r || null, hidden: !!(r && r.hidden),
      name: (r && r.display_name) || d.name, room: (r && r.room) || d.room || 'Other' });
  }).filter((d) => withHidden || !d.hidden)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function byRoom(list) {
  const rooms = new Map();
  list.forEach((d) => { if (!rooms.has(d.room)) rooms.set(d.room, []); rooms.get(d.room).push(d); });
  return Array.from(rooms.keys()).sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b)).map((r) => ({ room: r, devices: rooms.get(r) }));
}

export function shortcuts() {
  return store.rows('Devices').filter((r) => r.source === 'google_shortcut' && !r.hidden && /^https:\/\//.test(r.url || ''))
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || String(a.created_at).localeCompare(String(b.created_at)));
}

export function placeName(url) {
  const known = PLACES.find((p) => url === p[1]);
  if (known) return known[0];
  const m = /^https:\/\/(?:www\.)?([^/:?#]+)/i.exec(url || '');
  return m ? m[1] : 'a link';
}

export function saveOverride(d, fields, who) {
  const row = Object.assign({ source: 'smartthings', external_id: d.id }, fields);
  if (d.row) row.id = d.row.id;
  store.save('Devices', row, who);
}

/* ---------- Commands ---------- */

const PATCH = {
  on: () => ({ on: true }), off: () => ({ on: false }), level: (v) => ({ level: v, on: v > 0 }), color_temp: (v) => ({ color_temp: v }),
  lock: () => ({ lock: 'locked' }), unlock: () => ({ lock: 'unlocked' }), heat: (v) => ({ heat: v }), cool: (v) => ({ cool: v }), mode: (v) => ({ mode: v }),
  open: () => ({ door: 'opening' }), close: () => ({ door: 'closing' })
};

/** Sends one command. The tile changes at once, and changes back if it didn't work. */
export async function command(d, name, value) {
  const before = held.get(d.id);
  const patch = Object.assign({}, before && before.until > Date.now() ? before.patch : null, PATCH[name](value));
  const mine = { patch: patch, until: Date.now() + HOLD_MS };
  held.set(d.id, mine);
  store.touch();
  try {
    await api('home.command', { device_id: d.id, command: name, value: value });
  } catch (e) {
    if (held.get(d.id) === mine) held.delete(d.id);
    store.touch();
    throw e;
  }
  settle();
}

export async function runScene(s) {
  await api('home.command', { scene_id: s.id });
  settle();
}

let settleTimer = 0;
/** Devices take a moment to report back, so read the real state shortly after. */
function settle() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => refreshHome(true).catch(() => {}), 2500);
}

/* ---------- Words ---------- */

export function stateText(d) {
  if (d.online === false) return 'Offline';
  const deg = (v) => Math.round(v) + '°';
  if (d.lock) return d.lock === 'locked' ? 'Locked' : d.lock === 'unlocked' ? 'Unlocked' : 'Check the lock';
  if (d.door) return d.door.charAt(0).toUpperCase() + d.door.slice(1);
  if (d.kind === 'fridge') return [d.fridge !== undefined ? 'Fridge ' + deg(d.fridge) : '', d.freezer !== undefined ? 'Freezer ' + deg(d.freezer) : ''].filter(Boolean).join(' · ') || (d.contact === 'open' ? 'Door open' : 'On');
  if (d.kind === 'thermostat') {
    const set = d.mode === 'cool' ? d.cool : d.mode === 'off' ? undefined : d.heat;
    return [d.temp !== undefined ? deg(d.temp) : '', set !== undefined ? 'set to ' + deg(set) : d.mode === 'off' ? 'off' : ''].filter(Boolean).join(', ') || 'No reading';
  }
  if (d.job) {
    if (d.job === 'run') { const min = d.until ? Math.round((new Date(d.until) - Date.now()) / 60000) : 0; return min > 0 ? min + ' min left' : 'Running'; }
    return d.job === 'pause' ? 'Paused' : 'Not running';
  }
  if (d.contact) return d.contact === 'open' ? 'Open' : 'Closed';
  if (d.water) return d.water === 'wet' ? 'Water detected' : 'Dry';
  if (d.motion) return d.motion === 'active' ? 'Motion now' : 'No motion';
  if (d.on !== undefined) return d.on ? 'On' + (d.level !== undefined ? ' · ' + d.level + '%' : '') : 'Off';
  if (d.temp !== undefined) return deg(d.temp);
  return 'Connected';
}

export const canToggle = (d) => d.online !== false && (d.on !== undefined || !!d.lock || !!d.door);
export const canAdjust = (d) => d.online !== false && (d.level !== undefined || d.color_temp !== undefined || d.heat !== undefined || d.cool !== undefined);
/** Something worth a glance: a leak, an open door, an unlocked lock. */
export const isAlert = (d) => d.water === 'wet' || (!!d.lock && d.lock !== 'locked') || d.door === 'open';

export function summary(list) {
  const lit = list.filter((d) => d.kind === 'light' && d.on).length;
  const bits = [];
  if (list.some((d) => d.kind === 'light')) bits.push(lit === 0 ? 'All lights off' : lit + (lit === 1 ? ' light on' : ' lights on'));
  list.filter((d) => d.lock).forEach((d) => bits.push(d.name + ' ' + stateText(d).toLowerCase()));
  list.filter((d) => d.job === 'run').forEach((d) => bits.push(d.name + ' running'));
  list.filter((d) => d.water === 'wet').forEach((d) => bits.push('water at ' + d.name));
  return bits.slice(0, 4).join(' · ');
}
