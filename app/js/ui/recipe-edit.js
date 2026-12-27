// Adding and changing recipes: from a link (the hub reads the page), or by hand.
import { html, useState, useEffect } from '../vendor.js';
import * as store from '../store.js';
import { recipes, allTags, splitList } from '../meals.js';
import { lines } from '../food.js';
import { useApp } from './hooks.js';
import { Icon } from './icons.js';
import { BackLink } from './recipe.js';

const BLANK = { title: '', source_url: '', image_url: '', tags: '', servings: '', prep_min: '', cook_min: '', ingredients: '', steps: '', notes: '' };

const PROBLEMS = {
  unknown_action: 'The hub\'s Google Sheet needs its Meals update before it can read links. You can still fill the recipe in below.',
  offline: 'Can\'t reach the internet right now. Try again in a minute, or fill it in below.',
  needs_permission: 'The hub\'s Google Sheet needs permission to open web pages. Run Home Hub › Set up or repair sheet once, in the Sheet.',
  no_recipe: 'That page doesn\'t share its recipe in a way the hub can read. Copy it in below; the link is saved with it.',
  blocked: 'That site doesn\'t let the hub read its pages. Copy it in below; the link is saved with it.'
};

export function AddRecipeScreen() {
  const app = useApp();
  const shared = /[?&]link=([^&]+)/.exec(location.hash);
  const [link, setLink] = useState(() => (shared ? decodeURIComponent(shared[1]) : ''));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [draft, setDraft] = useState(null);

  const fetchIt = async (e) => {
    if (e) e.preventDefault();
    const found = /https?:\/\/\S+/.exec(link.trim()) || (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(link.trim()) ? ['https://' + link.trim()] : null);
    if (!found) { setProblem('That doesn\'t look like a web address.'); return; }
    const url = found[0];
    const same = recipes().find((r) => bare(r.source_url) === bare(url));
    if (same) { app.toast('That one\'s already in the box'); location.hash = '#/meals/recipe/' + same.id; return; }
    setBusy(true); setProblem('');
    try {
      const res = await app.api('recipes.importUrl', { url: url }, app.memberId);
      setDraft(Object.assign({}, BLANK, res.recipe, { source_url: res.recipe.source_url || url }));
    } catch (err) {
      setProblem(PROBLEMS[err.code] || 'The hub couldn\'t read that page. Copy the recipe in below; the link is saved with it.');
      setDraft(Object.assign({}, BLANK, { source_url: url }));
    }
    setBusy(false);
  };
  useEffect(() => { if (shared) fetchIt(); }, []);

  return html`
    <${BackLink} />
    <h1 class="h1">Add a recipe</h1>
    ${draft && !problem ? html`<div class="banner" style="background:var(--green-soft);color:var(--green)"><${Icon} name="check" />Got it. Have a quick look, then save.</div>`
      : html`<form class="card" onSubmit=${fetchIt}>
        <div class="field"><label for="a-link">Link to the recipe</label>
          <input id="a-link" class="input" inputmode="url" placeholder="Paste a link from any recipe site" autocomplete="off" value=${link} onInput=${(e) => setLink(e.target.value)} /></div>
        <button class="btn btn-accent btn-block" disabled=${busy || !link.trim()}>${busy ? 'Reading the page…' : 'Get the recipe'}</button>
      </form>`}
    ${problem ? html`<div class="banner" role="alert">${problem}</div>` : null}
    ${draft ? html`<${RecipeForm} key=${draft.source_url} start=${draft} isNew=${true} fromLink=${!problem} />`
      : html`<button class="btn btn-block" disabled=${busy} onClick=${() => setDraft(BLANK)}><${Icon} name="edit" />Type one in instead</button>`}
    <div class="fab-space"></div>`;
}

function bare(u) { return String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase() || '-'; }

export function EditRecipeScreen(props) {
  const app = useApp();
  const r = store.row('Recipes', props.id);
  if (!r || r.deleted) return html`<${BackLink} /><div class="empty"><h1 class="h2">That recipe isn't in the box</h1></div>`;
  const remove = () => {
    store.remove('Recipes', r.id, app.memberId);
    app.toast(r.title + ' removed', 'Undo', () => store.save('Recipes', { id: r.id, deleted: false }, app.memberId));
    location.hash = '#/meals/recipes';
  };
  return html`
    <a class="btn back" href=${'#/meals/recipe/' + r.id}><${Icon} name="back" />Back to the recipe</a>
    <h1 class="h1">Edit recipe</h1>
    ${app.mode !== 'hub' && r.source_url ? html`<a class="btn btn-block" href=${r.source_url} target="_blank" rel="noopener noreferrer"><${Icon} name="link" />Open the original page</a>` : null}
    <${RecipeForm} start=${r} />
    <button class="btn btn-quiet btn-block" onClick=${remove}><${Icon} name="trash" />Remove this recipe</button>
    <div class="fab-space"></div>`;
}

