// A couple of hand-coded starter creatures so a brand-new tank isn't empty.
import { uid } from './store.js';

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

function clownish() {
  const [c, g] = cv(600, 360);
  g.lineJoin = 'round'; g.lineCap = 'round';
  // tail
  g.beginPath(); g.moveTo(150, 180); g.bezierCurveTo(90, 120, 50, 70, 30, 80); g.bezierCurveTo(60, 150, 60, 210, 30, 280);
  g.bezierCurveTo(50, 290, 90, 240, 150, 180); g.fillStyle = '#ff8a3c'; g.fill(); g.lineWidth = 8; g.strokeStyle = '#3a1a10'; g.stroke();
  // fins
  g.beginPath(); g.moveTo(230, 90); g.bezierCurveTo(280, 20, 360, 20, 400, 85); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(260, 270); g.bezierCurveTo(280, 330, 340, 330, 360, 268); g.fill(); g.stroke();
  // body
  g.beginPath(); g.ellipse(320, 180, 200, 105, 0, 0, Math.PI * 2);
  const gr = g.createLinearGradient(0, 80, 0, 290); gr.addColorStop(0, '#ffb15e'); gr.addColorStop(.6, '#ff7a2c'); gr.addColorStop(1, '#e2561a');
  g.fillStyle = gr; g.fill();
  g.save(); g.clip();
  for (const x of [250, 390]) {
    g.beginPath(); g.ellipse(x, 180, 26, 130, 0, 0, Math.PI * 2); g.fillStyle = '#fffaf2'; g.fill(); g.lineWidth = 7; g.strokeStyle = '#2b130b'; g.stroke();
  }
  g.restore();
  g.beginPath(); g.ellipse(320, 180, 200, 105, 0, 0, Math.PI * 2); g.lineWidth = 8; g.strokeStyle = '#3a1a10'; g.stroke();
  // eye + smile
  g.beginPath(); g.arc(462, 158, 22, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.stroke();
  g.beginPath(); g.arc(468, 160, 12, 0, 7); g.fillStyle = '#16100c'; g.fill();
  g.beginPath(); g.arc(472, 154, 4, 0, 7); g.fillStyle = '#fff'; g.fill();
  g.beginPath(); g.arc(500, 205, 18, .2, 1.4); g.lineWidth = 5; g.strokeStyle = '#3a1a10'; g.stroke();
  return c.toDataURL();
}

function angel() {
  const [c, g] = cv(460, 520);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const fin = '#ffd84a', ink = '#0d2340';
  // long fins top/bottom
  g.beginPath(); g.moveTo(170, 170); g.bezierCurveTo(170, 60, 120, 20, 70, 10); g.bezierCurveTo(150, 90, 250, 120, 300, 170); g.fillStyle = fin; g.fill(); g.lineWidth = 6; g.strokeStyle = ink; g.stroke();
  g.beginPath(); g.moveTo(170, 350); g.bezierCurveTo(170, 460, 120, 500, 70, 510); g.bezierCurveTo(150, 430, 250, 400, 300, 350); g.fill(); g.stroke();
  // tail
  g.beginPath(); g.moveTo(110, 260); g.lineTo(30, 190); g.quadraticCurveTo(50, 260, 30, 330); g.closePath(); g.fill(); g.stroke();
  // body diamond
  g.beginPath(); g.moveTo(100, 260); g.bezierCurveTo(160, 130, 300, 120, 420, 250); g.bezierCurveTo(300, 400, 160, 390, 100, 260);
  const gr = g.createLinearGradient(100, 150, 400, 380); gr.addColorStop(0, '#3fd0ff'); gr.addColorStop(1, '#2b5cff');
  g.fillStyle = gr; g.fill();
  g.save(); g.clip();
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 10;
  for (let x = 160; x < 400; x += 60) { g.beginPath(); g.moveTo(x, 120); g.quadraticCurveTo(x + 30, 260, x, 400); g.stroke(); }
  g.restore();
  g.beginPath(); g.moveTo(100, 260); g.bezierCurveTo(160, 130, 300, 120, 420, 250); g.bezierCurveTo(300, 400, 160, 390, 100, 260); g.lineWidth = 6; g.strokeStyle = ink; g.stroke();
  g.beginPath(); g.arc(352, 232, 17, 0, 7); g.fillStyle = '#fff'; g.fill(); g.stroke();
  g.beginPath(); g.arc(357, 233, 9, 0, 7); g.fillStyle = ink; g.fill();
  return c.toDataURL();
}

function coral() {
  const [c, g] = cv(420, 480);
  g.lineCap = 'round';
  function branch(x, y, a, len, w, d) {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    g.strokeStyle = `hsl(${338 - d * 6}, 80%, ${56 + d * 5}%)`; g.lineWidth = w;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + .4) * len * .5, y + Math.sin(a + .4) * len * .5, x2, y2); g.stroke();
    if (d < 4) {
      branch(x2, y2, a - .45 - Math.random() * .2, len * .74, w * .72, d + 1);
      branch(x2, y2, a + .4 + Math.random() * .2, len * .7, w * .72, d + 1);
    } else { g.fillStyle = '#ffd1e3'; g.beginPath(); g.arc(x2, y2, w * .9, 0, 7); g.fill(); }
  }
  branch(210, 470, -Math.PI / 2, 140, 34, 0);
  return c.toDataURL();
}

export function starterItems() {
  const now = Date.now();
  return [
    { id: uid(), kind: 'fish', name: 'Sunny Fin', img: clownish(), move: 'flip', size: 1, inTank: true, created: now },
    { id: uid(), kind: 'fish', name: 'Professor Tide', img: angel(), move: 'twirl', size: 1.1, inTank: true, created: now + 1 },
    { id: uid(), kind: 'decor', name: 'Pink Coral', img: coral(), sway: true, size: 1, inTank: true, place: { x: -0.28, z: 0.62, s: 1, flip: false }, created: now + 2 },
  ];
}
