// Chill music, generated live with Web Audio (no audio files): soft pads, gentle plucks, a lo-fi beat.
const N = m => 440 * Math.pow(2, (m - 69) / 12);

export const TRACKS = [
  { id: 'lagoon', name: 'Lagoon', blurb: 'Warm pads and slow, bubbly plucks', bpm: 66,
    chords: [[48, 55, 59, 64, 67], [45, 52, 55, 60, 64], [41, 48, 52, 57, 64], [43, 50, 55, 59, 62]],
    scale: [72, 74, 76, 79, 81, 84, 86], pluck: .55, beat: false, bright: 1100 },
  { id: 'night', name: 'Night Reef', blurb: 'Deep, slow and dreamy, with soft bells', bpm: 56,
    chords: [[38, 45, 50, 53, 57, 60], [34, 46, 50, 53, 57], [36, 48, 52, 55, 59], [33, 45, 52, 55, 60]],
    scale: [74, 77, 79, 81, 84, 86, 89], pluck: .35, beat: false, bright: 700, bell: true },
  { id: 'lofi', name: 'Bubble Lo-fi', blurb: 'Mellow keys and a sleepy beat', bpm: 74,
    chords: [[50, 53, 57, 60, 64], [43, 53, 55, 59, 62], [48, 52, 55, 59, 64], [45, 52, 55, 60, 64]],
    scale: [72, 74, 76, 79, 81, 84], pluck: .4, beat: true, bright: 1500, keys: true },
];

export function createMusic() {
  let ac = null, master, verb, delay, fb, track = null, timer = 0, step = 0, nextT = 0, vol = .55;

  function init() {
    if (ac) return;
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    master = ac.createGain(); master.gain.value = 0; master.connect(comp); comp.connect(ac.destination);
    // reverb: a generated noise tail
    verb = ac.createConvolver();
    const len = ac.sampleRate * 4, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    verb.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = .55; verb.connect(wet); wet.connect(master);
    // echo for plucks
    delay = ac.createDelay(2); fb = ac.createGain(); fb.gain.value = .38;
    const dl = ac.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2400;
    delay.connect(dl); dl.connect(fb); fb.connect(delay); dl.connect(verb); dl.connect(master);
  }
  const out = (node, dry = .6, rev = .5) => { const d = ac.createGain(); d.gain.value = dry; node.connect(d); d.connect(master); const r = ac.createGain(); r.gain.value = rev; node.connect(r); r.connect(verb); };

  function pad(notes, t, dur) {
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = track.bright; f.Q.value = .4;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + dur * .35); g.gain.linearRampToValueAtTime(0, t + dur * 1.15);
    f.connect(g); out(g, .5, .9);
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .11; lg.gain.value = track.bright * .35; lfo.connect(lg); lg.connect(f.frequency);
    lfo.start(t); lfo.stop(t + dur * 1.2);
    for (const m of notes) for (const det of [-6, 6]) {
      const o = ac.createOscillator(); o.type = track.keys ? 'triangle' : 'sawtooth'; o.frequency.value = N(m); o.detune.value = det;
      const og = ac.createGain(); og.gain.value = track.keys ? .5 : .22; o.connect(og); og.connect(f); o.start(t); o.stop(t + dur * 1.2);
    }
  }
  function pluck(m, t, v = 1) {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = N(m); o2.frequency.value = N(m) * (track.bell ? 2.76 : 2);
    const g2 = ac.createGain(); g2.gain.value = track.bell ? .25 : .12; o2.connect(g2); g2.connect(g); o.connect(g);
    const pk = .09 * v; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk, t + .012); g.gain.exponentialRampToValueAtTime(.0005, t + (track.bell ? 2.6 : 1.4));
    g.connect(delay); out(g, .55, .5);
    o.start(t); o2.start(t); o.stop(t + 3); o2.stop(t + 3);
  }
  function keys(notes, t) { // soft electric-piano stabs
    for (const m of notes.slice(1)) {
      const o = ac.createOscillator(), mo = ac.createOscillator(), mg = ac.createGain(), g = ac.createGain();
      o.frequency.value = N(m + 12); mo.frequency.value = N(m + 12); mg.gain.value = N(m + 12) * .6; mo.connect(mg); mg.connect(o.frequency);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035, t + .01); g.gain.exponentialRampToValueAtTime(.0005, t + 1.6);
      mg.gain.setValueAtTime(N(m + 12) * .6, t); mg.gain.exponentialRampToValueAtTime(1, t + .8);
      o.connect(g); out(g, .7, .35); o.start(t); mo.start(t); o.stop(t + 1.7); mo.stop(t + 1.7);
    }
  }
  let noise;
  function noiseBuf() { if (noise) return noise; noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return noise; }
  function kick(t) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + .18);
    g.gain.setValueAtTime(.32, t); g.gain.exponentialRampToValueAtTime(.001, t + .35);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + .4);
  }
  function hat(t, v) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf();
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = ac.createGain(); g.gain.setValueAtTime(.05 * v, t); g.gain.exponentialRampToValueAtTime(.001, t + .06);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + .08);
  }
  function snare(t) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf();
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = .7;
    const g = ac.createGain(); g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.001, t + .22);
    s.connect(f); f.connect(g); out(g, .7, .3); s.start(t); s.stop(t + .25);
  }

  // 8th-note grid, one chord per bar of 8
  function tick() {
    const e = 60 / track.bpm / 2;
    while (nextT < ac.currentTime + .4) {
      const bar = Math.floor(step / 8) % track.chords.length, i = step % 8, ch = track.chords[bar];
      if (i === 0) { pad(ch, nextT, e * 8); if (track.keys) keys(ch, nextT); }
      if (track.keys && i === 5) keys(ch, nextT);
      if (Math.random() < track.pluck * (i % 2 ? .45 : 1)) {
        const sc = track.scale, m = sc[Math.random() * sc.length | 0];
        pluck(m, nextT + (track.beat ? 0 : Math.random() * .03), .6 + Math.random() * .5);
      }
      if (track.beat) {
        if (i === 0 || i === 5) kick(nextT);
        if (i === 2 || i === 6) snare(nextT);
        hat(nextT + (i % 2 ? e * .12 : 0), i % 2 ? .6 : 1); // a little swing
      }
      step++; nextT += e;
    }
  }

  return {
    tracks: TRACKS,
    get current() { return track ? track.id : 'off'; },
    play(id) {
      if (id === 'off' || !id) return this.stop();
      init(); ac.resume();
      track = TRACKS.find(t => t.id === id) || TRACKS[0];
      clearInterval(timer); step = 0; nextT = ac.currentTime + .15;
      master.gain.cancelScheduledValues(ac.currentTime); master.gain.setTargetAtTime(vol, ac.currentTime, .8);
      tick(); timer = setInterval(tick, 120);
    },
    stop() {
      track = null; clearInterval(timer);
      if (ac) { master.gain.cancelScheduledValues(ac.currentTime); master.gain.setTargetAtTime(0, ac.currentTime, .3); }
    },
    setVolume(v) { vol = v; if (ac && track) master.gain.setTargetAtTime(v, ac.currentTime, .1); },
    resume() { if (ac) ac.resume(); },
  };
}
