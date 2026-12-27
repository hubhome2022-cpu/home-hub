/**
 * Home Hub — SmartThings (optional, off until you connect it).
 *
 * Samsung charges for this connection: its Developer plan, about $5 a month. Without it the
 * Devices screen still works as a page of shortcuts, and nothing in this file runs.
 *
 * To turn it on: Home Hub › Connect SmartThings. The client ID, client secret and sign-in are
 * kept in this script's properties. They never go to the app, the Sheet or a log.
 *
 * The plan allows 100,000 requests a month. One request reads every device, answers are
 * shared for 20 seconds, and the app only asks while the Devices screen is open.
 */

var ST_API_ = 'https://api.smartthings.com/v1';
var ST_OAUTH_ = 'https://api.smartthings.com/oauth';
var ST_SCOPES_ = 'r:devices:* x:devices:* r:locations:* r:scenes:* x:scenes:*';
var ST_CACHE_SEC_ = 20;
var ST_NAMES_SEC_ = 6 * 3600;
var ST_PROPS_ = ['ST_CLIENT_ID', 'ST_CLIENT_SECRET', 'ST_ACCESS', 'ST_REFRESH', 'ST_EXPIRES', 'ST_STATE'];

function stProps_() { return PropertiesService.getScriptProperties(); }

/* ---------- Reading devices (plain code, covered by tests/) ---------- */

var ST_KINDS_ = {
  light: 'light', smartlock: 'lock', thermostat: 'thermostat', airconditioner: 'thermostat', television: 'tv', refrigerator: 'fridge', washer: 'washer',
  dryer: 'dryer', dishwasher: 'dishwasher', garagedoor: 'garage', camera: 'camera', smartplug: 'plug', contactsensor: 'contact',
  motionsensor: 'motion', leaksensor: 'leak', 'switch': 'switch'
};
/** The hub's own box, phones used for presence and similar: nothing to see or do. */
var ST_SKIP_ = { hub: true, mobilepresence: true, bridges: true, remotecontroller: true, wifirouter: true };

/** One device from GET /devices?includeStatus=true, cut down to what a tile needs. null = leave it out. */
function stDevice_(raw, rooms) {
  var parts = raw.components || [];
  var main = null;
  for (var p = 0; p < parts.length; p++) if (parts[p].id === 'main') main = parts[p];
  main = main || parts[0] || {};
  var cat = main.categories && main.categories[0] ? String(main.categories[0].name).toLowerCase() : '';
  if (ST_SKIP_[cat]) return null;

  function read(part, cap, attr) {
    var caps = (part && part.capabilities) || [];
    for (var i = 0; i < caps.length; i++) {
      if (caps[i].id !== cap) continue;
      var s = caps[i].status && caps[i].status[attr];
      return s && s.value !== null && s.value !== undefined ? s.value : undefined;
    }
    return undefined;
  }
  function has(cap) {
    var caps = main.capabilities || [];
    for (var i = 0; i < caps.length; i++) if (caps[i].id === cap) return true;
    return false;
  }
  function num(v) { return v === undefined || v === '' || isNaN(Number(v)) ? undefined : Number(v); }

  var kind = ST_KINDS_[cat] || (has('lock') ? 'lock' : has('doorControl') ? 'garage' : has('waterSensor') ? 'leak' : has('contactSensor') ? 'contact'
    : has('motionSensor') ? 'motion' : has('switchLevel') ? 'light' : has('switch') ? 'switch' : has('temperatureMeasurement') ? 'temperature' : 'other');
  var d = { id: raw.deviceId, name: raw.label || raw.name || 'Device', room: (rooms && rooms[raw.roomId]) || '', kind: kind };
  if (raw.healthState && raw.healthState.state === 'OFFLINE') d.online = false;

  var on = read(main, 'switch', 'switch');
  if (on !== undefined && { light: 1, 'switch': 1, plug: 1, tv: 1, other: 1 }[kind]) d.on = on === 'on';
  if (kind === 'light') {
    d.level = num(read(main, 'switchLevel', 'level'));
    d.color_temp = num(read(main, 'colorTemperature', 'colorTemperature'));
    var range = read(main, 'colorTemperature', 'colorTemperatureRange');
    if (range && range.minimum) d.ct_range = [range.minimum, range.maximum];
  }
  if (kind === 'lock') d.lock = read(main, 'lock', 'lock');
  if (kind === 'garage') d.door = read(main, 'doorControl', 'door');
  if (kind === 'contact' || kind === 'fridge') d.contact = read(main, 'contactSensor', 'contact');
  if (kind === 'motion') d.motion = read(main, 'motionSensor', 'motion');
  if (kind === 'leak') d.water = read(main, 'waterSensor', 'water');
  if (kind === 'thermostat' || kind === 'temperature') d.temp = num(read(main, 'temperatureMeasurement', 'temperature'));
  if (kind === 'thermostat') {
    d.heat = num(read(main, 'thermostatHeatingSetpoint', 'heatingSetpoint'));
    d.cool = num(read(main, 'thermostatCoolingSetpoint', 'coolingSetpoint'));
    d.mode = read(main, 'thermostatMode', 'thermostatMode');
    d.modes = read(main, 'thermostatMode', 'supportedThermostatModes');
  }
  if (kind === 'washer' || kind === 'dryer' || kind === 'dishwasher') {
    d.job = read(main, kind + 'OperatingState', 'machineState');
    if (d.job === 'run') d.until = read(main, kind + 'OperatingState', 'completionTime');
  }
  if (kind === 'fridge') {
    for (p = 0; p < parts.length; p++) {
      var t = num(read(parts[p], 'temperatureMeasurement', 'temperature'));
      if (t === undefined) t = num(read(parts[p], 'thermostatCoolingSetpoint', 'coolingSetpoint'));
      if (t !== undefined && (parts[p].id === 'cooler' || parts[p].id === 'freezer')) d[parts[p].id === 'cooler' ? 'fridge' : 'freezer'] = t;
    }
  }
  return d;
}

