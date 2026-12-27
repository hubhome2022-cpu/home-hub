// Devices: live SmartThings tiles when that's connected, and shortcuts that open other apps.
import { html, useState, useEffect, useRef } from '../vendor.js';
import * as store from '../store.js';
import * as D from '../devices.js';
import { useApp, relativeTime } from './hooks.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';
import { Stepper } from './chores.js';

const POLL_MS = 60000;
const ICONS = { light: 'devices', switch: 'power', plug: 'plug', lock: 'lock', thermostat: 'thermostat', tv: 'tv', fridge: 'fridge', washer: 'washer', dryer: 'washer', dishwasher: 'washer',
  garage: 'garage', camera: 'camera', contact: 'door', motion: 'motion', leak: 'drop', temperature: 'thermostat', other: 'power' };

export function DevicesScreen() {
  const app = useApp();
  // Only ask SmartThings while someone's looking at this screen.
  useEffect(() => {
    const go = (fresh) => { if (!document.hidden) D.refreshHome(fresh); };
    go(false);
    const t = setInterval(go, POLL_MS);
    const seen = () => go(false);
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); };
  }, []);
  const h = D.home();
  const list = D.devices();
  const cuts = D.shortcuts();
  const live = list.length > 0;
  const stale = live && h.state !== 'ok' && h.state !== '';
  return html`
    <div class="title-row"><div class="stack" style="gap:0.6rem"><h1 class="h1">Devices</h1>${live ? html`<span class="muted" style="font-weight:600">${D.summary(list)}</span>` : null}</div>
      ${live ? html`<button class="pill" onClick=${() => D.refreshHome(true)} aria-label="SmartThings connection. Check again."><span class=${'dot ' + (stale ? 'dot-off' : 'dot-ok')}></span>${stale ? 'Last seen ' + relativeTime(h.at) : 'SmartThings'}</button>` : null}</div>
    ${stale ? html`<div class="banner"><${Icon} name="cloudOff" />${h.state === 'signed_out' ? 'SmartThings needs you to sign in again. In the Sheet, run Home Hub › Connect SmartThings.' : 'Can\'t reach SmartThings right now, so this may be out of date.'}</div>` : null}
    ${live && h.scenes.length ? html`<${Scenes} scenes=${h.scenes} />` : null}
    ${D.byRoom(list).map((r) => html`<section class="stack" key=${r.room}><h2 class="h3">${r.room}</h2><div class="dtiles">${r.devices.map((d) => html`<${Tile} key=${d.id} device=${d} />`)}</div></section>`)}
    ${!live && h.state === 'ok' ? html`<p class="muted">SmartThings is connected, but it didn't share any devices.</p>` : null}
    <section class="stack"><div class="group-head"><h2 class="h3">${live ? 'Opens another app' : 'Shortcuts'}</h2></div>
      <div class="dtiles">
        ${cuts.map((r) => html`<${Shortcut} key=${r.id} row=${r} />`)}
        <button class="dtile dtile-add" onClick=${() => app.openSheet({ type: 'shortcut' })}><${Icon} name="plus" /><span class="dtile-name">Add a shortcut</span></button>
      </div>
      <p class="small muted">Shortcuts open the other app. The hub can't see or change what's in there.</p></section>
    ${live ? null : html`<${Connect} state=${h.state} />`}
    <div class="fab-space"></div>`;
}

function Connect(props) {
  if (props.state === 'ok') return null;
  const text = { signed_out: 'SmartThings needs you to sign in. In the Sheet, run Home Hub › Connect SmartThings.', offline: 'Can\'t check SmartThings right now.', '': 'Checking SmartThings…',
    needs_update: 'The Google Sheet\'s script needs its update before this screen can connect to SmartThings.', error: 'Something went wrong with SmartThings. It will try again in a minute.' }[props.state];
  return html`<section class="card"><h2 class="h3">Live lights and locks</h2>
    <p class="muted">${text || 'The hub can show and control SmartThings lights, locks and scenes right here. It\'s off, because Samsung charges about $5 a month for that connection.'}</p>
    ${props.state === 'off' ? html`<p class="small muted">If you ever want it, run Home Hub › Connect SmartThings in the Google Sheet.</p>` : null}</section>`;
}

function Scenes(props) {
  const app = useApp();
  const [busy, setBusy] = useState('');
  const run = async (s) => {
    setBusy(s.id);
    try { await D.runScene(s); app.toast(s.name + ' is on its way'); } catch (e) { app.toast(s.name + ' didn\'t run. ' + friendly(e)); }
    setBusy('');
  };
  return html`<section class="stack"><h2 class="h3">Scenes</h2><div class="scenes">${props.scenes.map((s) => html`<button class="btn scene" key=${s.id} aria-busy=${busy === s.id ? 'true' : null} disabled=${busy === s.id} onClick=${() => run(s)}><${Icon} name=${sceneIcon(s.name)} />${s.name}</button>`)}</div></section>`;
}

function sceneIcon(name) {
  const n = name.toLowerCase();
  return /night|sleep|bed/.test(n) ? 'moon' : /morning|wake/.test(n) ? 'sun' : /movie|tv|film/.test(n) ? 'tv' : /leav|away|bye/.test(n) ? 'door' : /home|arriv/.test(n) ? 'home' : 'sparkle';
}

function friendly(e) {
  return e.code === 'offline' ? 'The hub is offline.' : e.message || 'Try again in a moment.';
}

/** Sends a command and says so if it didn't work. */
function useCommand() {
  const app = useApp();
  return (d, name, value) => D.command(d, name, value).catch((e) => app.toast(d.name + ' didn\'t respond. ' + friendly(e)));
}

function Tile(props) {
  const app = useApp();
  const send = useCommand();
  const d = props.device;
  const can = D.canToggle(d);
  const details = () => app.openSheet({ type: 'device', id: d.id });
  const hold = useRef(0);
  const held = useRef(false);
  const press = () => { held.current = false; clearTimeout(hold.current); hold.current = setTimeout(() => { held.current = true; details(); }, 550); };
  const release = () => clearTimeout(hold.current);
  const tap = () => {
    if (held.current) { held.current = false; return; }
    if (d.on !== undefined && can) send(d, d.on ? 'off' : 'on');
    else if (d.lock === 'unlocked' && can) send(d, 'lock');
    else details(); // unlocking or opening a door always asks first
  };
  const lit = d.on === true;
  const alert = D.isAlert(d);
  return html`<div class=${'dtile' + (lit ? ' dtile-on' : '') + (alert ? ' dtile-alert' : '') + (d.online === false ? ' dtile-off' : '')}>
    <button class="dtile-main" aria-pressed=${d.on === undefined ? null : lit ? 'true' : 'false'} aria-label=${d.name + ', ' + D.stateText(d)} onPointerDown=${press} onPointerUp=${release} onPointerLeave=${release} onPointerCancel=${release}
        onContextMenu=${(e) => e.preventDefault()} onClick=${tap}>
      <span class="dtile-icon"><${Icon} name=${d.lock && d.lock !== 'locked' ? 'unlock' : ICONS[d.kind] || 'power'} /></span>
      <span class="dtile-name">${d.name}</span><span class="dtile-state">${D.stateText(d)}</span></button>
    <button class="more-btn dtile-more" aria-label=${'More about ' + d.name} onClick=${details}><${Icon} name="more" stroke="3.4" /></button></div>`;
}

function Shortcut(props) {
  const app = useApp();
  const r = props.row;
  return html`<div class="dtile dtile-link"><a class="dtile-main" href=${r.url} target="_blank" rel="noopener noreferrer" aria-label=${r.display_name + ', opens ' + D.placeName(r.url)}>
      <span class="dtile-icon"><${Icon} name=${ICONS[r.icon] || 'power'} /></span><span class="dtile-name">${r.display_name}</span><span class="dtile-state row" style="gap:0.6rem">${D.placeName(r.url)}<${Icon} name="external" size="var(--icon-s)" /></span></a>
    <button class="more-btn dtile-more" aria-label=${'Change ' + r.display_name} onClick=${() => app.openSheet({ type: 'shortcut', id: r.id })}><${Icon} name="more" stroke="3.4" /></button></div>`;
}

/* ---------- Sheets ---------- */

/** A slider that follows the finger and sends once, on release. */
function Slide(props) {
  const [v, setV] = useState(null);
  const shown = v === null ? props.value : v;
  return html`<div class="field"><label for=${props.id}>${props.label}<span class="num" style="float:right">${props.text(shown)}</span></label>
    <input id=${props.id} class="slide" type="range" min=${props.min} max=${props.max} step=${props.step || 1} value=${shown} style=${'--p:' + Math.round((shown - props.min) / (props.max - props.min) * 100) + '%'} onInput=${(e) => setV(Number(e.target.value))} onChange=${(e) => { props.onSet(Number(e.target.value)); setV(null); }} /></div>`;
}

export function DeviceSheet(props) {
  const app = useApp();
  const send = useCommand();
  const d = D.devices(true).find((x) => x.id === props.id);
  const [name, setName] = useState(d ? d.name : '');
  if (!d) return null;
  const go = (cmd) => { send(d, cmd); props.onClose(); };
  const temp = (field, label) => (d[field] === undefined ? null : html`<div class="goal-row"><b class="spacer">${label}</b><${Stepper} label=${label} text=${Math.round(d[field]) + '°'} onChange=${(k) => send(d, field, Math.round(d[field]) + k)} /></div>`);
  const modes = (Array.isArray(d.modes) && d.modes.length ? d.modes : d.mode ? ['heat', 'cool', 'off'] : []).slice(0, 5);
  const keepName = () => { const n = name.trim(); if (n && n !== d.name) D.saveOverride(d, { display_name: n }, app.memberId); };
  return html`<${Sheet} title=${d.name} onClose=${() => { keepName(); props.onClose(); }}>
    <p class="muted" style="font-weight:600">${[D.KINDS[d.kind], d.room, D.stateText(d)].filter(Boolean).join(' · ')}</p>
    ${d.online === false ? html`<div class="banner">It's not answering. Check that it has power and is on the network.</div>` : html`
      ${d.on !== undefined ? html`<button class="switch-row" role="switch" aria-checked=${d.on ? 'true' : 'false'} onClick=${() => send(d, d.on ? 'off' : 'on')}><span class="spacer">${d.on ? 'On' : 'Off'}</span><span class="switch"></span></button>` : null}
      ${d.level !== undefined ? html`<${Slide} id="dv-l" label="Brightness" min="1" max="100" value=${d.level} text=${(v) => v + '%'} onSet=${(v) => send(d, 'level', v)} />` : null}
      ${d.color_temp !== undefined ? html`<${Slide} id="dv-c" label="Warm to cool" min=${(d.ct_range || [2200])[0]} max=${(d.ct_range || [0, 6500])[1]} step="100" value=${d.color_temp} text=${(v) => (v < 3300 ? 'Warm' : v < 4800 ? 'Neutral' : 'Cool')} onSet=${(v) => send(d, 'color_temp', v)} />` : null}
      ${d.lock ? html`<button class=${'btn btn-block' + (d.lock === 'locked' ? '' : ' btn-ink')} onClick=${() => go(d.lock === 'locked' ? 'unlock' : 'lock')}><${Icon} name=${d.lock === 'locked' ? 'unlock' : 'lock'} />${d.lock === 'locked' ? 'Unlock it' : 'Lock it'}</button>` : null}
      ${d.door ? html`<button class=${'btn btn-block' + (d.door === 'closed' ? '' : ' btn-ink')} onClick=${() => go(d.door === 'closed' ? 'open' : 'close')}>${d.door === 'closed' ? 'Open it' : 'Close it'}</button>` : null}
      ${d.kind === 'thermostat' ? html`<div class="card">${d.mode === 'cool' ? null : temp('heat', 'Heat to')}${d.mode === 'heat' ? null : temp('cool', 'Cool to')}</div>` : null}
      ${modes.length ? html`<div class="seg" role="radiogroup" aria-label="Mode">${modes.map((m) => html`<button role="radio" key=${m} aria-checked=${m === d.mode ? 'true' : 'false'} aria-selected=${m === d.mode ? 'true' : 'false'} onClick=${() => send(d, 'mode', m)}>${m.charAt(0).toUpperCase() + m.slice(1)}</button>`)}</div>` : null}`}
    <div class="field"><label for="dv-n">Name on the hub</label><input id="dv-n" class="input" value=${name} maxlength="60" onInput=${(e) => setName(e.target.value)} onBlur=${keepName} autocomplete="off" /></div>
    <button class="switch-row" role="switch" aria-checked=${d.hidden ? 'false' : 'true'} onClick=${() => { D.saveOverride(d, { hidden: !d.hidden }, app.memberId); app.toast(d.hidden ? d.name + ' is back on the Devices screen' : d.name + ' is hidden', 'Undo', () => D.saveOverride(D.devices(true).find((x) => x.id === d.id) || d, { hidden: !!d.hidden }, app.memberId)); }}>
      <span class="spacer">Show on the Devices screen</span><span class="switch"></span></button>
  <//>`;
}

