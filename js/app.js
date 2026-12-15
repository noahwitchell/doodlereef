import { store, backups, settings, saveSettings, uid, MOVES, moveLabel, randomName } from './store.js';
import { createMusic } from './music.js';
import { starterItems } from './starter.js';
import { createDrawer } from './draw.js';
import { Tank } from './tank.js';
import { LADDER, SPECIES_LIST, creatureCount, unlocked, nextUp, newlyUnlocked } from './upgrades.js';

const $ = s => document.querySelector(s);
let items = [];
const images = new Map();

function loadImg(it) {
  return new Promise(res => { const im = new Image(); im.onload = () => { images.set(it.id, im); res(im); }; im.onerror = () => res(null); im.src = it.img; });
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2200); }

// ---------- tank (3D cut-out renderer by default; 2D kept for comparison) ----------
const use3D = settings.view !== '2d';
const TankClass = use3D ? (await import('./tank3d.js')).Tank3D : Tank;
const tank = new TankClass($('#tank'), {
  onTouch() { $('#hint').style.opacity = 0; },
  onSelect(d) { for (const id of ['#dSmaller', '#dBigger', '#dFlip', '#dStore']) $(id).disabled = !d; },
  onDecorMoved(item) { store.put(item); },
  onHoopMoved(x, z) { settings.hoopPos = { x, z }; saveSettings(); },
  onRally(n) { if (n === 3 || n === 6 || n % 10 === 0) toast(`${n} bops in a row!`); },
  onPop(n) { toast(`${n} bubbles popped!`); },
  onPearl(name) { toast(`${name} won the pearl!`); },
  onTrick(n) { if (n === 1 || n % 5 === 0) toast(n === 1 ? 'First hoop trick!' : `${n} hoop tricks!`); },
});
window.__tank = tank; // debug handle
function refreshTank() { tank.setItems(items, images); }

$('#viewBtn').textContent = use3D ? '3D' : '2D';
$('#viewBtn').onclick = () => { settings.view = use3D ? '2d' : '3d'; saveSettings(); location.reload(); };
$('#feedBtn').onclick = () => tank.feedRandom();

