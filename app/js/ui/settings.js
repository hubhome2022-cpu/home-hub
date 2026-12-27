// Settings and this device: sync health, pairing another device, layout and theme,
// and a browser check for the fridge.
import { html, useState, useEffect } from '../vendor.js';
import { syncNow } from '../sync.js';
import { forcedMode, setForcedMode, themeChoice, setThemeChoice, applyTheme, themeFor, capabilities } from '../device.js';
import * as store from '../store.js';
import { sources, calendarState, refreshCalendar } from '../calendar.js';
import { weather, weatherPlace, refreshWeather, findTown } from '../weather.js';
import { APP_VERSION } from '../../config.js';
import { useApp, useSyncStatus, relativeTime } from './hooks.js';
import { Icon } from './icons.js';

export function SettingsScreen() {
  const app = useApp();
  return html`
    <h1 class="h1">Settings</h1>
    <${SyncCard} />
    <${CalendarsCard} />
    <${WeatherCard} />
    <${PairCard} />
    <${DeviceCard} />
    <${BrowserCard} />
    <section class="card">
      <h2 class="h3">Remove this device</h2>
      <p class="small muted">Forgets the household key and the copy of your data on this device. The Sheet keeps everything.</p>
      <button class="btn" style="align-self:flex-start" onClick=${() => {
        if (confirm('Remove Home Hub from this device? You can pair it again any time.')) app.onSignOut();
      }}>Remove this device</button>
    </section>
    <p class="small muted" style="text-align:center">Home Hub ${APP_VERSION}${app.demo ? ' · demo data' : ''}</p>`;
}

