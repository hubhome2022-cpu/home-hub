/**
 * Home Hub — calendars.
 *
 * Google Calendar is the source of truth: nothing about events is stored in the Sheet.
 * Which calendars to read comes from Members.calendar_id (one per person) and from
 * Settings: family_calendar_id, plus extra_calendar_ids (read-only extras such as holidays).
 *
 * Times travel as ISO timestamps. All-day events travel as plain dates (YYYY-MM-DD),
 * and their `end` is the day after the last day, the way Google Calendar does it.
 */

var CAL_MAX_DAYS_ = 400;
var CAL_REPEATS_ = ['none', 'daily', 'weekdays', 'weekly', 'biweekly', 'monthly', 'yearly'];

/** The calendars the hub shows, in order: people, Family, extras. */
function calendarSources_() {
  var out = [];
  var seen = {};
  function add(key, kind, member, name, id) {
    id = String(id || '').trim();
    if (!id || seen[id.toLowerCase()]) return;
    seen[id.toLowerCase()] = true;
    out.push({ key: key, kind: kind, member: member, name: name, calendar_id: id });
  }
  allRows_('Members')
    .filter(function (m) { return !m.deleted && m.active !== false; })
    .sort(function (a, b) { return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0); })
    .forEach(function (m) { add(m.id, 'member', m.id, m.name, m.calendar_id); });
  var settings = readSettings_();
  add('family', 'family', '', 'Family', settings.family_calendar_id);
  String(settings.extra_calendar_ids || '').split(',').forEach(function (id, i) {
    add('extra' + (i + 1), 'extra', '', 'Calendar ' + (i + 1), id);
  });
  return out;
}

/** Turns Google's wording into error codes the app knows how to explain. */
function calendarError_(err) {
  if (err && err.code) return err;
  var text = String((err && err.message) || err);
  if (/required permissions|permission to call|authoriz/i.test(text)) {
    return apiError_('needs_permission', 'The Sheet needs permission to use Google Calendar. Run Home Hub › Set up or repair sheet once.');
  }
  if (/not allowed|forbidden|access denied/i.test(text)) {
    return apiError_('read_only', 'The hub can see that calendar but not change it. Share it with "Make changes to events".');
  }
  if (/too many|try again|rate limit|service error|server error|timed out|unavailable/i.test(text)) {
    return apiError_('busy', 'Google Calendar is busy. Trying again shortly.');
  }
  console.error((err && err.stack) || err);
  return apiError_('calendar_error', 'Google Calendar said: ' + text);
}

/** The calendar, or null when it isn't shared with the hub's account. */
function openCalendar_(id) {
  var cal = CalendarApp.getCalendarById(id);
  if (cal) return cal;
  try {
    // Shared with the hub account but not added to its list yet: add it.
    return CalendarApp.subscribeToCalendar(id) || null;
  } catch (err) {
    var e = calendarError_(err);
    if (e.code === 'needs_permission' || e.code === 'busy') throw e;
    return null;
  }
}

function editableCalendar_(key) {
  var source = calendarSources_().filter(function (s) { return s.key === key; })[0];
  if (!source) throw apiError_('unknown_calendar', 'That calendar is no longer set up in the Sheet.');
  if (source.kind === 'extra') throw apiError_('read_only', source.name + ' is view-only on the hub.');
  var cal = openCalendar_(source.calendar_id);
  if (!cal) throw apiError_('not_shared', source.name + '\'s calendar isn\'t shared with the hub\'s Google account.');
  return cal;
}

/* ---------- Dates ---------- */

function calDay_(s, label) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) throw apiError_('bad_value', label + ' must be a date like 2026-10-17.');
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function calTime_(s, label) {
  var d = /^\d{4}-\d{2}-\d{2}T/.test(String(s || '')) ? new Date(s) : null;
  if (!d || isNaN(d.getTime())) throw apiError_('bad_value', label + ' must be a time like 2026-10-17T14:00:00Z.');
  return d;
}

function calYmd_(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

/* ---------- Reading ---------- */

/** Google keeps some descriptions as HTML; the hub shows plain text. */
function plainNotes_(s) {
  return String(s || '')
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '').slice(0, 2000);
}

function eventOut_(ev, sourceKey) {
  var allDay = ev.isAllDayEvent();
  return {
    uid: ev.getId(),
    source: sourceKey,
    title: ev.getTitle(),
    all_day: allDay,
    start: allDay ? calYmd_(ev.getAllDayStartDate()) : ev.getStartTime().toISOString(),
    end: allDay ? calYmd_(ev.getAllDayEndDate()) : ev.getEndTime().toISOString(),
    location: String(ev.getLocation() || ''),
    notes: plainNotes_(ev.getDescription()),
    repeats: ev.isRecurringEvent(),
    guests: ev.getGuestList().length
  };
}