// ---------- toys + tank upgrades ----------
settings.toys ||= {};
if (settings.hoop) { settings.toys.hoop = true; settings.hoop = false; }
const nCreatures = () => creatureCount(items);
function setToy(id, on) {
  settings.toys[id] = on; saveSettings(); tank.setToy(id, on);
  $('#toysBtn').classList.toggle('on', LADDER.some(l => l.type === 'toy' && settings.toys[l.id] && unlocked(l.id, nCreatures())));
}
function upItem(l, n, btn) {
  const d = document.createElement('div'), open = n >= l.at;
  d.className = 'up-item' + (open ? '' : ' locked');
  d.innerHTML = '<div class="tx"><div class="nm"></div><div class="bl"></div></div>';
  d.querySelector('.nm').textContent = l.name;
  d.querySelector('.bl').textContent = open ? l.blurb : `Unlocks at ${l.at} creatures`;
  btn.className = 'chip'; d.appendChild(btn);
  return d;
}
function renderToys() {
  const n = nCreatures(), nx = nextUp(n), prev = [...LADDER].reverse().find(l => l.at <= n);
  $('#upLevel').textContent = LADDER.filter(l => l.at <= n).length;
  $('#upNext').textContent = nx ? `Draw ${nx.at - n} more creature${nx.at - n > 1 ? 's' : ''} to unlock ${nx.name}` : 'Everything unlocked. Nice reef!';
  $('#upFill').style.width = nx ? `${Math.round((n - prev.at) / (nx.at - prev.at) * 100)}%` : '100%';
  const tl = $('#toyList'), sl = $('#speciesList'); tl.innerHTML = ''; sl.innerHTML = '';
  for (const l of LADDER) {
    const b = document.createElement('button'), open = n >= l.at;
    if (l.type === 'toy') {
      const on = open && !!settings.toys[l.id];
      tl.appendChild(upItem(l, n, b));
      b.textContent = !open ? 'Locked' : on ? 'In the tank' : 'Add'; b.disabled = !open; b.classList.toggle('on', on);
      b.onclick = () => { setToy(l.id, !settings.toys[l.id]); renderToys(); };
    } else {
      sl.appendChild(upItem(l, n, b));
      b.textContent = open ? 'Draw one' : 'Locked'; b.disabled = !open;
      b.onclick = () => { $('#toysSheet').classList.add('hidden'); startDraw(l.id); };
    }
  }
}
$('#toysBtn').onclick = () => { renderToys(); $('#toysSheet').classList.remove('hidden'); };
$('#toysClose').onclick = () => $('#toysSheet').classList.add('hidden');
let unlockQueue = [];
function celebrate(list) {
  unlockQueue.push(...list);
  if ($('#unlockSheet').classList.contains('hidden')) nextUnlock();
}
function nextUnlock() {
  const l = unlockQueue.shift();
  if (!l) return $('#unlockSheet').classList.add('hidden');
  $('#unlockName').textContent = l.name; $('#unlockBlurb').textContent = l.blurb;
  $('#unlockGo').textContent = l.type === 'toy' ? 'Add it to the tank' : 'Draw one';
  $('#unlockGo').onclick = () => { if (l.type === 'toy') { setToy(l.id, true); nextUnlock(); } else { unlockQueue = []; $('#unlockSheet').classList.add('hidden'); startDraw(l.id); } };
  $('#unlockSheet').classList.remove('hidden');
  if (tank.sparkle) for (let i = 0; i < 4; i++) setTimeout(() => tank.sparkle(tank.W * (.2 + i * .2), tank.H * .35, 18), i * 120);
}
$('#unlockLater').onclick = () => nextUnlock();
$('#decorBtn').onclick = () => setDecorate(!tank.decorate);
$('#dDone').onclick = () => setDecorate(false);
function setDecorate(on) {
  tank.decorate = on; tank.sel = null;
  $('#decorBar').classList.toggle('hidden', !on);
  $('#hint').classList.toggle('hidden', on);
  $('#decorBtn').classList.toggle('on', on);
  for (const id of ['#dSmaller', '#dBigger', '#dFlip', '#dStore']) $(id).disabled = true;
}
function nudgeSel(fn) { const d = tank.sel; if (!d) return; fn(d.item.place); store.put(d.item); }
$('#dSmaller').onclick = () => nudgeSel(p => p.s = Math.max(.4, (p.s || 1) / 1.15));
$('#dBigger').onclick = () => nudgeSel(p => p.s = Math.min(2.5, (p.s || 1) * 1.15));
$('#dFlip').onclick = () => nudgeSel(p => p.flip = !p.flip);
$('#dStore').onclick = () => { const d = tank.sel; if (!d) return; d.item.inTank = false; store.put(d.item); tank.sel = null; refreshTank(); tank.hooks.onSelect(null); toast(`${d.item.name} went back to the collection`); };

// ---------- drawing ----------
const drawer = createDrawer({
  onCancel: () => show('tank'),
  onDone: res => {
    if (!res) return toast('Draw something first!');
    openSave(res);
  },
});
let drawSpecies = null;
function startDraw(species) { drawSpecies = species || null; setDecorate(false); show('draw'); drawer.open('fish', null, drawSpecies); }
$('#drawBtn').onclick = () => startDraw(null);
function show(which) {
  $('#tankScreen').classList.toggle('hidden', which !== 'tank');
  $('#drawScreen').classList.toggle('hidden', which !== 'draw');
  if (which === 'tank') tank.resize();
}

