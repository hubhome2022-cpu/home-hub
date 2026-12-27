// What's going on in the kitchen on this device: running timers, and how far along
// each recipe is (ticked ingredients, current step, scale). Survives a reload.
import { LS } from './device.js';

const TIMERS = 'hh.timers';
const COOKING = 'hh.cooking';
const DAY = 864e5;

function read(key) {
  try { return JSON.parse(LS.get(key) || 'null'); } catch (e) { return null; }
}

/* ---------- Timers ---------- */
// { id, recipeId, step, name, seconds, endsAt (ms, while running), left (sec, while paused) }

let timers = (read(TIMERS) || []).filter((t) => !t.endsAt || t.endsAt > Date.now() - 3600000);
const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function changed() {
  LS.set(TIMERS, timers.length ? JSON.stringify(timers) : null);
  listeners.forEach((fn) => fn());
  watch();
}

export function allTimers() { return timers; }
export function secondsLeft(t) { return t.endsAt ? Math.max(0, (t.endsAt - Date.now()) / 1000) : t.left; }
export function isDone(t) { return !!t.endsAt && t.endsAt <= Date.now(); }
export function anyRunning() { return timers.some((t) => t.endsAt); }

export function startTimer(fields) {
  unlockSound();
  const t = Object.assign({ id: 't' + Date.now() + Math.random().toString(36).slice(2, 6) }, fields, { endsAt: Date.now() + fields.seconds * 1000, left: fields.seconds });
  timers = timers.concat([t]);
  changed();
  return t.id;
}

function patch(id, fn) {
  timers = timers.map((t) => (t.id === id ? Object.assign({}, t, fn(t)) : t));
  changed();
}

export function pauseTimer(id) { patch(id, (t) => ({ left: secondsLeft(t), endsAt: 0 })); }
export function resumeTimer(id) { unlockSound(); patch(id, (t) => ({ endsAt: Date.now() + t.left * 1000 })); }
export function addMinute(id) {
  patch(id, (t) => (t.endsAt ? { endsAt: Math.max(t.endsAt, Date.now()) + 60000 } : { left: t.left + 60 }));
}
export function stopTimer(id) {
  timers = timers.filter((t) => t.id !== id);
  changed();
}

/* ---------- The chime ---------- */

let audio = null;
let chime = null;
let ringSince = 0;

/** Browsers only allow sound after a tap, so this runs when a timer is started. */
function unlockSound() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audio && Ctx) audio = new Ctx();
  if (audio && audio.state === 'suspended') audio.resume();
}
window.addEventListener('pointerdown', () => { if (timers.length) unlockSound(); }, { passive: true });

function ring() {
  if (!audio || audio.state !== 'running') return;
  [0, 0.22, 0.44].forEach((at, i) => {
    const osc = audio.createOscillator();
    const vol = audio.createGain();
    const t = audio.currentTime + at;
    osc.type = 'triangle';
    osc.frequency.value = [784, 988, 1175][i];
    vol.gain.setValueAtTime(0.0001, t);
    vol.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(vol);
    vol.connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.55);
  });
}

/** Rings every 2.5 seconds while a finished timer waits, for up to 5 minutes. */
function watch() {
  if (!timers.length) { clearInterval(chime); chime = null; ringSince = 0; return; }
  if (chime) return;
  let beat = 0;
  chime = setInterval(() => {
    if (!timers.some(isDone)) { ringSince = 0; beat = 0; return; }
    if (!ringSince) { ringSince = Date.now(); listeners.forEach((fn) => fn()); }
    if (Date.now() - ringSince < 5 * 60000 && beat % 5 === 0) ring();
    beat += 1;
  }, 500);
}
watch();

/* ---------- Where you are in a recipe ---------- */

/** { mult, have: [ingredient lines ticked], step }. Forgotten after a day. */
export function cooking(recipeId) {
  const all = read(COOKING) || {};
  const c = all[recipeId];
  return c && Date.now() - c.at < DAY ? c : { mult: 1, have: [], step: 0 };
}

export function setCooking(recipeId, fields) {
  const all = read(COOKING) || {};
  Object.keys(all).forEach((k) => { if (Date.now() - all[k].at > DAY) delete all[k]; });
  if (fields) all[recipeId] = Object.assign({}, cooking(recipeId), fields, { at: Date.now() });
  else delete all[recipeId];
  LS.set(COOKING, JSON.stringify(all));
  listeners.forEach((fn) => fn());
}
