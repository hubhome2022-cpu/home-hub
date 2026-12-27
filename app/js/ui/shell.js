import { html, useState, useEffect, useMemo, useCallback, useRef } from '../vendor.js';
import * as store from '../store.js';
import { syncNow, getStatus } from '../sync.js';
import { anyRunning } from '../kitchen.js';
import { countPastDinners, ymdOf } from '../meals.js';
import { LS, idleMs, markActive, isNightTime, themeFor, applyTheme, setBusyCheck, isBusy } from '../device.js';
import { AppCtx, useApp, useData, useSyncStatus, useNow, useRoute, timeParts, members } from './hooks.js';
import { Icon } from './icons.js';
import { Avatar } from './bits.js';
import { updateSun, weather } from '../weather.js';
import { HomeScreen } from './home.js';
import { CalendarScreen } from './calendar.js';
import { EventSheet, EventForm } from './events.js';
import { SettingsScreen } from './settings.js';
import { MealsScreen, isCookRoute } from './meals.js';
import { CookMode } from './cook.js';
import { TimerPill, TimerAlert } from './timers.js';
import { ChoresScreen, ChoreSheet, ChoreForm } from './chores.js';
import { ProjectForm, PhotoSheet } from './projects.js';
import { FitnessScreen, GoalsSheet, isLogRoute } from './fitness.js';
import { DevicesScreen, DeviceSheet, ShortcutForm } from './devices.js';
import { NotFound } from './placeholder.js';
import { MemberSheet, QuickAddSheet } from './sheets.js';
import { Ambient, Night } from './ambient.js';

const NAV = [
  { id: 'home', label: 'Home', phoneLabel: 'Today', icon: 'home' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'meals', label: 'Meals', icon: 'meals' },
  { id: 'add' },
  { id: 'chores', label: 'Chores', icon: 'chores' },
  { id: 'fitness', label: 'Fitness', icon: 'fitness' },
  { id: 'devices', label: 'Devices', icon: 'devices', hubOnly: true }
];