// ---------- save sheet ----------
let pending = null;
const sheet = { move: 'spin', size: 1, sway: true, species: 'fish' };
SPECIES_LIST.forEach(sp => {
  const b = document.createElement('button'); b.className = 'chip'; b.dataset.sp = sp.id; b.textContent = sp.name;
  b.onclick = () => { sheet.species = sp.id; syncSheet(); }; $('#speciesChips').appendChild(b);
});
MOVES.forEach(m => {
  const b = document.createElement('button'); b.className = 'chip'; b.textContent = m.label; b.dataset.move = m.id;
  b.onclick = () => { sheet.move = m.id; syncSheet(); }; $('#moveChips').appendChild(b);
});
$('#sizeChips').onclick = e => { const b = e.target.closest('button'); if (b) { sheet.size = +b.dataset.size; syncSheet(); } };
$('#swayChips').onclick = e => { const b = e.target.closest('button'); if (b) { sheet.sway = b.dataset.sway === '1'; syncSheet(); } };
$('#diceBtn').onclick = () => { $('#nameIn').value = randomName(); };
function syncSheet() {
  const n = nCreatures();
  for (const b of $('#speciesChips').children) {
    const sp = SPECIES_LIST.find(x => x.id === b.dataset.sp), open = n >= sp.at || (pending && pending.editing && pending.editing.species === sp.id);
    b.disabled = !open; b.textContent = open ? sp.name : `${sp.name} · ${sp.at}`; b.classList.toggle('on', b.dataset.sp === sheet.species);
  }
  for (const b of $('#moveChips').children) b.classList.toggle('on', b.dataset.move === sheet.move);
  for (const b of $('#sizeChips').children) b.classList.toggle('on', +b.dataset.size === sheet.size);
  for (const b of $('#swayChips').children) b.classList.toggle('on', (b.dataset.sway === '1') === sheet.sway);
}
function openSave(res) {
  pending = res;
  const ed = res.editing;
  const fish = res.kind === 'fish';
  $('#moveRow').classList.toggle('hidden', !fish);
  $('#swayRow').classList.toggle('hidden', fish);
  $('#speciesRow').classList.toggle('hidden', !fish);
  sheet.species = ed ? ed.species || 'fish' : drawSpecies || 'fish';
  sheet.move = ed ? ed.move || 'spin' : MOVES[Math.random() * MOVES.length | 0].id;
  sheet.size = ed ? ed.size : 1; sheet.sway = ed ? !!ed.sway : true;
  $('#nameIn').value = ed ? ed.name : randomName();
  $('#savePreview').src = res.img;
  $('#saveGo').textContent = ed ? 'Save changes' : 'Into the tank!';
  syncSheet();
  $('#saveSheet').classList.remove('hidden');
}
$('#saveBack').onclick = () => $('#saveSheet').classList.add('hidden');
$('#saveGo').onclick = async () => {
  const r = pending; if (!r) return;
  const ed = r.editing;
  const it = ed ? ed : { id: uid(), kind: r.kind, created: Date.now(), inTank: true };
  Object.assign(it, { img: r.img, name: $('#nameIn').value.trim() || randomName(), size: sheet.size });
  const before = nCreatures();
  if (it.kind === 'fish') { it.move = sheet.move; it.species = sheet.species; } else { it.sway = sheet.sway; it.place ||= { x: Math.random() * .7 - .35, z: .25 + Math.random() * .5, s: 1, flip: false }; }
  await store.put(it);
  const im = await loadImg(it);
  if (!ed) items.push(it);
  drawSpecies = null;
  $('#saveSheet').classList.add('hidden');
  show('tank');
  if (!ed && it.kind === 'fish') { tank.addFish(it, im); }
  refreshTank();
  toast(ed ? `${it.name} updated` : it.kind === 'fish' ? `Say hi to ${it.name}!` : `${it.name} placed. Use Decorate to move it.`);
  pending = null;
  if (collOpen) renderColl();
  const got = newlyUnlocked(before, nCreatures());
  if (got.length) setTimeout(() => celebrate(got), 900);
};

