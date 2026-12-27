// Weather from Open-Meteo (free, no key). The town is picked once in Settings and kept in
// the Sheet, so every device shows the same place. The last forecast stays on the device.
import * as store from './store.js';
import { setSun } from './device.js';
import { ymdOf } from './meals.js';

const META = 'weather';
const REFRESH_MS = 30 * 60000;
const STALE_MS = 3 * 3600000;
let lastTry = 0;
let demo = null;

export function initWeather(demoWeather) { demo = demoWeather || null; tellSun(); }

export function weatherPlace() {
  const lat = Number(store.setting('latitude', ''));
  const lon = Number(store.setting('longitude', ''));
  return store.setting('latitude', '') !== '' && isFinite(lat) && isFinite(lon) ? { lat: lat, lon: lon } : null;
}

export async function refreshWeather(force) {
  const place = weatherPlace();
  if (!place) return;
  const old = store.getMeta(META);
  const moved = !old || old.lat !== place.lat || old.lon !== place.lon;
  if (!force && !moved && Date.now() - Math.max(lastTry, Date.parse(old.at) || 0) < REFRESH_MS) return;
  if (moved && !force && Date.now() - lastTry < 60000) return;
  lastTry = Date.now();
  const data = demo ? demo() : await fetchForecast(place);
  await store.setShared(META, Object.assign({ at: new Date().toISOString(), lat: place.lat, lon: place.lon }, data));
  tellSun();
}

async function fetchForecast(place) {
  const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + place.lat + '&longitude=' + place.lon +
    '&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset' +
    '&temperature_unit=fahrenheit&timezone=auto&forecast_days=7', { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error('Weather answered ' + res.status);
  return readForecast(await res.json());
}

export function readForecast(j) {
  const d = j.daily;
  return {
    temp: Math.round(j.current.temperature_2m), code: j.current.weather_code, isDay: j.current.is_day === 1,
    days: d.time.map((t, i) => ({ date: t, code: d.weather_code[i], hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]), sunrise: d.sunrise[i], sunset: d.sunset[i] }))
  };
}

/** What to show now: { now: { temp, sky, icon } | null, today, next: [days after today] }, or null. */
export function weather(now) {
  const w = store.getMeta(META);
  const place = weatherPlace();
  if (!w || !place || w.lat !== place.lat || w.lon !== place.lon) return null;
  const today = ymdOf(now);
  const days = w.days.filter((d) => d.date >= today).map((d) => Object.assign({}, d, sky(d.code, true)));
  if (!days.length) return null;
  const fresh = now - new Date(w.at) < STALE_MS;
  return { now: fresh ? Object.assign({ temp: w.temp }, sky(w.code, w.isDay)) : null, today: days[0].date === today ? days[0] : null, next: days.filter((d) => d.date > today) };
}

/** Weather code (WMO) -> words and an icon. */
export function sky(code, day) {
  if (code === 0) return { sky: day ? 'Sunny' : 'Clear', icon: day ? 'sun' : 'moon' };
  if (code === 1) return { sky: day ? 'Mostly sunny' : 'Mostly clear', icon: day ? 'partly' : 'moon' };
  if (code === 2) return { sky: 'Partly cloudy', icon: day ? 'partly' : 'cloud' };
  if (code === 3) return { sky: 'Cloudy', icon: 'cloud' };
  if (code === 45 || code === 48) return { sky: 'Foggy', icon: 'fog' };
  if (code >= 51 && code <= 55) return { sky: 'Drizzle', icon: 'rain' };
  if (code === 56 || code === 57 || code === 66 || code === 67) return { sky: 'Icy rain', icon: 'rain' };
  if (code >= 61 && code <= 65) return { sky: 'Rain', icon: 'rain' };
  if (code >= 80 && code <= 82) return { sky: 'Showers', icon: 'rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { sky: 'Snow', icon: 'snow' };
  if (code >= 95) return { sky: 'Storms', icon: 'storm' };
  return { sky: 'Cloudy', icon: 'cloud' };
}

function tellSun() {
  const w = store.getMeta(META);
  const d = w && weatherPlace() ? w.days.find((x) => x.date === ymdOf(new Date())) : null;
  setSun(d ? { sunrise: new Date(d.sunrise), sunset: new Date(d.sunset) } : null);
}

/** Keeps sunset right after midnight without waiting for the next forecast. */
export function updateSun() { tellSun(); }

/** Towns matching a name, for the Settings screen. */
export async function findTown(name) {
  const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=8&name=' + encodeURIComponent(name.trim()), { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error('The weather service answered ' + res.status);
  return ((await res.json()).results || []).map((t) => ({
    name: t.name, region: [t.admin2 && t.admin2 !== t.name ? t.admin2 : '', t.admin1, t.country_code].filter(Boolean).join(', '),
    lat: Math.round(t.latitude * 100) / 100, lon: Math.round(t.longitude * 100) / 100
  }));
}