export function App(props) {
  useData();
  const route = useRoute();
  const mode = props.mode;
  const [memberId, setMemberIdState] = useState(() => LS.get('hh.member') || '');
  const [sheet, setSheet] = useState(null);
  const [toastMsg, setToastMsg] = useState(null); // { text, action, run }
  const [overlay, setOverlay] = useState(null); // null | 'ambient' | 'night'

  const people = members();
  const member = people.find((m) => m.id === memberId) || people[0] || null;

  const setMember = useCallback((id) => { LS.set('hh.member', id); setMemberIdState(id); }, []);
  // toast('Saved') or toast('Removed', 'Undo', () => …)
  const toastTimer = useRef(0);
  const toast = useCallback((text, action, run) => {
    setToastMsg({ text: text, action: action, run: run });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), action ? 7000 : 3200);
  }, []);

  const ctx = useMemo(() => ({
    mode: mode, demo: props.demo, api: props.api, member: member, memberId: member ? member.id : 'system',
    setMember: setMember, toast: toast, openSheet: setSheet, onSignOut: props.onSignOut, updateReady: props.updateReady
  }), [mode, member, props.updateReady]);

  // Theme follows the night window; re-checked every minute.
  const now = useNow();
  const forecast = store.getMeta('weather');
  useEffect(() => { updateSun(); applyTheme(themeFor(store.setting)); }, [now, forecast]);

  // Cooking, running timers and half-typed recipes shouldn't be reloaded or covered.
  // A recipe left open for two hours no longer counts.
  useEffect(() => {
    setBusyCheck(() => anyRunning() || (!!document.querySelector('.sheet form') && idleMs() < 2 * 3600000) || (/^#\/meals\/(cook|edit|add)/.test(location.hash) && idleMs() < 2 * 3600000) ||
      (isLogRoute(location.hash.slice(2)) && !!document.querySelector('.main form') && idleMs() < 20 * 60000));
  }, []);

  // Planned dinners count as cooked once their day has passed (after a sync, so the plan is current).
  const today = ymdOf(now);
  const sync = useSyncStatus();
  const syncState = sync.state;
  // A change that was saved here but refused later (say, a calendar that's view-only): say so.
  const refused = sync.problems[0];
  useEffect(() => { if (refused) toast('A change didn\'t go through: ' + refused.message); }, [refused && refused.when]);
  useEffect(() => {
    if (syncState !== 'idle' || !getStatus().lastSync || LS.get('hh.counted') === today) return;
    LS.set('hh.counted', today);
    countPastDinners(today, 'system');
  }, [today, syncState]);

  // Hub: after a few idle minutes show the ambient screen (or the night clock).
  useEffect(() => {
    if (mode !== 'hub') return undefined;
    const check = () => {
      const after = Math.max(1, Number(store.setting('ambient_after_min', '5')) || 5) * 60000;
      if (sheet || isBusy() || idleMs() < after) return;
      const night = isNightTime(store.setting('night_start', '21:00'), store.setting('night_end', '05:00'));
      setOverlay(night ? 'night' : 'ambient');
    };
    const t = setInterval(check, 15000);
    return () => clearInterval(t);
  }, [mode, sheet]);

  const wake = () => {
    markActive();
    setOverlay(null);
    if (location.hash !== '#/home' && !isCookRoute(route)) location.hash = '#/home';
  };

  const section = route.split('/')[0];
  let screen;
  if (route === 'home') screen = html`<${HomeScreen} />`;
  else if (section === 'meals') screen = html`<${MealsScreen} route=${route} />`;
  else if (section === 'calendar') screen = html`<${CalendarScreen} route=${route} />`;
  else if (route === 'settings') screen = html`<${SettingsScreen} />`;
  else if (section === 'chores') screen = html`<${ChoresScreen} route=${route} />`;
  else if (section === 'fitness') screen = html`<${FitnessScreen} route=${route} />`;
  else if (route === 'devices') screen = html`<${DevicesScreen} />`;
  else screen = html`<${NotFound} />`;
  // The hub shows a project's details under the board, so picking one shouldn't redraw the page from the top.
  const screenKey = section === 'calendar' ? section : mode === 'hub' && route.indexOf('chores/projects') === 0 ? 'projects' : route;
  const close = () => setSheet(null);
  const Panel = sheet && { chore: ChoreSheet, 'chore-form': ChoreForm, 'project-form': ProjectForm, photo: PhotoSheet, 'fitness-goals': GoalsSheet, device: DeviceSheet, shortcut: ShortcutForm }[sheet.type];

  return html`<${AppCtx.Provider} value=${ctx}>
    ${isCookRoute(route) ? html`<${CookMode} key=${route} id=${route.split('/')[2]} />` : html`<div class="app">
      <${StatusBar} route=${route} />
      <main class=${section === 'calendar' ? 'main main-fit' : 'main'} id="main" key=${screenKey}>
        <div class="screen-enter stack" style="gap:var(--gap)">${screen}</div>
      </main>
      ${mode === 'hub' ? html`<${HubDock} route=${section} />` : html`<${PhoneTabs} route=${section} noAdd=${isLogRoute(route)} />`}
    </div>`}
    ${sheet === 'member' ? html`<${MemberSheet} onClose=${() => setSheet(null)} />` : null}
    ${sheet === 'add' ? html`<${QuickAddSheet} onClose=${() => setSheet(null)} />` : null}
    ${sheet && sheet.type === 'event' ? html`<${EventSheet} event=${sheet.event} onClose=${() => setSheet(null)} />` : null}
    ${sheet && sheet.type === 'event-form' ? html`<${EventForm} event=${sheet.event} date=${sheet.date} hour=${sheet.hour} onClose=${() => setSheet(null)} />` : null}
    ${Panel ? html`<${Panel} ...${sheet} key=${sheet.type + (sheet.id || '')} onClose=${close} />` : null}
    <${TimerAlert} />
    ${toastMsg ? html`<div class="toast" role="status"><span>${toastMsg.text}</span>${toastMsg.action
      ? html`<button onClick=${() => { toastMsg.run(); setToastMsg(null); }}>${toastMsg.action}</button>` : null}</div>` : null}
    ${overlay === 'ambient' ? html`<${Ambient} onWake=${wake} />` : null}
    ${overlay === 'night' ? html`<${Night} onWake=${wake} />` : null}
  <//>`;
}