// ---------- collection ----------
let collKind = 'fish', collOpen = false;
$('#collBtn').onclick = () => { collOpen = true; $('#collPanel').classList.remove('hidden'); renderColl(); };
$('#collClose').onclick = () => { collOpen = false; $('#collPanel').classList.add('hidden'); };
$('#collSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; collKind = b.dataset.kind; for (const x of $('#collSeg').children) x.classList.toggle('on', x === b); renderColl(); };
function renderColl() {
  const list = $('#collList'); list.innerHTML = '';
  const mine = items.filter(i => i.kind === collKind).sort((a, b) => b.created - a.created);
  if (!mine.length) { list.innerHTML = `<div class="empty">No ${collKind === 'fish' ? 'fish' : 'decorations'} yet. Tap + Draw to make one.</div>`; return; }
  for (const it of mine) {
    const c = document.createElement('div'); c.className = 'card' + (it.inTank ? '' : ' resting');
    c.innerHTML = `<img alt=""><div class="nm"></div><div class="mv"></div><div class="row">
      <button class="chip tog"></button><button class="chip ed">Edit</button><button class="chip del">Delete</button></div>`;
    c.querySelector('img').src = it.img;
    c.querySelector('.nm').textContent = it.name;
    c.querySelector('.mv').textContent = it.kind === 'fish' ? (it.species && it.species !== 'fish' ? SPECIES_LIST.find(x => x.id === it.species).name + ' · ' : '') + moveLabel(it.move) : (it.sway ? 'Sways' : 'Still');
    const tog = c.querySelector('.tog'); tog.textContent = it.inTank ? 'In tank' : 'Resting'; tog.classList.toggle('on', it.inTank);
    tog.onclick = async () => {
      it.inTank = !it.inTank; await store.put(it);
      if (it.inTank && it.kind === 'fish') { tank.addFish(it, images.get(it.id)); }
      refreshTank(); renderColl();
    };
    c.querySelector('.ed').onclick = () => { collOpen = false; $('#collPanel').classList.add('hidden'); setDecorate(false); show('draw'); drawer.open(it.kind, it); };
    c.querySelector('.del').onclick = async () => {
      if (!confirm(`Delete ${it.name} for good?`)) return;
      await store.del(it.id); items = items.filter(x => x !== it); images.delete(it.id); refreshTank(); renderColl();
    };
    list.appendChild(c);
  }
}

// ---------- music ----------
const music = createMusic();
const mm = $('#musicMenu');
for (const t of [...music.tracks, { id: 'off', name: 'Off', blurb: 'Just the bubbles' }]) {
  const b = document.createElement('button'); b.className = 'chip'; b.dataset.id = t.id;
  b.innerHTML = '<span></span><small></small>'; b.querySelector('span').textContent = t.name; b.querySelector('small').textContent = t.blurb;
  b.onclick = () => { settings.music = t.id; saveSettings(); music.play(t.id); syncMusic(); };
  $('#musicList').appendChild(b);
}
function syncMusic() {
  const cur = music.current;
  for (const b of $('#musicList').children) b.classList.toggle('on', b.dataset.id === cur);
  for (const id of ['#musicBtn', '#musicBtn2']) { $(id).classList.toggle('on', cur !== 'off'); }
}
$('#volIn').value = Math.round((settings.vol ?? .55) * 100);
$('#volIn').oninput = () => { settings.vol = $('#volIn').value / 100; music.setVolume(settings.vol); saveSettings(); };
music.setVolume(settings.vol ?? .55);
for (const id of ['#musicBtn', '#musicBtn2']) $(id).onclick = e => { e.stopPropagation(); mm.classList.toggle('hidden'); };
addEventListener('pointerdown', e => { if (!mm.contains(e.target) && !e.target.closest('.music-chip')) mm.classList.add('hidden'); });
// browsers only allow sound after a tap: start the saved track on the first one
addEventListener('pointerdown', function first() {
  removeEventListener('pointerdown', first);
  if (settings.music && settings.music !== 'off' && music.current === 'off') { music.play(settings.music); syncMusic(); }
}, { capture: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) music.resume(); });

