// Understands recipe text: quantities, units, cooking times, and what to buy.
// Pure functions with no app or browser code, so tests/food_test.mjs can run them.

/* ---------- Numbers ---------- */

const GLYPHS = { '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅙': 1 / 6, '⅚': 5 / 6, '⅕': 1 / 5 };
const G = '[¼½¾⅓⅔⅛⅜⅝⅞⅙⅚⅕]';
const NUM = '(?:\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d+\\s*' + G + '|' + G + '|\\d*\\.\\d+|\\d+)';
const TO = '\\s*(?:-|–|—|\\bto\\b|\\bor\\b)\\s*';

function toNumber(s) {
  s = String(s).trim();
  const last = s.charAt(s.length - 1);
  if (GLYPHS[last]) return (parseFloat(s) || 0) + GLYPHS[last];
  let m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = /^(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (m) return Number(m[1]) / Number(m[2]);
  return parseFloat(s);
}

const NICE = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];

/** 1.5 -> "1½". Falls back to a decimal when no kitchen fraction is close. */
export function formatAmount(v) {
  let whole = Math.floor(v + 1e-6);
  const rest = Math.max(0, v - whole);
  if (v >= 20) return String(Math.round(v * 10) / 10);
  let best = NICE[0];
  NICE.forEach((n) => { if (Math.abs(n[0] - rest) < Math.abs(best[0] - rest)) best = n; });
  // Eighths only when it's really an eighth: 10.6 oz should not read as 10⅝.
  const slack = (best[0] * 8) % 2 === 1 ? 0.01 : 0.03;
  if (Math.abs(best[0] - rest) > slack) return String(Math.round(v * 100) / 100);
  if (best[0] === 1) whole += 1;
  if (whole === 0 && !best[1]) return String(Math.round(v * 100) / 100);
  return (whole || '') + best[1];
}

/* ---------- Units ---------- */

// canonical unit -> { also: other spellings, word: true when it takes an "s", vol/wt: size in tsp or oz }
const UNITS = {
  tsp: { also: ['teaspoon', 'teaspoons', 'tsps'], vol: 1 },
  tbsp: { also: ['tablespoon', 'tablespoons', 'tbsps', 'tbs', 'tbl'], vol: 3 },
  cup: { also: ['cups', 'c'], word: true, vol: 48 },
  pint: { also: ['pints', 'pt'], word: true, vol: 96 },
  quart: { also: ['quarts', 'qt'], word: true, vol: 192 },
  gallon: { also: ['gallons', 'gal'], word: true, vol: 768 },
  oz: { also: ['ounce', 'ounces'], wt: 1 },
  lb: { also: ['pound', 'pounds', 'lbs'], wt: 16 },
  g: { also: ['gram', 'grams'] }, kg: { also: ['kilogram', 'kilograms'] },
  ml: { also: ['milliliter', 'milliliters'] }, l: { also: ['liter', 'liters', 'litre', 'litres'] }
};
['can', 'jar', 'bottle', 'bag', 'package', 'packet', 'box', 'container', 'carton', 'tube', 'tub', 'log', 'block', 'ball', 'loaf',
  'stick', 'head', 'bunch', 'clove', 'slice', 'sprig', 'stalk', 'rib', 'ear', 'sheet', 'piece', 'pinch', 'dash', 'handful', 'fillet'].forEach((u) => {
  UNITS[u] = { also: [plural(u)], word: true };
});
UNITS.package.also.push('pkg', 'pkgs', 'pack', 'packs');
UNITS.can.also.push('tin', 'tins');
UNITS.fillet.also.push('filet', 'filets');

const CONTAINER = /^(can|jar|bottle|bag|package|packet|box|container|carton|tube|tub|log|block|ball|loaf)$/;
const UNIT_OF = {};
Object.keys(UNITS).forEach((u) => { UNIT_OF[u] = u; UNITS[u].also.forEach((a) => { UNIT_OF[a] = u; }); });

function unitOf(word) {
  const w = String(word || '').replace(/\.$/, '');
  if (w === 'T') return 'tbsp';
  return UNIT_OF[w.toLowerCase()] || '';
}

function plural(w) {
  if (w === 'loaf') return 'loaves';
  return w + (/(ch|sh|x|s)$/.test(w) ? 'es' : 's');
}

