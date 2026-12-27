// Pieces the Meals screens share: recipe photos, stars, and the recipe picker.
import { html, useState } from '../vendor.js';
import * as store from '../store.js';
import { recipes, totalMinutes, minutesText, splitList } from '../meals.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';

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

/** Pick a dinner: search the recipe box, or a plain label. Calls onPick({ recipe_id } or { label }). */
export function DinnerPicker(props) {
  const [q, setQ] = useState('');
  const list = recipes().slice().sort((a, b) => (b.favorite === true) - (a.favorite === true) || String(a.title).localeCompare(b.title));
  const found = searchRecipes(list, q).slice(0, 30);
  return html`<${Sheet} title=${props.title} onClose=${props.onClose}>
    <div class="chips">
      ${LABELS.map((l) => html`<button class="chip" onClick=${() => props.onPick({ label: l })}>${l}</button>`)}
    </div>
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

export function memberName(id) {
  const m = id ? store.row('Members', id) : null;
  return m ? m.name : '';
}