// ---------- backups ----------
const DAY = 864e5;
const packAll = () => ({ app: 'doodlereef', version: 1, saved: Date.now(), items, settings: { ...settings } });
async function autoBackup(force = false) {
  const list = (await backups.all()).sort((a, b) => b.saved - a.saved);
  if (!force && list[0] && Date.now() - list[0].saved < DAY) return;
  if (!items.length) return;
  await backups.put({ id: 'b' + Date.now(), saved: Date.now(), count: items.length, data: packAll() });
  for (const old of list.slice(6)) await backups.del(old.id);
}
const fmt = t => new Date(t).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
async function renderBackups() {
  const list = (await backups.all()).sort((a, b) => b.saved - a.saved), el = $('#backupList'); el.innerHTML = '';
  $('#backupFileNote').textContent = settings.lastFile ? `Last backup file: ${fmt(settings.lastFile)}` : 'No backup file saved yet.';
  if (!list.length) { el.innerHTML = '<div class="up-next">The first one is made automatically today.</div>'; return; }
  for (const b of list) {
    const d = document.createElement('div'); d.className = 'up-item';
    d.innerHTML = '<div class="tx"><div class="nm"></div><div class="bl"></div></div><button class="chip">Restore</button>';
    d.querySelector('.nm').textContent = fmt(b.saved);
    const n = b.data.items.filter(i => i.kind === 'fish').length;
    d.querySelector('.bl').textContent = `${n} creature${n === 1 ? '' : 's'}, ${b.data.items.length - n} decoration${b.data.items.length - n === 1 ? '' : 's'}`;
    d.querySelector('button').onclick = () => restore(b.data, fmt(b.saved));
    el.appendChild(d);
  }
}
async function restore(data, label) {
  if (!data || data.app !== 'doodlereef' || !Array.isArray(data.items)) return toast("That file isn't a Doodle Reef backup");
  const have = new Set(items.map(i => i.id)), add = data.items.filter(i => !have.has(i.id));
  if (!add.length) return toast('Everything in that backup is already in your collection');
  if (!confirm(`Bring back ${add.length} item${add.length > 1 ? 's' : ''} from the ${label} backup? Nothing you have now is removed.`)) return;
  for (const it of add) { await store.put(it); items.push(it); await loadImg(it); }
  refreshTank(); if (collOpen) renderColl(); renderBackups();
  toast(`Restored ${add.length} item${add.length > 1 ? 's' : ''}`);
}
$('#backupBtn').onclick = () => { renderBackups(); $('#backupSheet').classList.remove('hidden'); };
$('#backupClose').onclick = () => $('#backupSheet').classList.add('hidden');
$('#backupSave').onclick = async () => {
  const stamp = new Date().toISOString().slice(0, 10);
  const file = new File([JSON.stringify(packAll())], `DoodleReef_Backup_${stamp}.json`, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Doodle Reef backup' });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    settings.lastFile = Date.now(); saveSettings(); renderBackups();
  } catch (e) { if (e.name !== 'AbortError') toast("Couldn't save the file"); }
};
$('#backupLoad').onclick = () => $('#backupFile').click();
$('#backupFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { await restore(JSON.parse(await f.text()), 'file'); } catch { toast("That file isn't a Doodle Reef backup"); }
};

// ---------- boot ----------
document.addEventListener('gesturestart', e => e.preventDefault());
(async () => {
  items = await store.all();
  if (!items.length && !settings.seeded) {
    items = starterItems();
    for (const it of items) await store.put(it);
    settings.seeded = true; saveSettings();
  }
  await Promise.all(items.map(loadImg));
  for (const l of LADDER) if (l.type === 'toy' && settings.toys[l.id] && unlocked(l.id, nCreatures())) setToy(l.id, true);
  refreshTank();
  setTimeout(() => { $('#hint').style.opacity = 0; }, 9000);
  if (settings.hoopPos) tank.setHoopPos(settings.hoopPos.x, settings.hoopPos.z);
  syncMusic();
  // ask the browser to keep our data, then a backup now (if due) and every hour after
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  autoBackup(); setInterval(autoBackup, 36e5);
})();

if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') navigator.serviceWorker.register('sw.js');