export function ShortcutForm(props) {
  const app = useApp();
  const was = props.id ? store.row('Devices', props.id) : null;
  const [f, setF] = useState(() => ({ name: was ? was.display_name : '', icon: was ? was.icon || 'other' : 'other', url: was ? was.url : D.PLACES[0][1], other: !!was && !D.PLACES.some((p) => p[1] === was.url) }));
  const set = (fields) => setF((cur) => Object.assign({}, cur, fields));
  const good = f.name.trim() && /^https:\/\/[^\s/]+\.[^\s]+$/.test(f.url.trim());
  const submit = (e) => {
    e.preventDefault();
    if (!good) return;
    const row = { source: 'google_shortcut', display_name: f.name.trim(), icon: f.icon, url: f.url.trim(), hidden: false };
    if (was) row.id = was.id; else row.sort_order = D.shortcuts().length + 1;
    store.save('Devices', row, app.memberId);
    app.toast(was ? 'Shortcut updated' : row.display_name + ' added');
    props.onClose();
  };
  const remove = () => {
    store.remove('Devices', was.id, app.memberId);
    app.toast(was.display_name + ' removed', 'Undo', () => store.save('Devices', { id: was.id, deleted: false }, app.memberId));
    props.onClose();
  };
  const chip = (on, label, run) => html`<button type="button" class="chip" key=${label} role="radio" aria-checked=${on ? 'true' : 'false'} aria-pressed=${on ? 'true' : 'false'} onClick=${run}>${label}</button>`;
  return html`<${Sheet} title=${was ? 'Edit shortcut' : 'Add a shortcut'} onClose=${props.onClose}>
    <form class="stack" style="gap:var(--gap)" onSubmit=${submit}>
      <div class="field"><label for="s-name">Name</label><input id="s-name" class="input" value=${f.name} maxlength="60" onInput=${(e) => set({ name: e.target.value })} placeholder="Front door camera" autocomplete="off" required /></div>
      <div class="field"><label>Opens</label><div class="chips" role="radiogroup" aria-label="Opens">${D.PLACES.map((p) => chip(!f.other && f.url === p[1], p[0], () => set({ url: p[1], other: false })))}${chip(f.other, 'Another website', () => set({ url: f.other ? f.url : 'https://', other: true }))}</div></div>
      ${f.other ? html`<div class="field"><label for="s-url">Website address</label><input id="s-url" class="input" type="url" value=${f.url} onInput=${(e) => set({ url: e.target.value })} placeholder="https://" autocomplete="off" /></div>` : null}
      <div class="field"><label>Picture</label><div class="chips" role="radiogroup" aria-label="Picture">${D.SHORTCUT_ICONS.map((i) => chip(f.icon === i[0], i[1], () => set({ icon: i[0] })))}</div></div>
      <button type="submit" class="btn btn-accent btn-block" disabled=${!good}>${was ? 'Save changes' : 'Add shortcut'}</button>
      ${was ? html`<button type="button" class="btn btn-quiet btn-block" onClick=${remove}><${Icon} name="trash" />Remove shortcut</button>` : null}
    </form>
  <//>`;
}
