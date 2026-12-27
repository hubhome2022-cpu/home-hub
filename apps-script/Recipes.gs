/**
 * Home Hub — "Add by link".
 *
 * Opens a recipe page and reads the recipe data most sites publish for search
 * engines (schema.org Recipe, as JSON-LD). Nothing is saved here: the app shows
 * the result for a quick review and saves it like any other recipe.
 */

function apiImportUrl_(req) {
  var url = String(req.url || '').trim();
  if (!/^https?:\/\/[^\/\s]+\.[^\/\s]+/i.test(url) || url.length > 2000) throw apiError_('bad_url', 'That is not a web address.');
  var res;
  try {
    res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { Accept: 'text/html' } });
  } catch (e) {
    if (/permission|authoriz/i.test(String(e && e.message))) throw apiError_('needs_permission', 'The Sheet needs permission to open web pages. Run Home Hub › Set up or repair sheet once.');
    throw apiError_('blocked', 'That page could not be opened.');
  }
  if (res.getResponseCode() >= 400) throw apiError_('blocked', 'That site answered with an error (' + res.getResponseCode() + ').');
  var recipe = readRecipePage_(res.getContentText());
  if (!recipe) throw apiError_('no_recipe', 'No recipe data on that page.');
  recipe.source_url = url;
  return { recipe: recipe };
}

/** Page HTML -> recipe fields, or null. No Google services here, so tests can run it. */
function readRecipePage_(page) {
  var best = null;
  var re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  var m;
  while ((m = re.exec(page))) {
    var data = null;
    try {
      data = JSON.parse(m[1]);
    } catch (e) {
      // Some sites leave raw line breaks inside their text.
      try { data = JSON.parse(m[1].replace(/[\x00-\x1f]/g, ' ')); } catch (e2) { continue; }
    }
    ldObjects_(data, []).forEach(function (o) {
      if (ldTypes_(o).indexOf('Recipe') === -1 || !(o.recipeIngredient || o.recipeInstructions)) return;
      if (!best || ldArray_(o.recipeIngredient).length > ldArray_(best.recipeIngredient).length) best = o;
    });
  }
  if (!best) return null;
  var ingredients = typeof best.recipeIngredient === 'string' ? best.recipeIngredient.split('\n') : ldArray_(best.recipeIngredient);
  var prep = ldMinutes_(best.prepTime);
  var cook = ldMinutes_(best.cookTime);
  var total = ldMinutes_(best.totalTime);
  if (!cook && total > prep) cook = total - prep;
  return {
    title: ldText_(best.name).slice(0, 200),
    image_url: ldImage_(best.image),
    servings: ldServings_(best.recipeYield),
    prep_min: prep || '',
    cook_min: cook || '',
    tags: '',
    ingredients: ingredients.map(ldText_).filter(Boolean).join('\n'),
    steps: ldSteps_(best.recipeInstructions).join('\n')
  };
}

function ldArray_(v) {
  if (v === undefined || v === null || v === '') return [];
  return Object.prototype.toString.call(v) === '[object Array]' ? v : [v];
}

function ldTypes_(o) { return ldArray_(o['@type']); }

function ldObjects_(v, out) {
  if (!v || typeof v !== 'object') return out;
  if (Object.prototype.toString.call(v) === '[object Array]') {
    v.forEach(function (x) { ldObjects_(x, out); });
    return out;
  }
  out.push(v);
  Object.keys(v).forEach(function (k) { ldObjects_(v[k], out); });
  return out;
}

var ENTITIES_ = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', eacute: 'é', ntilde: 'ñ', times: '×', hellip: '…' };

function ldDecode_(s) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, function (all, code) {
    if (code.charAt(0) !== '#') return ENTITIES_[code] || ENTITIES_[code.toLowerCase()] || all;
    var n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return n > 0 && n < 65536 ? String.fromCharCode(n) : all;
  });
}

function ldText_(v) {
  if (v === undefined || v === null || typeof v === 'object') return '';
  var s = ldDecode_(ldDecode_(String(v))); // some sites encode twice
  return s.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, ' ').replace(/<[^>]+>/g, '').replace(/[\u00a0\u200b]/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
}

function ldImage_(v) {
  v = ldArray_(v)[0];
  if (v && typeof v === 'object') v = ldArray_(v.url || v.contentUrl)[0];
  v = String(v || '');
  return /^https?:\/\//i.test(v) ? v : '';
}

/** "PT1H30M" -> 90 */
function ldMinutes_(v) {
  var m = /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(String(v || '').replace(/\s/g, ''));
  if (!m) return 0;
  return Math.round(Number(m[1] || 0) * 1440 + Number(m[2] || 0) * 60 + Number(m[3] || 0) + Number(m[4] || 0) / 60);
}

function ldServings_(v) {
  var m = /\d+/.exec(ldArray_(v).join(' '));
  return m ? Number(m[0]) : '';
}

function ldSteps_(v) {
  if (typeof v === 'string') {
    return ldDecode_(v).split(/<\/li>|<\/p>|<br\s*\/?>|\r?\n/i).map(ldText_).filter(Boolean);
  }
  var out = [];
  ldArray_(v).forEach(function (s) {
    if (typeof s === 'string') { out = out.concat(ldSteps_(s)); return; }
    if (!s || typeof s !== 'object') return;
    if (s.itemListElement && !s.text) { out = out.concat(ldSteps_(s.itemListElement)); return; }
    var t = ldText_(s.text || s.name || s.description);
    if (t) out.push(t);
  });
  return out;
}
