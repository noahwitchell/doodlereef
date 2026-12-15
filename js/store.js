// Creatures + decorations live in IndexedDB (images are PNG data URLs).
const DB = 'doodlereef', ST = 'items';
let dbp;
function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains(ST)) d.createObjectStore(ST, { keyPath: 'id' });
      if (!d.objectStoreNames.contains('backups')) d.createObjectStore('backups', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function run(mode, fn, name = ST) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(name, mode);
    const req = fn(t.objectStore(name));
    t.oncomplete = () => res(req ? req.result : undefined);
    t.onerror = () => rej(t.error);
  });
}
export const store = {
  all: () => run('readonly', s => s.getAll()),
  put: item => run('readwrite', s => { s.put(item); }),
  del: id => run('readwrite', s => { s.delete(id); }),
};
// Daily snapshots of everything, kept inside the app (last 7).
export const backups = {
  all: () => run('readonly', s => s.getAll(), 'backups'),
  put: b => run('readwrite', s => { s.put(b); }, 'backups'),
  del: id => run('readwrite', s => { s.delete(id); }, 'backups'),
};

const SKEY = 'doodlereef.settings';
export const settings = Object.assign({ hoop: false, seeded: false }, JSON.parse(localStorage.getItem(SKEY) || '{}'));
export function saveSettings() { localStorage.setItem(SKEY, JSON.stringify(settings)); }

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const MOVES = [
  { id: 'spin', label: 'Barrel roll' },
  { id: 'flip', label: 'Backflip' },
  { id: 'twirl', label: 'Loop-de-loop' },
  { id: 'puff', label: 'Puff up' },
  { id: 'dash', label: 'Zoomies' },
  { id: 'jump', label: 'Big leap' },
  { id: 'boop', label: 'Glass boop' },
  { id: 'bubbles', label: 'Bubble burst' },
  { id: 'wiggle', label: 'Happy dance' },
  { id: 'hearts', label: 'Love twirl' },
];
export const moveLabel = id => (MOVES.find(m => m.id === id) || {}).label || '';

const A = ['Bubbly', 'Captain', 'Sir', 'Little', 'Sparkle', 'Professor', 'Lady', 'Wiggly', 'Sunny', 'Mossy', 'Glimmer', 'Noodle', 'Puddle', 'Cosmic', 'Sleepy', 'Zippy'];
const B = ['Fin', 'Gill', 'Splash', 'Pebble', 'Kelp', 'Bloop', 'Coral', 'Squiggle', 'Marlin', 'Drift', 'Ripple', 'Nibbles', 'Tide', 'Pickles', 'Sprout', 'Muffin'];
export function randomName() {
  const a = A[Math.random() * A.length | 0], b = B[Math.random() * B.length | 0];
  return Math.random() < .35 ? b : `${a} ${b}`;
}