/** Turns the app's command into SmartThings' wording, or throws if it makes no sense. */
function stCommand_(name, value) {
  function whole(lo, hi) {
    var n = Math.round(Number(value));
    if (value === '' || value === null || value === undefined || isNaN(n) || n < lo || n > hi) throw apiError_('bad_value', 'That setting is out of range.');
    return n;
  }
  var plain = { on: 'switch', off: 'switch', lock: 'lock', unlock: 'lock', open: 'doorControl', close: 'doorControl' };
  if (plain.hasOwnProperty(name)) return { component: 'main', capability: plain[name], command: name, arguments: [] };
  if (name === 'level') return { component: 'main', capability: 'switchLevel', command: 'setLevel', arguments: [whole(0, 100)] };
  if (name === 'color_temp') return { component: 'main', capability: 'colorTemperature', command: 'setColorTemperature', arguments: [whole(1000, 10000)] };
  if (name === 'heat') return { component: 'main', capability: 'thermostatHeatingSetpoint', command: 'setHeatingSetpoint', arguments: [whole(4, 90)] };
  if (name === 'cool') return { component: 'main', capability: 'thermostatCoolingSetpoint', command: 'setCoolingSetpoint', arguments: [whole(4, 95)] };
  if (name === 'mode' && /^[a-z ]{1,30}$/i.test(String(value))) return { component: 'main', capability: 'thermostatMode', command: 'setThermostatMode', arguments: [String(value)] };
  throw apiError_('bad_command', 'The hub doesn\'t know that command.');
}

/* ---------- Signing in ---------- */

function stTokenRequest_(fields) {
  var props = stProps_();
  var id = props.getProperty('ST_CLIENT_ID');
  var res = UrlFetchApp.fetch(ST_OAUTH_ + '/token', {
    method: 'post', muteHttpExceptions: true, payload: Object.assign({ client_id: id }, fields),
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(id + ':' + props.getProperty('ST_CLIENT_SECRET')) }
  });
  var code = res.getResponseCode();
  if (code === 200) {
    var t = JSON.parse(res.getContentText());
    // Each refresh token works once, so the new pair is saved together, straight away.
    props.setProperties({ ST_ACCESS: t.access_token, ST_REFRESH: t.refresh_token, ST_EXPIRES: String(Date.now() + (Number(t.expires_in) || 86400) * 1000) });
    return t.access_token;
  }
  if (code === 400 || code === 401) {
    props.deleteProperty('ST_ACCESS');
    props.deleteProperty('ST_REFRESH');
    throw apiError_('signed_out', 'SmartThings needs you to sign in again.');
  }
  throw apiError_('busy', 'SmartThings isn\'t answering right now.');
}

/** A working access token. `force` renews it even if it hasn't run out. */
function stToken_(force) {
  var props = stProps_();
  var fresh = function () {
    return props.getProperty('ST_ACCESS') && Number(props.getProperty('ST_EXPIRES')) - Date.now() > 10 * 60000 ? props.getProperty('ST_ACCESS') : '';
  };
  var before = props.getProperty('ST_ACCESS');
  if (!force && fresh()) return fresh();
  return withLock_(function () {
    // Another request may have renewed it while this one waited.
    if (fresh() && (!force || props.getProperty('ST_ACCESS') !== before)) return fresh();
    var refresh = props.getProperty('ST_REFRESH');
    if (!refresh) throw apiError_('signed_out', 'SmartThings isn\'t signed in.');
    return stTokenRequest_({ grant_type: 'refresh_token', refresh_token: refresh });
  });
}