/** Every event from `from` up to (not including) `to`, on every calendar the hub shows. */
function apiCalendarList_(req) {
  var from = calDay_(req.from, '"from"');
  var to = calDay_(req.to, '"to"');
  var days = (to - from) / 864e5;
  if (days <= 0 || days > CAL_MAX_DAYS_) throw apiError_('bad_value', 'Ask for between 1 and ' + CAL_MAX_DAYS_ + ' days.');

  var events = [];
  var sources = calendarSources_().map(function (s) {
    var out = { key: s.key, kind: s.kind, member: s.member, name: s.name, state: 'ok' };
    try {
      var cal = openCalendar_(s.calendar_id);
      if (!cal) { out.state = 'not_shared'; return out; }
      if (s.kind === 'extra') out.name = cal.getName();
      var found = cal.getEvents(from, to).map(function (ev) { return eventOut_(ev, s.key); });
      events = events.concat(found);
    } catch (err) {
      var e = calendarError_(err);
      if (e.code === 'needs_permission') throw e;
      out.state = 'error'; // the app keeps showing its last copy of this one
    }
    return out;
  });
  return { from: req.from, to: req.to, sources: sources, events: events };
}

/* ---------- Writing ---------- */

/**
 * Finds one event. `ref` is { uid and/or hub_id, start, all_day }.
 * hub_id is the app's own id for an event it created before knowing Google's id.
 */
function findEvent_(cal, ref) {
  if (!ref || !ref.start) return null;
  var a = ref.all_day ? calDay_(ref.start, 'start') : calTime_(ref.start, 'start');
  var b = new Date(a.getTime() + (ref.all_day ? 20 * 3600e3 : 60e3));
  var hits = cal.getEvents(a, b).filter(function (ev) {
    if (!(ref.uid && ev.getId() === ref.uid) && !(ref.hub_id && ev.getTag('hub_id') === ref.hub_id)) return false;
    if (!ev.isRecurringEvent()) return true;
    return ev.isAllDayEvent() ? !!ref.all_day && calYmd_(ev.getAllDayStartDate()) === ref.start : ev.getStartTime().getTime() === a.getTime();
  });
  if (hits.length) return hits[0];
  if (ref.uid) {
    // Someone may have moved it since the app last looked. Never guess within a repeating event.
    var ev = cal.getEventById(ref.uid);
    if (ev && !ev.isRecurringEvent()) return ev;
  }
  return null;
}

function cleanEvent_(e) {
  e = e || {};
  var out = {
    source: String(e.source || ''),
    title: String(e.title || '').replace(/^\s+|\s+$/g, '').slice(0, 300),
    all_day: e.all_day === true,
    location: String(e.location || '').slice(0, 500),
    notes: String(e.notes || '').slice(0, 4000),
    repeat: String(e.repeat || 'none'),
    start: String(e.start || ''),
    end: String(e.end || '')
  };
  if (!out.title) throw apiError_('bad_value', 'An event needs a title.');
  if (CAL_REPEATS_.indexOf(out.repeat) === -1) throw apiError_('bad_value', 'repeat must be one of: ' + CAL_REPEATS_.join(', ') + '.');
  out.from = out.all_day ? calDay_(out.start, 'start') : calTime_(out.start, 'start');
  out.to = out.all_day ? calDay_(out.end, 'end') : calTime_(out.end, 'end');
  if (out.to < out.from || (out.all_day && out.to <= out.from)) throw apiError_('bad_value', 'An event can\'t end before it starts.');
  if (e.repeat_until) {
    // Through the end of that day.
    out.until = calDay_(e.repeat_until, 'repeat_until');
    out.until.setHours(23, 59, 59);
  }
  return out;
}

function recurrence_(e) {
  var W = CalendarApp.Weekday;
  var r = CalendarApp.newRecurrence();
  var rule;
  if (e.repeat === 'daily') rule = r.addDailyRule();
  else if (e.repeat === 'weekdays') rule = r.addWeeklyRule().onlyOnWeekdays([W.MONDAY, W.TUESDAY, W.WEDNESDAY, W.THURSDAY, W.FRIDAY]);
  else if (e.repeat === 'weekly') rule = r.addWeeklyRule();
  else if (e.repeat === 'biweekly') rule = r.addWeeklyRule().interval(2);
  else if (e.repeat === 'monthly') rule = r.addMonthlyRule();
  else rule = r.addYearlyRule();
  return e.until ? rule.until(e.until) : rule;
}