export function unitLabel(unit, amount) {
  return UNITS[unit] && UNITS[unit].word && amount > 1 ? plural(unit) : unit;
}

/** "cup" -> "cups" and back, keeping the way the recipe spelled it. */
function respell(text, amount) {
  const one = { cups: 'cup', ounces: 'ounce', pounds: 'pound', teaspoons: 'teaspoon', tablespoons: 'tablespoon' };
  const low = text.toLowerCase();
  if (amount <= 1 && one[low]) return one[low];
  if (amount > 1 && Object.keys(one).some((k) => one[k] === low)) return low + 's';
  const u = unitOf(text);
  if (u && UNITS[u].word && (low === u || low === plural(u))) return unitLabel(u, amount);
  return text;
}

/* ---------- Reading one ingredient line ---------- */

function tidy(line) {
  const t = String(line || '').replace(/⁄/g, '/').replace(/’/g, "'").replace(/\u00a0/g, ' ')
    .replace(/\(\s*\(/g, '(').replace(/,\s*\(/g, ' (').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+/g, ' ');
  // Drop closing brackets that no longer have a partner.
  let open = 0;
  let out = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') open += 1;
    if (t[i] === ')') { if (!open) continue; open -= 1; }
    out += t[i];
  }
  return (out + (open ? ')' : '')).replace(/[\s,]+$/, '').trim();
}

const LEAD = new RegExp('^(?:about |approximately |approx\\.? |around |roughly )?(' + NUM + ')(?:' + TO + '(' + NUM + '))?\\*?\\s*(.*)$', 'i');
const SIZE = new RegExp('^(?:\\(\\s*(' + NUM + '(?:-?' + TO + NUM + ')?[\\s-]*(?:fluid |fl\\.? )?[a-z]+\\.?)[^)]*\\)|(' + NUM + '[\\s-]*(?:oz|ounces?|g|grams?|lbs?|pounds?)\\.?))\\s+(?=([a-z]+))', 'i');
const EACH = new RegExp('^(' + NUM + '[\\s-]*(?:oz|ounces?|lbs?|pounds?))\\.?\\s+(?=[a-z])', 'i');
const PLUS = new RegExp('^(?:plus|\\+)\\s+(' + NUM + ')\\s*([a-z]+)\\.?\\s+(.*)$', 'i');

/**
 * "1 ½ pounds russet potatoes" -> { amount: 1.5, unit: 'lb', unitText: 'pounds', text: 'russet potatoes' }
 * amount is null when the line has no quantity. Lines ending in ":" are headings.
 */
export function parseIngredient(line) {
  const raw = tidy(line);
  const out = { raw: raw, header: /:$/.test(raw), amount: null, hi: null, unit: '', unitText: '', size: '', plus: null, text: raw };
  if (out.header) return out;
  const m = LEAD.exec(raw);
  if (!m) return out;
  let amount = toNumber(m[1]);
  let hi = m[2] ? toNumber(m[2]) : null;
  let rest = m[3];

  // "1 1/2-inch piece ginger" is one piece, not one and a half.
  if (/^[\s-]*inch/i.test(rest) || /^["”]/.test(rest)) {
    const mixed = /^(\d+)\s+(.*)$/.exec(raw);
    if (!mixed || !/^\d+\s*\//.test(mixed[2])) return out;
    amount = Number(mixed[1]); hi = null; rest = mixed[2];
  }
  // "1 - 14 oz can" is one can.
  if (hi !== null && (hi <= amount || (hi > amount * 5 && hi >= 8))) {
    rest = m[2] + ' ' + rest; hi = null;
  }
  const size = SIZE.exec(rest);
  if (size && CONTAINER.test(unitOf(size[3]))) {
    out.size = (size[1] || size[2]).replace(/[-\s]+/g, ' ').replace(/\bounces?\b/i, 'oz').replace(/\bpounds?\b/i, 'lb');
    rest = rest.slice(size[0].length);
  } else {
    // "4 1 lb chicken cutlets"
    const each = EACH.exec(rest);
    if (each) { out.size = each[1]; rest = rest.slice(each[0].length); }
  }
  const u = /^([a-z]+\.?)(?=[\s,(]|$)\s*(.*)$/i.exec(rest);
  if (u && unitOf(u[1]) && u[2]) {
    out.unit = unitOf(u[1]);
    out.unitText = u[1];
    rest = u[2];
  }
  const p = PLUS.exec(rest);
  if (p && unitOf(p[2])) {
    out.plus = { amount: toNumber(p[1]), unit: unitOf(p[2]), unitText: p[2] };
    rest = p[3];
  }
  out.amount = amount;
  out.hi = hi;
  out.text = rest.replace(/^of\s+/i, '').replace(/^,\s*/, '');
  return out;
}

const INNER = new RegExp('(' + NUM + ')(?:' + TO + '(' + NUM + '))?(\\s*)([a-z]+\\.?)(?![a-z-])', 'gi');

/** The amounts in a parenthesis ("(7 ounces)", "(about 1 ½ cups grated)") grow with the recipe too. */
function scaleNotes(text, mult) {
  return text.replace(/\([^)]*\)/g, (note) => {
    if (/\beach\b|\binch/i.test(note)) return note;
    return note.replace(INNER, (all, a, b, gap, word) => {
      const u = unitOf(word);
      if (/^c$/i.test(word) && !gap) return all;
      if (!u || !(UNITS[u].vol || UNITS[u].wt || /^(g|kg|ml|l)$/.test(u))) return all;
      const lo = toNumber(a) * mult;
      const top = b ? toNumber(b) * mult : null;
      return formatAmount(lo) + (top ? '–' + formatAmount(top) : '') + gap + respell(word, top || lo);
    });
  });
}

/** What to show for a line at this scale: { header, qty: '3 cups', text: 'flour' }. */
export function displayIngredient(line, mult) {
  const p = parseIngredient(line);
  const k = mult || 1;
  if (p.header || p.amount === null) return { header: p.header, qty: '', text: p.raw };
  const lo = p.amount * k;
  const hi = p.hi === null ? null : p.hi * k;
  let qty = formatAmount(lo) + (hi === null ? '' : '–' + formatAmount(hi));
  if (p.size) qty += ' (' + p.size + ')';
  if (p.unitText) qty += ' ' + (k === 1 ? p.unitText : respell(p.unitText, hi || lo));
  if (p.plus) qty += ' plus ' + formatAmount(p.plus.amount * k) + ' ' + (k === 1 ? p.plus.unitText : respell(p.plus.unitText, p.plus.amount * k));
  return { header: false, qty: qty, text: k === 1 ? p.text : scaleNotes(p.text, k) };
}

/* ---------- What to buy ---------- */

const PREP = 'freshly[- ]squeezed|freshly|firmly|loosely|beaten|shaved|thawed|uncooked|thick|thin|med\\.?|cleaned|clean|scrubbed|new|fresh|finely|roughly|coarsely|thinly|lightly|chopped|minced|diced|sliced|grated|shredded|crushed|crumbled|melted|softened|peeled|cooked|toasted|cubed|torn|extra[- ]large|large|medium|small|ripe|packed|heaping|level|cold|warm|hot(?= water)|hard[- ]boiled|squeezed|pitted|store[- ]bought|good quality|quality';
const PREP_LEAD = new RegExp('^(?:(?:' + PREP + ')(?:\\s+and\\s+|\\s+|,\\s*))+', 'i');
const UNIT_LEAD = /^(?:ears?|blocks?|logs?|tubs?|sheets?|stalks?|ribs?|sprigs?|cups?|slices?|balls?|heads?|bunch(?:es)?)(?: of)? (?=\S)/i;
const TAIL = /\s+(?:(?:for|to) (?:serving|serve|garnish|taste|drizzling|topping|the pan|brushing|sprinkling|frying)|or (?:more )?to taste|or more|plus (?:more|extra)|as needed|if (?:needed|desired)|at room temperature|with (?:their|the)? ?juices?|cut (?:in|into)|(?:sliced|chopped|minced|diced|melted|softened|divided|optional)(?= (?:in|into|and|or|for|thin)|$)).*$/i;
const MEATS = /^(beef|pork|turkey|chicken|lamb|sausage|meat|veal|bison|chuck)/i;

/** "garlic cloves (minced)" -> "Garlic". The plain name for a shopping list. */
export function shoppingName(p) {
  let s = p.text.replace(/\([^)]*\)?/g, ' ').replace(/[*†)]/g, '').replace(/\s+/g, ' ').trim();
  const juice = JUICE.exec(s);
  if (juice) s = juice[2];
  s = s.replace(/^(?:a |an )?(?:squeeze|pinch|dash|handful|sprinkle|drizzle|splash|bunch)(?: of)?\s+/i, '');
  s = s.replace(/^\s*,\s*/, '').replace(PREP_LEAD, '');
  s = s.split(/\s*[,;]\s*|\s+[-–—]\s+/)[0].replace(TAIL, '').replace(PREP_LEAD, '').replace(/ (?:and|or)$/i, '');
  const ground = /^ground\s+(.*)$/i.exec(s);
  if (ground && !MEATS.test(ground[1])) s = ground[1];
  s = s.replace(UNIT_LEAD, '').replace(PREP_LEAD, '');
  if (/\bgarlic\b.*\bcloves?\b|\bcloves?\b.*\bgarlic\b/i.test(s)) s = 'garlic';
  s = s.trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const JUICE = new RegExp('^(?:the )?(?:juice|zest)(?: and (?:juice|zest))? (?:of|from) (?:(?:about )?(' + NUM + '|an?|one|half a)\\s+)?(.*)$', 'i');

function singular(w) {
  if (/(ss|us|is|hummus|asparagus|couscous)$/.test(w) || w.length < 4) return w;
  if (/leaves$/.test(w)) return w.replace(/leaves$/, 'leaf');
  if (/ies$/.test(w)) return /^(cookies|brownies|smoothies)$/.test(w) ? w.slice(0, -1) : w.slice(0, -3) + 'y';
  if (/(oes|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
  return /s$/.test(w) ? w.slice(0, -1) : w;
}

const SAME = [
  [/^(?:extra[- ]virgin |light )?olive oil(?: spray)?$/, 'olive oil'],
  [/^(?:kosher |sea |table |fine |coarse |fine sea |coarse kosher |coarse sea |flaky sea |flaked sea )*salt$/, 'salt'],
  [/^(?:ground |black |cracked |coarse )*pepper$/, 'pepper'],
  [/^(?:scallion|green onion|spring onion)$/, 'green onion'],
  [/^(?:unsalted |salted |sweet cream )*butter$/, 'butter'],
  [/^(?:all[- ]purpose |plain |white )*flour$/, 'flour'],
  [/^(?:parmesan|parmesan cheese|parmigiano.*|parmesan reggiano)$/, 'parmesan'],
  [/^feta(?: cheese)?(?: crumble)?$/, 'feta'],
  [/^(?:granulated |white |cane )*sugar$/, 'sugar'],
  [/^(?:flat[- ]leaf |italian |curly )*parsley(?: leaf)?$/, 'parsley'],
  [/^basil(?: leaf)?$/, 'basil'],
  [/^celery(?: stalk| rib| stick)?$/, 'celery'],
  [/^(?:light |dark )?brown sugar$/, 'brown sugar'],
  [/^(?:.* )?salt (?:and|&) (?:.* )?pepper$/, 'salt and pepper'],
  [/^thyme(?: leaf| sprig)?$/, 'thyme'], [/^mint(?: leaf)?$/, 'mint'], [/^cilantro(?: leaf)?$/, 'cilantro'], [/^baby spinach(?: leaf)?$/, 'baby spinach'],
  [/^jalapeno(?: pepper)?$/, 'jalapeno'],
  [/^(cheddar|mozzarella|ricotta|cotija|asiago|fontina|provolone|burrata|gruyere) cheese$/, '$1']
];

function plainLetters(s) {
  s = String(s || '');
  return s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s;
}

/** Two items with the same key are the same thing at the store. */
export function groceryKey(name) {
  let s = plainLetters(name).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9%&'\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(PREP_LEAD, '').replace(/^(?:boneless|skinless|bone-in|skin-on|(?:low|less|reduced)[- ]sodium|dried|organic|whole)(?:,? (?:and )?(?:boneless|skinless))*\s+(?=\S)/, (m) => (/dried|whole/.test(m) ? m : ''));
  const words = s.split(' ');
  words[words.length - 1] = singular(words[words.length - 1]);
  s = words.join(' ');
  for (let i = 0; i < SAME.length; i++) if (SAME[i][0].test(s)) return s.replace(SAME[i][0], SAME[i][1]);
  return s;
}

const STAPLE = /^(salt|pepper|olive oil|flour|sugar|brown sugar|baking (soda|powder)|cornstarch|(vegetable|canola|avocado|cooking) oil|cooking spray|nonstick .*spray|vanilla.*|salt (and|&) .*|.*\bsalt and .*pepper|oil|(garlic|onion|chili|curry) powder|paprika|smoked paprika|sweet paprika|cumin|oregano|dried .*|cinnamon|nutmeg|cayenne.*|(crushed )?red pepper flake|italian seasoning|turmeric|coriander|thyme|bay leaf)$/;
/** Things most kitchens already have: offered, but not ticked, when adding a recipe to the list. */
export function isStaple(key) { return STAPLE.test(key); }
export function isWater(key) { return /^(?:.*\b)?(water|ice|ice cube|ice water|pasta water|cooking water)$/.test(key) && !/sparkling|coconut|soda/.test(key); }

/* ---------- Quantities on the list ---------- */

const PART = new RegExp('^(' + NUM + ')(?:\\s*\\(([^)]*)\\))?\\s*([a-z]+)?\\.?(?:\\s*\\(([^)]*)\\))?$', 'i');

function parseQuantity(q) {
  return String(q || '').split(/\s*\+\s*/).filter(Boolean).map((s) => {
    const m = PART.exec(s.trim());
    if (!m || (m[3] && !unitOf(m[3]))) return { text: s.trim() };
    return { amount: toNumber(m[1]), unit: m[3] ? unitOf(m[3]) : '', size: m[2] || m[4] || '' };
  });
}

function partText(p) {
  if (p.text) return p.text;
  // Volumes and weights read better in the biggest unit that fits.
  let unit = p.unit;
  let amount = p.amount;
  if (unit === 'oz' && amount >= 16 && amount % 8 === 0) { unit = 'lb'; amount /= 16; }
  if (unit === 'tsp' && amount >= 3 && amount % 1.5 === 0) { unit = 'tbsp'; amount /= 3; }
  if (unit === 'tbsp' && amount >= 4 && amount % 4 === 0) { unit = 'cup'; amount /= 16; }
  return (formatAmount(amount) + ' ' + unitLabel(unit, amount)).trim() + (p.size ? ' (' + p.size + ')' : '');
}

/** "1 lb" + "8 oz" -> "1½ lb"; things that can't be added are joined: "2 cups + 1 can". */
export function addQuantities(a, b) {
  const parts = parseQuantity(a);
  parseQuantity(b).forEach((q) => {
    const kind = (x) => (UNITS[x.unit] ? (UNITS[x.unit].vol ? 'vol' : UNITS[x.unit].wt ? 'wt' : x.unit) : x.unit || '');
    const hit = parts.find((p) => (p.text ? p.text === q.text : !q.text && kind(p) === kind(q) && p.size === q.size));
    if (!hit) { parts.push(q); return; }
    if (hit.text) return;
    const k = kind(hit);
    if (k !== 'vol' && k !== 'wt') { hit.amount += q.amount; return; }
    const big = UNITS[hit.unit][k] >= UNITS[q.unit][k] ? hit.unit : q.unit;
    hit.amount = (hit.amount * UNITS[hit.unit][k] + q.amount * UNITS[q.unit][k]) / UNITS[big][k];
    hit.unit = big;
  });
  return parts.map(partText).join(' + ');
}

function quantityOf(p, mult) {
  if (p.amount === null) return '';
  const one = (amount, unit, size) => partText({ amount: amount, unit: unit, size: size });
  const q = one((p.hi === null ? p.amount : p.hi) * mult, p.unit, p.size);
  return p.plus ? addQuantities(q, one(p.plus.amount * mult, p.plus.unit, '')) : q;
}

/** A recipe's ingredient text as shopping items: [{ key, name, quantity, staple }]. Same things are combined. */
export function shoppingItems(ingredients, mult) {
  const out = [];
  lines(ingredients).forEach((line) => {
    const p = parseIngredient(line);
    if (p.header || /^optional\b/i.test(p.text)) return;
    const name = shoppingName(p);
    let key = groceryKey(name);
    if (!key || isWater(key)) return;
    const juice = p.amount === null && JUICE.exec(p.text);
    const quantity = juice && juice[1]
      ? formatAmount((/^half/i.test(juice[1]) ? 0.5 : toNumber(juice[1]) || 1) * (mult || 1))
      : quantityOf(p, mult || 1);
    const hit = out.find((i) => i.key === key);
    if (hit) hit.quantity = addQuantities(hit.quantity, quantity);
    else out.push({ key: key, name: name, quantity: quantity, staple: isStaple(key) && !/\bfresh |sprig/i.test(p.text + ' ' + p.unitText) });
  });
  return out;
}

/** Something typed into the list box: "2 lb ground beef" -> { name: 'Ground beef', quantity: '2 lb' }. */
export function parseTyped(text) {
  const p = parseIngredient(text);
  if (p.amount === null || !p.text) return { name: cap(tidy(text).replace(/:$/, '')), quantity: '' };
  return { name: cap(p.text), quantity: quantityOf(p, 1) };
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

export function lines(text) {
  return String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/* ---------- Which aisle ---------- */

// First match wins, so the exceptions ("tomato paste", "peanut butter") come before the everyday words.
const AISLES = [
  ['pet', /\b(kibble|dog|cat|pet|puppy|scout'?s?|litter|chew treats?)\b/],
  ['household', /\b(paper towels?|toilet paper|tissues?|napkins?|detergent|dish soap|soap|sponges?|trash bags?|garbage bags?|foil|plastic wrap|parchment|batteries|light ?bulbs?|bleach|cleaner|shampoo|toothpaste|ziploc|zip-top|skewers?|toothpicks?)\b/],
  ['frozen', /\b(frozen|ice cream|popsicles?|tater tots|puff pastry|waffle fry|(waffle|french) fries|phyllo|filo|edamame)\b/],
  ['pantry', /\b(paste|broth|stock|bouillon|canned|sun-?dried|vinegar|oil|sauce|salsa|ketchup|mustard|mayo|mayonnaise|relish|syrup|honey|jam|jelly|preserves?|sriracha|nori|pimentos?|peanut butter|almond butter|tahini|coconut milk|evaporated milk|condensed milk|breadcrumbs?|bread crumbs?|panko|croutons|powder|seasoning|spice|dried|flakes?|seeds?|extract|soup|beans?|lentils?|chickpeas?|garbanzo|olives?|capers?|pickles?|artichoke hearts?|roasted red peppers?|fried onions|dressing|vinaigrette|tuna)\b/],
  ['drinks', /\b(wine|beer|juice box|soda|cola|coffee|tea|seltzer|sparkling water|lemonade|gin|vodka|rum|tequila|kombucha)\b/],
  ['bakery', /\b(bread|buns?|rolls?|bagels?|baguette|ciabatta|pita|naan|tortillas?|flatbread|croissants?|english muffins?|pizza dough|sourdough|focaccia|pizza crusts?)\b/],
  ['snacks', /\b(chips|crackers?|pretzels|popcorn|cookies?|granola bars?|candy|trail mix|chocolate bar)\b/],
  ['deli', /\b(deli|salami|prosciutto|pepperoni|hummus|sliced (turkey|ham)|mortadella|soppressata|capicola|rotisserie)\b/],
  ['produce', /\b(eggplants?|butternut|butter lettuce|bell peppers?|peppers?corns?|jalape(n|ñ)os?|serranos?|banana peppers?)\b/],
  ['meat_seafood', /\b(chicken|beef|steaks?|pork|turkey|bacon|sausages?|ham|lamb|veal|bison|chorizo|meatballs?|salmon|cod|tilapia|shrimp|fish|halibut|mahi|scallops?|crab|lobster|chuck|roast|ribs|tenderloins?|sirloin|brisket|ground meat)\b/],
  ['dairy_eggs', /\b(milk|butter|cheese|cheddar|mozzarella|parmesan|parmigiano|feta|ricotta|gouda|gruyere|burrata|bocconcini|boursin|provolone|brie|cotija|pecorino|asiago|romano|halloumi|yogurt|cream|crema|half[- ]and[- ]half|eggs?|egg yolks?|egg whites?|buttermilk)\b/],
  ['pantry', /\b(pasta|spaghetti|linguine|penne|fettuccine|rigatoni|orzo|macaroni|noodles?|gnocchi|ramen|rice|quinoa|couscous|farro|oats|flour|sugar|yeast|cornstarch|baking|salt|cumin|oregano|paprika|cinnamon|nutmeg|cayenne|turmeric|coriander|bay lea(f|ves)|black pepper|ground pepper|white pepper|vanilla|chocolate|cocoa|nuts?|almonds?|walnuts?|pecans?|pistachios?|cashews?|peanuts?|raisins|cranberries|cereal|granola|za'?atar|sumac|marjoram|msg|cooking spray|sesame)\b|^pepper$/],
  ['produce', /\b(lemons?|limes?|oranges?|apples?|bananas?|berries|strawberries|blueberries|raspberries|grapes?|mango(es)?|pineapple|peach(es)?|pears?|melon|watermelon|avocados?|tomato(es)?|onions?|shallots?|scallions?|leeks?|garlic|ginger|potato(es)?|carrots?|celery|cucumbers?|zucchini|squash|peppers?|lettuce|romaine|spinach|kale|arugula|cabbage|slaw|coleslaw|broccoli|cauliflower|asparagus|green beans|peas|corn|mushrooms?|cremini|dates?|radish(es)?|beets?|parsley|cilantro|basil|mint|dill|thyme|rosemary|sage|chives|oregano|herbs?|greens|salad|sprouts?|fennel|bok choy|pumpkin|sweet potatoes|chil(i|e)s?)\b/]
];

/** Best guess at the aisle id for a new item ("Lemons" -> "ais_produce"). */
export function guessAisle(name, quantity) {
  if (/\bcans?\b/.test(quantity || '')) return 'ais_pantry';
  const s = ' ' + plainLetters(name).toLowerCase().replace(/[()]/g, ' ') + ' ';
  if (/\bgreen beans?\b|\bbean sprouts?\b|\bfresh (oregano|thyme|ginger|corn)\b/.test(s)) return 'ais_produce';
  if (/\bbaking (soda|powder)\b|\begg noodles?\b|\b(broth|stock)\b/.test(s)) return 'ais_pantry';
  if (/\bbaking potato|\bcoleslaw mix\b/.test(s)) return 'ais_produce';
  if (/\b(pita|tortilla|potato) chips?\b/.test(s)) return 'ais_snacks';
  for (let i = 0; i < AISLES.length; i++) if (AISLES[i][1].test(s)) return 'ais_' + AISLES[i][0];
  return 'ais_other';
}

/* ---------- Timers in the steps ---------- */

const TIME = new RegExp('(' + NUM + '|an?|half an)(?:' + TO + '(' + NUM + '))?[\\s-]*(?:more |additional |full )?(hours?|hrs?|minutes?|mins?|seconds?|secs?)\\b\\.?(?:\\s*(?:and|,)?\\s*(' + NUM + ')[\\s-]*(minutes?|mins?)\\b)?', 'gi');
const VERBS = [
  ['Marinate', /marinat/], ['Chill', /chill|refrigerat|fridge/], ['Freeze', /freez/], ['Rise', /\bris(e|ing)|proof/], ['Rest', /\brest|set aside|let (it |them )?(sit|stand)|cool/],
  ['Soak', /soak/], ['Air fry', /air[- ]?fr/], ['Slow cook', /slow cook|crock/], ['Pressure cook', /pressure/], ['Bake', /\bbak(e|ing)|oven/], ['Roast', /roast/], ['Broil', /broil/], ['Grill', /grill/],
  ['Simmer', /simmer/], ['Boil', /boil/], ['Steam', /steam/], ['Toast', /toast/], ['Sear', /\bsear|\bbrown (the|on)/], ['Fry', /\bfr(y|ied)/], ['Sauté', /saut/], ['Stir', /stir|whisk|toss/], ['Cook', /cook|heat/]
];

/** Finds cooking times in a step: [{ seconds, label: '7–8 min', name: 'Simmer' }]. Ranges use the shorter time. */
export function findTimers(step) {
  const text = String(step || '').replace(/⁄/g, '/');
  const out = [];
  let m;
  TIME.lastIndex = 0;
  while ((m = TIME.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 1), m.index);
    if (/[\d./a-z]/i.test(before)) continue;
    const per = /^h/i.test(m[3]) ? 3600 : /^m/i.test(m[3]) ? 60 : 1;
    const lo = /^half/i.test(m[1]) ? 0.5 : /^an?$/i.test(m[1]) ? 1 : toNumber(m[1]);
    if (/^an?$/i.test(m[1]) && per === 1) continue;
    const seconds = Math.round(lo * per + (m[4] ? toNumber(m[4]) * 60 : 0));
    // "within 2 hours", "after 8 hours" and "30 minutes ahead" are advice, not something to time.
    if (/\b(within|every|after|up to)( about)? $/i.test(text.slice(Math.max(0, m.index - 16), m.index))) continue;
    if (/^ (ahead|in advance|prior|before (the|it|you))\b/i.test(text.slice(m.index + m[0].length))) continue;
    if (seconds < 20 || seconds > 12 * 3600) continue;
    if (out.some((t) => t.seconds === seconds) || out.length >= 3) continue;
    const word = per === 3600 ? 'hr' : per === 60 ? 'min' : 'sec';
    const label = formatAmount(lo) + (m[2] ? '–' + formatAmount(toNumber(m[2])) : '') + ' ' + word + (m[4] ? ' ' + m[4] + ' min' : '');
    out.push({ seconds: seconds, label: label, name: verbNear(text.slice(0, m.index), text.slice(m.index)) });
  }
  return out;
}

function verbNear(before, after) {
  const s = before.toLowerCase();
  let best = '';
  let at = -1;
  VERBS.forEach((v) => {
    const re = new RegExp(v[1].source, 'g');
    let hit;
    while ((hit = re.exec(s))) if (hit.index > at) { at = hit.index; best = v[0]; }
  });
  if (best) return best;
  const next = after.toLowerCase().split('.')[0];
  const v = VERBS.find((x) => x[1].test(next));
  return v ? v[0] : '';
}

export function clockText(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? h + ':' + String(mm).padStart(2, '0') + ':' + ss : mm + ':' + ss;
}

/* ---------- Which ingredients a step uses ---------- */

const VAGUE = /^(and|or|of|the|with|a|in|for|to|your|favorite|choice|fresh|freshly|ground|black|white|red|green|yellow|brown|sweet|dark|light|baby|extra|virgin|large|small|medium|whole|dried|kosher|sea|fine|all-purpose|unsalted|salted|low-sodium|sodium|low|fat|free|full|plain|raw|cooked|italian|greek|french|style|cut|cube|piece|package|can|breast|thigh|leaf|clove)$/;
const MADE_OF = /^(broth|stock|sauce|powder|juice|oil|paste|vinegar|seasoning|flake|seed|zest|bouillon|dressing|crumb|syrup|milk|dough|cream)$/;

function stem(text) {
  return ' ' + String(text).toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9ñé'\- ]+/g, ' ').split(/\s+/).map(singular).join(' ') + ' ';
}

/** Indexes (into `ingredientLines`) of what this step mentions. */
export function stepIngredients(step, ingredientLines) {
  const items = ingredientLines.map((l, i) => {
    const p = parseIngredient(l);
    const name = p.header ? '' : stem(shoppingName(p)).trim();
    return { i: i, name: name, key: p.header ? '' : stem(groceryKey(shoppingName(p))).trim(), words: name.split(' ') };
  }).filter((x) => x.name);
  let text = stem(step).replace(/ salt and pepper /g, ' salt pepper ');
  const found = {};
  // Whole names first ("chicken broth"), removing them so "chicken" alone still means the chicken.
  items.slice().sort((a, b) => b.name.length - a.name.length).forEach((x) => {
    [x.name, x.key].forEach((n) => {
      if (n && text.indexOf(' ' + n + ' ') !== -1) {
        items.forEach((y) => { if (y.name === n || y.key === n) found[y.i] = true; });
        text = text.split(' ' + n + ' ').join(' ~ ');
      }
    });
  });
  const left = items.filter((x) => !found[x.i]);
  const clues = (x) => {
    const head = x.words[x.words.length - 1];
    if (MADE_OF.test(head)) return [head];
    return x.words.filter((w) => w.length > 2 && !VAGUE.test(w));
  };
  const seen = {};
  left.forEach((x) => clues(x).forEach((w) => { seen[w] = (seen[w] || []).concat(x.key); }));
  left.forEach((x) => {
    if (clues(x).some((w) => text.indexOf(' ' + w + ' ') !== -1 && seen[w].every((k) => k === x.key))) found[x.i] = true;
  });
  return Object.keys(found).map(Number).sort((a, b) => a - b);
}
