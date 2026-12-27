// Project photos. They're shrunk on the phone, kept on the device, and stored privately in the
// hub account's Drive. A project lists them as "hub:<id>"; the picture itself is only ever
// handed out by the Sheet's script to a device that has the household key.
import * as store from './store.js';

const MAX_SIDE = 1280;
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
let api = null;
let dbName = '';
let opening = null;
const loaded = new Map();  // id -> data URL
const loading = new Map(); // id -> Promise

export function initPhotos(name, call) { dbName = name + '-photos'; api = call; }

function open() {
  if (!opening) {
    opening = new Promise((resolve) => {
      if (!('indexedDB' in window)) { resolve(null); return; }
      const r = indexedDB.open(dbName, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null); // no storage: photos load from the hub each time
    });
  }
  return opening;
}

async function keep(id, data) {
  loaded.set(id, data);
  const db = await open();
  if (db) db.transaction('photos', 'readwrite').objectStore('photos').put({ id: id, data: data });
}

async function saved(id) {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const r = db.transaction('photos', 'readonly').objectStore('photos').get(id);
    r.onsuccess = () => resolve(r.result ? r.result.data : null);
    r.onerror = () => resolve(null);
  });
}

export const isHubPhoto = (ref) => /^hub:pho_[a-z0-9]{10}$/.test(ref);

/** The picture if it's already in memory (so it can show on the first draw). */
export function photoNow(ref) { return isHubPhoto(ref) ? loaded.get(ref.slice(4)) || '' : /^https:\/\//.test(ref) ? ref : ''; }

/** Loads a photo: from memory, this device, or the hub. */
export function loadPhoto(ref) {
  if (!isHubPhoto(ref)) return Promise.resolve(photoNow(ref));
  const id = ref.slice(4);
  if (loaded.has(id)) return Promise.resolve(loaded.get(id));
  if (!loading.has(id)) {
    const work = saved(id).then(async (mine) => {
      if (mine) { loaded.set(id, mine); return mine; }
      const res = await api('photos.get', { id: id });
      const data = 'data:image/jpeg;base64,' + res.data;
      await keep(id, data);
      return data;
    });
    loading.set(id, work);
    const forget = () => loading.delete(id);
    work.then(forget, forget);
  }
  return loading.get(id);
}

/** Shrinks a picture from the camera or gallery and queues it for the hub. Returns its reference. */
export async function addPhoto(file, who) {
  const data = await shrink(file);
  const bytes = new Uint8Array(10);
  window.crypto.getRandomValues(bytes);
  const id = 'pho_' + Array.from(bytes).map((b) => ALPHABET[b % ALPHABET.length]).join('');
  await keep(id, data);
  store.queueCall('photos.add', { id: id, data: data.slice(data.indexOf(',') + 1) }, who);
  return 'hub:' + id;
}

export function deletePhoto(ref, who) {
  if (isHubPhoto(ref)) store.queueCall('photos.delete', { id: ref.slice(4) }, who);
}

function shrink(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file isn\'t a picture this device can read.')); };
    img.src = url;
  });
}