/** One request to SmartThings. Renews the sign-in once if it was turned away. */
function stFetch_(path, method, body) {
  var send = function (token) {
    var opts = { method: method || 'get', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } };
    if (body) { opts.contentType = 'application/json'; opts.payload = JSON.stringify(body); }
    return UrlFetchApp.fetch(path.indexOf('https://') === 0 ? path : ST_API_ + path, opts);
  };
  var res = send(stToken_(false));
  if (res.getResponseCode() === 401) res = send(stToken_(true));
  var code = res.getResponseCode();
  if (code >= 200 && code < 300) return JSON.parse(res.getContentText() || '{}');
  if (code === 429) throw apiError_('busy', 'SmartThings is getting too many requests. Trying again shortly.');
  if (code === 401) throw apiError_('signed_out', 'SmartThings needs you to sign in again.');
  if (code === 402 || code === 403) throw apiError_('not_allowed', 'SmartThings refused that. Check that the Developer plan is active.');
  if (code >= 500) throw apiError_('busy', 'SmartThings isn\'t answering right now.');
  throw apiError_('smartthings_error', 'SmartThings couldn\'t do that (error ' + code + ').');
}

/** Every item of a SmartThings list, following its pages (which only ever lead back to SmartThings). */
function stList_(path) {
  var out = [];
  for (var page = 0; path && page < 10; page++) {
    var res = stFetch_(path);
    out = out.concat(res.items || []);
    var next = res._links && res._links.next && res._links.next.href;
    path = next && next.indexOf('https://api.smartthings.com/') === 0 ? next : '';
  }
  return out;
}

/** Room names and scenes change rarely, so they're looked up every few hours. */
function stNames_() {
  var cache = CacheService.getScriptCache();
  var saved = cache.get('st:names');
  if (saved) return JSON.parse(saved);
  var rooms = {};
  stList_('/locations').forEach(function (l) {
    stList_('/locations/' + l.locationId + '/rooms').forEach(function (r) { rooms[r.roomId] = r.name; });
  });
  var scenes = stList_('/scenes').map(function (s) { return { id: s.sceneId, name: s.sceneName }; });
  var names = { rooms: rooms, scenes: scenes };
  try { cache.put('st:names', JSON.stringify(names), ST_NAMES_SEC_); } catch (e) { /* too big to keep: just asks again */ }
  return names;
}

/* ---------- Actions ---------- */

/** { state: 'off' | 'signed_out' | 'ok', devices, scenes } */
function apiHomeDevices_(req) {
  var props = stProps_();
  // The app knows this script's own address; signing in to SmartThings needs it.
  if (/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(req.hub_url || '')) && props.getProperty('WEB_APP_URL') !== req.hub_url) {
    props.setProperty('WEB_APP_URL', req.hub_url);
  }
  if (!props.getProperty('ST_CLIENT_ID')) return { state: 'off', devices: [], scenes: [] };
  if (!props.getProperty('ST_REFRESH')) return { state: 'signed_out', devices: [], scenes: [] };

  var cache = CacheService.getScriptCache();
  var saved = req.fresh === true ? null : cache.get('st:devices');
  if (saved) return JSON.parse(saved);
  try {
    var names = stNames_();
    var devices = stList_('/devices?includeStatus=true&includeHealth=true')
      .map(function (d) { return stDevice_(d, names.rooms); }).filter(Boolean);
    var out = { state: 'ok', devices: devices, scenes: names.scenes };
    try { cache.put('st:devices', JSON.stringify(out), ST_CACHE_SEC_); } catch (e) { /* too big to keep */ }
    return out;
  } catch (err) {
    if (err.code === 'signed_out') return { state: 'signed_out', devices: [], scenes: [] };
    throw err;
  }
}

/** Runs a scene ({ scene_id }) or sends one command ({ device_id, command, value }). */
function apiHomeCommand_(req) {
  var id = String(req.scene_id || req.device_id || '');
  if (!/^[\w-]{1,64}$/.test(id)) throw apiError_('bad_id', 'Say which device or scene.');
  if (req.scene_id) stFetch_('/scenes/' + id + '/execute', 'post', {});
  else stFetch_('/devices/' + id + '/commands', 'post', { commands: [stCommand_(String(req.command), req.value)] });
  CacheService.getScriptCache().remove('st:devices');
  return { sent: true };
}

/** Nightly: renews the sign-in, which otherwise runs out after 30 days without use. */
function stKeepSignedIn_() {
  if (!stProps_().getProperty('ST_REFRESH')) return;
  try { stToken_(true); } catch (e) { console.warn('SmartThings: ' + e.message); }
}