function SyncCard() {
  const s = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const label = {
    idle: s.pending ? 'Waiting to send' : 'Up to date',
    syncing: 'Syncing now',
    offline: 'Offline',
    error: 'Sync problem',
    needs_key: 'Needs the household key'
  }[s.state] || s.state;
  return html`<section class="card" aria-labelledby="sync-h">
    <div class="card-head">
      <h2 class="h3" id="sync-h">Sync</h2>
      <button class="btn" disabled=${busy} onClick=${async () => { setBusy(true); await syncNow(); setBusy(false); }}>
        <${Icon} name="refresh" size="var(--icon-s)" />Sync now
      </button>
    </div>
    <div class="kv"><span class="muted">Status</span><span>${label}</span></div>
    ${s.message ? html`<div class="banner">${s.message}</div>` : null}
    <div class="kv"><span class="muted">Last synced</span><span>${relativeTime(s.lastSync)}</span></div>
    <div class="kv"><span class="muted">Changes waiting to send</span><span>${s.pending}</span></div>
    ${store.isPersistent() ? null : html`<div class="banner">This browser isn't saving data between visits (private mode?). Everything still syncs.</div>`}
    ${s.problems.length ? html`<div class="stack">
      <span class="eyebrow">Changes the Sheet refused</span>
      ${s.problems.map((p) => html`<div class="small"><strong>${p.code}</strong> · ${p.message}</div>`)}
    </div>` : null}
  </section>`;
}

function CalendarsCard() {
  const [busy, setBusy] = useState(false);
  const s = calendarState();
  const list = sources();
  const says = { ok: 'Connected', not_shared: 'Not shared with the hub yet', error: 'Couldn\'t be read just now' };
  const note = s.problem === 'needs_update' ? 'The Google Sheet\'s script needs its calendar update first.'
    : s.problem === 'needs_permission' ? 'The Google Sheet needs permission to use your calendars. In the Sheet, run Home Hub › Set up or repair sheet.'
      : s.empty ? 'No calendars yet. In the Google Sheet, fill in Members › calendar_id and Settings › family_calendar_id.'
        : s.problem ? 'Couldn\'t reach your calendars just now.' : '';
  return html`<section class="card" aria-labelledby="cals-h">
    <div class="card-head">
      <h2 class="h3" id="cals-h">Google calendars</h2>
      <button class="btn" disabled=${busy} onClick=${async () => { setBusy(true); await refreshCalendar(true); setBusy(false); }}>
        <${Icon} name="refresh" size="var(--icon-s)" />${busy ? 'Checking…' : 'Check now'}</button>
    </div>
    ${note ? html`<div class="banner">${note}</div>` : null}
    ${list.map((x) => html`<div class="kv" key=${x.key}><span class="row"><span class="cal-dot" style=${'background:' + x.color}></span>${x.name}</span><span>${says[x.state] || x.state}</span></div>`)}
    ${s.fetchedAt ? html`<div class="kv"><span class="muted">Last read</span><span>${relativeTime(s.fetchedAt)}</span></div>` : null}
  </section>`;
}

function WeatherCard() {
  const app = useApp();
  const place = weatherPlace();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [found, setFound] = useState(null); // null | [towns]
  const [state, setState] = useState('');
  const w = place ? weather(new Date()) : null;
  const search = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setState('busy');
    try { setFound(await findTown(name)); setState(''); } catch (err) { setFound(null); setState('Couldn\'t search just now. Check the connection and try again.'); }
  };
  const pick = (t) => {
    store.saveSetting('latitude', t.lat, app.memberId);
    store.saveSetting('longitude', t.lon, app.memberId);
    store.saveSetting('weather_place', t.name, app.memberId);
    setEditing(false); setFound(null); setName('');
    app.toast('Weather set to ' + t.name);
    refreshWeather(true).catch((err) => console.warn(err));
  };
  return html`<section class="card" aria-labelledby="wx-h">
    <div class="card-head">
      <h2 class="h3" id="wx-h">Weather</h2>
      ${place && !editing ? html`<button class="btn" onClick=${() => setEditing(true)}>Change town</button>` : null}
    </div>
    ${place && !editing ? html`<div class="kv"><span class="muted">Town</span><span>${store.setting('weather_place', '') || place.lat + ', ' + place.lon}</span></div>
      <div class="kv"><span class="muted">Now</span><span>${w && w.now ? w.now.temp + '° ' + w.now.sky : 'No reading yet'}</span></div>`
      : html`<form class="stack" onSubmit=${search}>
        <div class="field"><label for="w-town">Your town</label>
          <div class="row"><input id="w-town" class="input spacer" value=${name} onInput=${(e) => setName(e.target.value)} autocomplete="off" />
            <button class="btn btn-ink" disabled=${!name.trim() || state === 'busy'}>${state === 'busy' ? 'Looking…' : 'Find'}</button></div></div>
        ${state && state !== 'busy' ? html`<span class="error-text" role="alert">${state}</span>` : null}
        ${found && !found.length ? html`<p class="muted">No town by that name. Try just the town, without the state.</p>` : null}
        ${(found || []).map((t) => html`<button type="button" class="choice" key=${t.lat + ',' + t.lon} onClick=${() => pick(t)}><${Icon} name="pin" />
          <span class="stack spacer" style="gap:0.2rem;min-width:0"><span>${t.name}</span><span class="small muted clip" style="font-weight:500">${t.region}</span></span></button>`)}
        ${place ? html`<button type="button" class="btn btn-quiet" onClick=${() => { setEditing(false); setFound(null); }}>Keep the current town</button>` : null}
      </form>`}
    <span class="small muted">Used for the forecast and for going dark at sunset. Weather by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</span>
  </section>`;
}

function PairCard() {
  const app = useApp();
  const [state, setState] = useState({ code: '', until: 0, error: '', busy: false });
  const [, tick] = useState(0);
  useEffect(() => {
    if (!state.code) return undefined;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [state.code]);
  const left = Math.max(0, Math.round((state.until - Date.now()) / 1000));
  const make = async () => {
    setState({ code: '', until: 0, error: '', busy: true });
    try {
      const res = await app.api('pair.create', {}, app.memberId);
      setState({ code: res.code, until: Date.now() + res.expiresInSec * 1000, error: '', busy: false });
    } catch (e) {
      setState({ code: '', until: 0, busy: false,
        error: e.code === 'offline' ? 'This device is offline. Pairing needs a connection.' :
          e.code === 'unknown_action' ? 'The Sheet\'s script needs updating first (Api.gs, then deploy a new version).' : (e.message || 'Something went wrong') });
    }
  };
  return html`<section class="card" aria-labelledby="pair-h">
    <h2 class="h3" id="pair-h">Add another device</h2>
    <p class="small muted">On the new phone or the fridge, open Home Hub and choose <strong>Pairing code</strong>. No need to type the household key.</p>
    ${state.code && left > 0
      ? html`<div class="stack" style="align-items:center;padding:1.6rem 0">
          <span class="num" style="font-family:var(--display);font-size:calc(var(--fs-h1) * 1.2);font-weight:700;letter-spacing:0.2em">${state.code}</span>
          <span class="small muted">Works once, for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} more</span>
        </div>`
      : html`<button class="btn btn-ink" style="align-self:flex-start" disabled=${state.busy} onClick=${make}>
          <${Icon} name="link" size="var(--icon-s)" />${state.busy ? 'Getting a code…' : 'Show a pairing code'}
        </button>`}
    ${state.error ? html`<div class="banner">${state.error}</div>` : null}
  </section>`;
}

function DeviceCard() {
  const app = useApp();
  const [theme, setTheme] = useState(themeChoice());
  const mode = forcedMode();
  const pickMode = (m) => { setForcedMode(m); location.reload(); };
  const pickTheme = (t) => { setThemeChoice(t); setTheme(t); applyTheme(themeFor(store.setting)); };
  return html`<section class="card" aria-labelledby="dev-h">
    <h2 class="h3" id="dev-h">This device</h2>
    <div class="field"><label>Layout</label>
      <div class="seg" role="radiogroup" aria-label="Layout">
        ${[['auto', 'Automatic'], ['hub', 'Fridge'], ['phone', 'Phone']].map((o) => html`<button role="radio"
          aria-checked=${mode === o[0] ? 'true' : 'false'} aria-selected=${mode === o[0] ? 'true' : 'false'} onClick=${() => pickMode(o[0])}>${o[1]}</button>`)}
      </div>
      <span class="small muted">Now showing the ${app.mode === 'hub' ? 'fridge' : 'phone'} layout.</span>
    </div>
    <div class="field"><label>Light or dark</label>
      <div class="seg" role="radiogroup" aria-label="Light or dark">
        ${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map((o) => html`<button role="radio"
          aria-checked=${theme === o[0] ? 'true' : 'false'} aria-selected=${theme === o[0] ? 'true' : 'false'} onClick=${() => pickTheme(o[0])}>${o[1]}</button>`)}
      </div>
      <span class="small muted">Automatic goes dark at sunset and through the night.</span>
    </div>
  </section>`;
}

function BrowserCard() {
  const [open, setOpen] = useState(false);
  return html`<section class="card" aria-labelledby="br-h">
    <div class="card-head">
      <h2 class="h3" id="br-h">Browser check</h2>
      <button class="btn btn-quiet" aria-expanded=${open ? 'true' : 'false'} onClick=${() => setOpen(!open)}>${open ? 'Hide' : 'Show'}</button>
    </div>
    ${open ? html`<div class="stack small">
      ${capabilities().map((c) => html`<div class="kv"><span class="muted">${c[0]}</span><span>${c[1]}</span></div>`)}
    </div>` : html`<p class="small muted">What this browser supports. Useful on the fridge.</p>`}
  </section>`;
}
