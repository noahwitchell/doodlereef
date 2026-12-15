import { store, settings, saveSettings, uid, MOVES, moveLabel, randomName } from './store.js';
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
function startDraw(species) { drawSpecies = species || null; setDecorate(false); show('draw'); drawer.open('fish'); }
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
})();

if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') navigator.serviceWorker.register('sw.js');
