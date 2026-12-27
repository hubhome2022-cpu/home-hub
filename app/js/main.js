// Starts Home Hub: picks the layout, connects to the household (or shows setup),
// loads this device's saved data, and starts background sync.
import { html, render } from './vendor.js';
import { API_URL } from '../config.js';
import { createApi } from './api.js';
import { DemoServer, demoWeather } from './demo.js';
import * as store from './store.js';
import { startSync, afterSync } from './sync.js';
import { initCalendar, refreshCalendar } from './calendar.js';
import { initWeather, refreshWeather } from './weather.js';
import { initPhotos } from './photos.js';
import { initDevices } from './devices.js';
import {
  LS, detectMode, applyMode, applyTheme, themeFor, keepAwake, scheduleNightlyReload, registerServiceWorker, idleMs, isBusy
} from './device.js';
import { App } from './ui/shell.js';
import { Setup } from './ui/setup.js';

const root = document.getElementById('app');
const params = new URLSearchParams(location.search);
if (params.has('demo')) LS.set('hh.demo', '1');
openSharedLink();
const demo = LS.get('hh.demo') === '1';
const mode = detectMode();
applyMode(mode);
applyTheme(themeFor(() => ''));

let updateReady = false;

/** "Share › Home Hub" on a phone opens the app with the page's link; hand it to Add a recipe. */
function openSharedLink() {
  const shared = ['share_url', 'share_text', 'share_title'].map((k) => params.get(k) || '').join(' ');
  const link = /https?:\/\/\S+/.exec(shared);
  if (!link) return;
  history.replaceState(null, '', location.pathname + '#/meals/add?link=' + encodeURIComponent(link[0]));
}

function apiUrl() { return LS.get('hh.url') || API_URL; }

async function boot() {
  registerServiceWorker(onUpdate);
  if (demo) {
    const server = new DemoServer();
    window.homeHubDemo = server; // for testing: homeHubDemo.offline = true
    return startApp(createApi({ demo: server }), 'homehub-demo', server);
  }
  const key = LS.get('hh.key');
  if (!key) return showSetup();
  return startApp(createApi({ url: apiUrl(), key: key }), 'homehub', null);
}

function showSetup() {
  render(html`<${Setup} mode=${mode} onConnect=${connect} />`, root);
}

/** Setup: trade a pairing code for the key, or check a typed key. Throws with a .code on failure. */
async function connect(way, value) {
  let key = value;
  if (way === 'code') {
    const res = await createApi({ url: apiUrl(), key: '' })('pair.redeem', { code: value });
    key = res.key;
  }
  await createApi({ url: apiUrl(), key: key })('ping', {});
  LS.set('hh.key', key);
  root.textContent = '';
  await startApp(createApi({ url: apiUrl(), key: key }), 'homehub', null);
}

async function startApp(api, dbName, demoServer) {
  await store.initStore(dbName);
  initCalendar(api);
  initPhotos(dbName, api);
  // The script needs its own address for SmartThings sign-in, and only the app knows it.
  initDevices((action, body) => api(action, Object.assign({ hub_url: apiUrl() }, body)));
  initWeather(demoServer ? demoWeather : null);
  afterSync(() => refreshCalendar(false));
  afterSync(() => { refreshWeather(false).catch((e) => console.warn(e)); }); // never holds up a sync
  applyTheme(themeFor(store.setting));
  const draw = () => render(html`<${App} mode=${mode} demo=${!!demoServer} api=${api}
    onSignOut=${() => signOut(demoServer)} updateReady=${updateReady} />`, root);
  draw();
  startSync(api);
  if (mode === 'hub') {
    keepAwake(true);
    scheduleNightlyReload(store.setting('nightly_reload', '03:00'));
  }
}

async function signOut(demoServer) {
  if (demoServer) demoServer.reset();
  ['hh.key', 'hh.member', 'hh.demo', 'hh.url'].forEach((k) => LS.set(k, null));
  await store.wipe();
  location.href = location.pathname;
}

/** A new version of the app was downloaded: switch to it when nobody's in the middle of something. */
function onUpdate() {
  updateReady = true;
  if (mode === 'hub') {
    setInterval(() => { if (idleMs() > 2 * 60000 && !isBusy()) location.reload(); }, 30000);
  } else {
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !isBusy()) location.reload(); });
  }
}

boot().catch((err) => {
  console.error(err);
  root.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'boot';
  box.textContent = 'Home Hub couldn\'t start: ' + (err && err.message ? err.message : err);
  root.appendChild(box);
});