function StatusBar(props) {
  const app = useApp();
  const now = useNow();
  const sync = useSyncStatus();
  const t = timeParts(now);
  const m = app.member;
  const isHome = props.route === 'home';
  const w = app.mode === 'hub' ? weather(now) : null;
  const left = app.mode === 'hub' && isHome ? greetingLine(now)
    : t.time + ' ' + t.ampm + (w && w.now ? ' · ' + w.now.temp + '° ' + w.now.sky : '');
  return html`<header class="status">
    <span class="status-left">${left}${app.demo ? ' · Demo' : ''}</span>
    <div class="status-right">
      <${TimerPill} />
      <${SyncPill} sync=${sync} />
      <button class="who" onClick=${() => app.openSheet('member')}
        aria-label=${m ? 'Switch person, now ' + m.name : 'Choose who is using the hub'}>
        <${Avatar} member=${m} />
        ${app.mode === 'hub' ? html`<span>${m ? m.name : 'Who?'}</span><${Icon} name="chevronDown" size="var(--icon-s)" />` : null}
      </button>
    </div>
  </header>`;
}

function greetingLine(d) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function SyncPill(props) {
  const s = props.sync;
  let dot = 'dot-ok';
  let label = 'Synced';
  if (s.state === 'syncing') { dot = 'dot-busy'; label = 'Syncing'; }
  else if (s.state === 'offline') { dot = 'dot-off'; label = s.pending ? 'Offline · ' + s.pending + ' waiting' : 'Offline'; }
  else if (s.state === 'error' || s.state === 'needs_key') { dot = 'dot-bad'; label = 'Sync problem'; }
  else if (s.pending) { dot = 'dot-busy'; label = s.pending + ' waiting'; }
  return html`<button class="pill" onClick=${() => { location.hash = '#/settings'; syncNow(); }}
    aria-label=${'Sync status: ' + label + '. Open settings.'}>
    <span class=${'dot ' + dot}></span>${label}
  </button>`;
}


function HubDock(props) {
  const app = useApp();
  return html`<nav class="dock" aria-label="Main">
    ${NAV.map((n) => n.id === 'add'
      ? html`<button class="dock-item dock-add" onClick=${() => app.openSheet('add')}>
          <span class="dock-icon"><${Icon} name="plus" size="4.6rem" stroke="2.6" /></span>Add
        </button>`
      : html`<a class="dock-item" href=${'#/' + n.id} aria-current=${props.route === n.id ? 'page' : null}>
          <span class="dock-icon"><${Icon} name=${n.icon} /></span>${n.label}
        </a>`)}
  </nav>`;
}

function PhoneTabs(props) {
  const app = useApp();
  const tabs = NAV.filter((n) => n.id !== 'add' && !n.hubOnly);
  return html`
    ${props.noAdd ? null : html`<button class="fab" aria-label="Quick add" onClick=${() => app.openSheet('add')}><${Icon} name="plus" size="2.8rem" stroke="2.6" /></button>`}
    <nav class="dock" aria-label="Main">
      ${tabs.map((n) => html`<a class="dock-item" href=${'#/' + n.id} aria-current=${props.route === n.id ? 'page' : null}>
        <span class="dock-icon"><${Icon} name=${n.icon} size="2rem" /></span>${n.phoneLabel || n.label}
      </a>`)}
    </nav>`;
}