/* ---------- Menu: connect and disconnect ---------- */

function connectSmartThings() {
  var ui = SpreadsheetApp.getUi();
  var props = stProps_();
  var url = props.getProperty('WEB_APP_URL');
  if (!url) {
    ui.alert('Connect SmartThings', 'First open the Devices screen in Home Hub once, so the hub knows its own address. Then run this again.', ui.ButtonSet.OK);
    return;
  }
  if (!props.getProperty('ST_CLIENT_ID')) {
    var ok = ui.alert('Connect SmartThings',
      'Samsung charges for this: its Developer plan, about $5 a month.\n\n' +
      'If you want it, go to developer.smartthings.com/console, choose Service Integrations, sign up for the Developer plan and register an app with:\n\n' +
      'Name: Home Hub\nRedirect URI: ' + url + '\nScopes: ' + ST_SCOPES_ + '\n\n' +
      'It gives you a Client ID and a Client Secret. Have them ready, then click OK.', ui.ButtonSet.OK_CANCEL);
    if (ok !== ui.Button.OK) return;
    var id = ui.prompt('Client ID', 'Paste the Client ID from SmartThings.', ui.ButtonSet.OK_CANCEL);
    if (id.getSelectedButton() !== ui.Button.OK || !trim_(id.getResponseText())) return;
    var secret = ui.prompt('Client Secret', 'Paste the Client Secret. It stays in this script and isn\'t shown again.', ui.ButtonSet.OK_CANCEL);
    if (secret.getSelectedButton() !== ui.Button.OK || !trim_(secret.getResponseText())) return;
    props.setProperties({ ST_CLIENT_ID: trim_(id.getResponseText()), ST_CLIENT_SECRET: trim_(secret.getResponseText()) });
  }
  // A one-time code ties the answer to this request; it's good for 15 minutes.
  var state = Utilities.getUuid().replace(/-/g, '');
  props.setProperty('ST_STATE', state + ':' + (Date.now() + 15 * 60000));
  var link = ST_OAUTH_ + '/authorize?response_type=code&client_id=' + encodeURIComponent(props.getProperty('ST_CLIENT_ID')) +
    '&scope=' + encodeURIComponent(ST_SCOPES_) + '&redirect_uri=' + encodeURIComponent(url) + '&state=' + state;
  ui.showModalDialog(HtmlService.createHtmlOutput(
    '<div style="font:16px/1.5 sans-serif"><p>Sign in with your Samsung account and choose what the hub may use.</p>' +
    '<p><a href="' + link.replace(/&/g, '&amp;') + '" target="_blank" rel="noopener">Sign in to SmartThings</a></p></div>').setWidth(420).setHeight(170), 'Connect SmartThings');
}

function disconnectSmartThings() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Disconnect SmartThings?', 'The hub forgets its SmartThings sign-in. This doesn\'t cancel Samsung\'s plan; do that at developer.smartthings.com/console.',
    ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  ST_PROPS_.forEach(function (k) { stProps_().deleteProperty(k); });
  CacheService.getScriptCache().removeAll(['st:devices', 'st:names']);
  ui.alert('Home Hub', 'SmartThings is disconnected.', ui.ButtonSet.OK);
}

/** SmartThings sends the browser back here after sign-in (see doGet). */
function stFinishSignIn_(params) {
  var saved = String(stProps_().getProperty('ST_STATE') || '').split(':');
  var good = saved[0] && params.state === saved[0] && Date.now() < Number(saved[1]);
  var text;
  if (!good) {
    text = 'That sign-in link has expired. In the Sheet, run Home Hub › Connect SmartThings again.';
  } else {
    stProps_().deleteProperty('ST_STATE');
    if (!params.code) {
      text = 'SmartThings wasn\'t connected. You can try again from the Sheet: Home Hub › Connect SmartThings.';
    } else {
      try {
        withLock_(function () {
          stTokenRequest_({ grant_type: 'authorization_code', code: params.code, redirect_uri: stProps_().getProperty('WEB_APP_URL') });
        });
        CacheService.getScriptCache().removeAll(['st:devices', 'st:names']);
        text = 'SmartThings is connected. You can close this tab and open Devices on the hub.';
      } catch (err) {
        text = 'SmartThings didn\'t accept the sign-in. Check the Client ID and Client Secret, then run Home Hub › Connect SmartThings again.';
      }
    }
  }
  return HtmlService.createHtmlOutput('<p style="font:18px/1.5 sans-serif;max-width:32em;margin:3em auto;padding:0 1em">' + text + '</p>').setTitle('Home Hub');
}
