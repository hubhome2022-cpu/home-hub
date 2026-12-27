// Pieces the Meals screens share: recipe photos, stars, and the recipe picker.
import { html, useState } from '../vendor.js';
import * as store from '../store.js';
import { recipes, totalMinutes, minutesText, splitList, planFor, planTitle, setPlan, addExtra, demoteMain, guessCourse } from '../meals.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';
import { useApp } from './hooks.js';

const TINTS = ['#E6DED3', '#DCE3DA', '#E8D9CF', '#D9DFE4'];

/** A recipe's photo, or a tinted tile with a fork when there's none or it won't load. */
export function Photo(props) {
  const r = props.recipe;
  const url = r && /^https?:/.test(r.image_url || '') ? r.image_url : '';
  const [failed, setFailed] = useState('');
  const id = r ? r.id : '';
  const tint = TINTS[id.split('').reduce((n, c) => n + c.charCodeAt(0), 0) % TINTS.length];
  return html`<span class=${'photo ' + (props.class || '')} style=${'background:' + tint}>
    ${url && failed !== url
      ? html`<img src=${url} alt="" loading=${props.eager ? 'eager' : 'lazy'} decoding="async" referrerpolicy="no-referrer" draggable="false" onError=${() => setFailed(url)} />`
      : html`<${Icon} name="meals" size=${props.icon || 'calc(var(--icon) * 1.6)'} />`}
  </span>`;
}

export function recipeMeta(r) {
  return [minutesText(totalMinutes(r)), splitList(r.tags).slice(0, 2).join(' · ')].filter(Boolean).join(' · ');
}

/** 1-5 stars you can tap. Tapping the current rating clears it. */
export function Stars(props) {
  const value = Number(props.value) || 0;
  return html`<div class="stars" role="group" aria-label="Rating">
    ${[1, 2, 3, 4, 5].map((n) => html`<button type="button" aria-pressed=${n <= value ? 'true' : 'false'}
      aria-label=${n + (n === 1 ? ' star' : ' stars')} onClick=${() => props.onChange(n === value ? 0 : n)}>
      <${Icon} name="star" fill=${n <= value} size="calc(var(--icon) * 1.4)" />
    </button>`)}
  </div>`;
}

/** Every word must appear in the title, tags or ingredients. Title matches come first. */
export function searchRecipes(list, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const hits = list.filter((r) => {
    const text = (r.title + ' ' + r.tags + ' ' + r.ingredients).toLowerCase();
    return words.every((w) => text.indexOf(w) !== -1);
  });
  const inTitle = (r) => (words.every((w) => String(r.title).toLowerCase().indexOf(w) !== -1) ? 0 : 1);
  return hits.map((r, i) => [r, i]).sort((a, b) => inTitle(a[0]) - inTitle(b[0]) || a[1] - b[1]).map((x) => x[0]);
}

const LABELS = ['Leftovers', 'Eat out', 'Order in'];

/** Pick a dish: search the recipe box, or a plain label. Calls onPick({ recipe_id } or { label }).
 *  `course` ('side' or 'dessert') puts recipes tagged that way first. */
export function DinnerPicker(props) {
  const [q, setQ] = useState('');
  const course = props.course || 'main';
  const fits = (r) => (guessCourse(r) === course ? 0 : 1);
  const taken = props.taken || []; // recipes already on this dinner
  const list = recipes().filter((r) => taken.indexOf(r.id) === -1).sort((a, b) => fits(a) - fits(b) || (b.favorite === true) - (a.favorite === true) || String(a.title).localeCompare(b.title));
  const found = searchRecipes(list, q).slice(0, 30);
  return html`<${Sheet} title=${props.title} onClose=${props.onClose}>
    ${course === 'main' ? html`<div class="chips">
      ${LABELS.map((l) => html`<button class="chip" onClick=${() => props.onPick({ label: l })}>${l}</button>`)}
    </div>` : null}
    <div class="search"><${Icon} name="search" />
      <input class="input" type="search" aria-label="Search recipes" placeholder="Search recipes, or type anything" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
    <div class="stack">
      ${q.trim() ? html`<button class="choice" onClick=${() => props.onPick({ label: q.trim() })}><${Icon} name="plus" /><span class="clip">Just write “${q.trim()}”</span></button>` : null}
      ${found.map((r) => html`<button class="choice" key=${r.id} onClick=${() => props.onPick({ recipe_id: r.id })}>
        <${Photo} recipe=${r} class="photo-s" icon="var(--icon)" />
        <span class="stack spacer" style="gap:0.2rem;min-width:0"><span class="clip">${r.title}</span>
          <span class="small muted clip" style="font-weight:500">${recipeMeta(r)}</span></span>
      </button>`)}
    </div>
  <//>`;
}

/**
 * A recipe is headed for a day that already has a dinner: does it join as a side or
 * dessert, or take over as the main? The likeliest answer comes first.
 * Saves the choice, then calls onDone(message, undo) (undo only when a main was replaced).
 */
export function CourseSheet(props) {
  const app = useApp();
  const r = props.recipe;
  const what = { recipe_id: r.id, servings: props.servings || '' };
  const main = planFor(props.date);
  const mainTitle = planTitle(main);
  const now = guessCourse(main && main.recipe_id ? store.row('Recipes', main.recipe_id) : null);
  const guess = guessCourse(r);
  const extra = (course) => ({ id: course, label: 'Add as a ' + course, note: 'With ' + mainTitle, run: () => { addExtra(props.date, what, course, app.memberId); return r.title + ' added to dinner'; } });
  const options = [extra('side'), extra('dessert')];
  if (now !== 'main') options.push({ id: 'main', label: 'Make it the main dish', note: 'Keeps ' + mainTitle + ' as the ' + now,
    run: () => { demoteMain(props.date, now, app.memberId); setPlan(props.date, what, app.memberId); return r.title + ' is the main dish'; } });
  options.push({ id: 'replace', label: 'Replace the main dish', note: 'Instead of ' + mainTitle,
    run: () => { setPlan(props.date, what, app.memberId); return r.title + ' replaces ' + mainTitle; },
    undo: () => setPlan(props.date, { recipe_id: main.recipe_id, label: main.label, servings: main.servings }, app.memberId) });
  const first = (o) => (o.id === guess || (guess === 'main' && o.id === 'replace' && now === 'main') ? 0 : 1);
  return html`<${Sheet} title=${r.title} onClose=${props.onClose}>
    <span class="muted">${props.when} is already ${mainTitle}. How does this fit in?</span>
    <div class="stack">
      ${options.slice().sort((a, b) => first(a) - first(b)).map((o) => html`<button class="choice" key=${o.id} onClick=${() => props.onDone(o.run(), o.undo)}>
        <${Icon} name=${o.id === 'replace' ? 'refresh' : 'plus'} />
        <span class="stack spacer" style="gap:0.2rem;min-width:0"><span>${o.label}</span><span class="small muted clip" style="font-weight:500">${o.note}</span></span>
      </button>`)}
    </div>
  <//>`;
}

export function memberName(id) {
  const m = id ? store.row('Members', id) : null;
  return m ? m.name : '';
}