function createEvent_(cal, e, hubId) {
  var opts = {};
  if (e.location) opts.location = e.location;
  if (e.notes) opts.description = e.notes;
  var made;
  if (e.repeat !== 'none') {
    made = e.all_day
      ? cal.createAllDayEventSeries(e.title, e.from, recurrence_(e), opts)
      : cal.createEventSeries(e.title, e.from, e.to, recurrence_(e), opts);
  } else {
    made = e.all_day
      ? cal.createAllDayEvent(e.title, e.from, e.to, opts)
      : cal.createEvent(e.title, e.from, e.to, opts);
  }
  if (hubId) {
    // Lets a retry after a dropped connection find this event instead of adding a second one.
    try { made.setTag('hub_id', hubId); } catch (err) { console.warn(err); }
  }
  return made.getId();
}

/**
 * Adds or changes an event.
 *   event:   { source, title, all_day, start, end, location, notes, repeat, repeat_until }
 *   hub_id:  the app's id for a new event (also sent when an event moves to another calendar)
 *   was:     for a change: { source, uid, hub_id, start, all_day } as the app last saw it
 *   changed: for a change: which of title, time, location, notes, repeat to touch
 *   scope:   'one' (default) or 'all' for every event in a repeating series
 */
function apiCalendarUpsert_(req) {
  var e = cleanEvent_(req.event);
  var hubId = /^[a-z0-9_]{6,40}$/.test(String(req.hub_id || '')) ? String(req.hub_id) : '';
  return withLock_(function () {
    try {
      var cal = editableCalendar_(e.source);
      var was = req.was;
      if (!was || was.source !== e.source) {
        var copy = hubId ? findEvent_(cal, { hub_id: hubId, start: e.start, all_day: e.all_day }) : null;
        var old = null;
        var oldCal = null;
        if (was) {
          oldCal = editableCalendar_(was.source);
          old = findEvent_(oldCal, was);
          if (!old && !copy) throw apiError_('not_found', 'That event isn\'t on the calendar any more.');
          if (old && (old.isRecurringEvent() || old.getGuestList().length)) {
            throw apiError_('cant_move', 'Repeating events and events with guests can only change calendars in Google Calendar.');
          }
        }
        var uid = copy ? copy.getId() : createEvent_(cal, e, hubId);
        if (old) old.deleteEvent();
        return { uid: uid };
      }

      var ev = findEvent_(cal, was) || findEvent_(cal, { uid: was.uid, hub_id: was.hub_id, start: e.start, all_day: e.all_day });
      if (!ev) throw apiError_('not_found', 'That event isn\'t on the calendar any more.');
      var changed = req.changed || ['title', 'time', 'location', 'notes'];
      var has = function (f) { return changed.indexOf(f) !== -1; };
      var repeats = ev.isRecurringEvent();
      var all = req.scope === 'all' && repeats;
      if (all && (has('time') || has('repeat'))) throw apiError_('bad_value', 'Change the time of a whole series in Google Calendar.');
      var target = all ? ev.getEventSeries() : ev;
      if (has('title')) target.setTitle(e.title);
      if (has('location')) target.setLocation(e.location);
      if (has('notes')) target.setDescription(e.notes);
      if (has('repeat') && !repeats && e.repeat !== 'none') {
        if (e.all_day) ev.getEventSeries().setRecurrence(recurrence_(e), e.from);
        else ev.getEventSeries().setRecurrence(recurrence_(e), e.from, e.to);
      } else if (has('time')) {
        if (e.all_day) ev.setAllDayDates(e.from, e.to);
        else ev.setTime(e.from, e.to);
      }
      return { uid: ev.getId() };
    } catch (err) {
      throw calendarError_(err);
    }
  });
}

/** Deletes one event, or with scope 'all' its whole series. Already gone counts as done. */
function apiCalendarDelete_(req) {
  if (!req.was) throw apiError_('bad_value', 'Say which event to delete.');
  return withLock_(function () {
    try {
      var ev = findEvent_(editableCalendar_(req.was.source), req.was);
      if (ev) {
        if (req.scope === 'all' && ev.isRecurringEvent()) ev.getEventSeries().deleteEventSeries();
        else ev.deleteEvent();
      }
      return { deleted: true };
    } catch (err) {
      throw calendarError_(err);
    }
  });
}

/* ---------- Home Hub › Check calendars ---------- */

function checkCalendars() {
  var lines = calendarSources_().map(function (s) {
    var cal = openCalendar_(s.calendar_id);
    if (!cal) return '✗ ' + s.name + ': not shared with this Google account yet (' + s.calendar_id + ')';
    var now = new Date();
    var n = cal.getEvents(now, new Date(now.getTime() + 30 * 864e5)).length;
    return '✓ ' + s.name + ': connected, ' + n + ' event(s) in the next 30 days';
  });
  var text = lines.length ? lines.join('\n')
    : 'No calendars are set up yet.\n\nPut each person\'s Gmail address in Members › calendar_id, and the Family calendar\'s ID in Settings › family_calendar_id.';
  SpreadsheetApp.getUi().alert('Calendars', text, SpreadsheetApp.getUi().ButtonSet.OK);
}