/** Pasted text often arrives with bullets, tick boxes and step numbers; the hub adds its own. */
function cleanLines(text, numbered) {
  return lines(text)
    .map((l) => l.replace(/^[•·▢☐□*–-]\s*/, '').trim())
    .map((l) => (numbered ? l.replace(/^(?:step\s*)?\d{1,2}\s*[.):]\s*/i, '') : l))
    .filter((l) => l && !(numbered && /^(?:step\s*)?\d{1,2}$/i.test(l)))
    .join('\n');
}

function RecipeForm(props) {
  const app = useApp();
  const start = props.start;
  const [f, setF] = useState(() => { const o = {}; Object.keys(BLANK).forEach((k) => { o[k] = start[k] === undefined || start[k] === null ? '' : String(start[k]); }); return o; });
  const set = (k) => (e) => { const v = e.target.value; setF((old) => Object.assign({}, old, { [k]: v })); };
  const tags = splitList(f.tags);
  const toggle = (t) => setF(Object.assign({}, f, { tags: (tags.indexOf(t) === -1 ? tags.concat([t]) : tags.filter((x) => x !== t)).join(', ') }));
  const [newTag, setNewTag] = useState('');
  const choices = allTags().slice(0, 14).map((t) => t.tag);
  tags.forEach((t) => { if (choices.indexOf(t) === -1) choices.push(t); });

  const save = async (e) => {
    e.preventDefault();
    const num = (v) => (v.trim() && Number(v) >= 0 ? Number(v) : '');
    const link = f.source_url.trim();
    const photo = f.image_url.trim();
    const row = {
      title: f.title.trim(), source_url: /^https?:\/\//i.test(link) ? link : '', image_url: /^https?:\/\//i.test(photo) ? photo : '',
      tags: tags.join(', '), servings: num(f.servings), prep_min: num(f.prep_min), cook_min: num(f.cook_min),
      ingredients: cleanLines(f.ingredients, false), steps: cleanLines(f.steps, true), notes: f.notes.trim()
    };
    const complete = !!(row.ingredients && row.steps);
    if (props.isNew) Object.assign(row, { import_status: !complete ? 'needs_review' : props.fromLink ? 'ok' : 'manual', favorite: false });
    else {
      // Send only what changed, so an edit here never undoes one made on another device.
      Object.keys(row).forEach((k) => { if (String(row[k]) === String(start[k] === undefined || start[k] === null ? '' : start[k])) delete row[k]; });
      if (start.import_status === 'needs_review' && complete) row.import_status = 'ok';
      if (!Object.keys(row).length) { location.hash = '#/meals/recipe/' + start.id; return; }
      row.id = start.id;
    }
    const id = await store.save('Recipes', row, app.memberId);
    app.toast(props.isNew ? 'Saved to the recipe box' : 'Changes saved');
    location.hash = '#/meals/recipe/' + id;
  };

  const field = (k, label, more) => html`<div class="field"><label for=${'f-' + k}>${label}</label>
    <input id=${'f-' + k} class="input" autocomplete="off" value=${f[k]} onInput=${set(k)} ...${more || {}} /></div>`;
  const area = (k, label, rows, hint) => html`<div class="field"><label for=${'f-' + k}>${label}</label>
    <textarea id=${'f-' + k} class="input area" rows=${rows} placeholder=${hint} value=${f[k]} onInput=${set(k)}></textarea></div>`;
  return html`<form class="card" style="gap:var(--gap)" onSubmit=${save}>
    ${field('title', 'Name', { required: true, placeholder: 'Sunday pot roast' })}
    ${area('ingredients', 'Ingredients, one per line', 8, '2 lb chuck roast\n1 yellow onion, sliced')}
    ${area('steps', 'Steps, one per line', 8, 'Brown the roast on all sides.\nCover and bake for 3 hours.')}
    <div class="grid-3">
      ${field('servings', 'Serves', { type: 'number', min: 0, inputmode: 'numeric' })}
      ${field('prep_min', 'Prep min', { type: 'number', min: 0, inputmode: 'numeric' })}
      ${field('cook_min', 'Cook min', { type: 'number', min: 0, inputmode: 'numeric' })}
    </div>
    <div class="field"><label for="f-newtag">Tags</label>
      <div class="chips">${choices.map((t) => html`<button type="button" class="chip" key=${t} aria-pressed=${tags.indexOf(t) !== -1 ? 'true' : 'false'} onClick=${() => toggle(t)}>${t}</button>`)}</div>
      <div class="row"><input id="f-newtag" class="input spacer" placeholder="New tag" value=${newTag} onInput=${(e) => setNewTag(e.target.value.replace(/,/g, ''))} autocomplete="off" />
        <button type="button" class="btn" disabled=${!newTag.trim()} onClick=${() => { if (tags.indexOf(newTag.trim()) === -1) toggle(newTag.trim()); setNewTag(''); }}>Add tag</button></div></div>
    ${field('source_url', 'Link to the original (optional)', { inputmode: 'url' })}
    ${field('image_url', 'Link to a photo (optional)', { inputmode: 'url' })}
    ${area('notes', 'Family note (optional)', 2, '')}
    <button class="btn btn-accent btn-block" disabled=${!f.title.trim()}>${props.isNew ? 'Save recipe' : 'Save changes'}</button>
  </form>`;
}
