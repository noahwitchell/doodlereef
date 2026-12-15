// Tank upgrades: drawing more creatures unlocks toys and new kinds of sea life.
export const LADDER = [
  { at: 0, id: 'hoop', type: 'toy', name: 'Hoop', blurb: 'Fish leap through a hoop at the surface. Tap it to send one now.' },
  { at: 0, id: 'night', type: 'toy', name: 'Night Mode', blurb: 'Dims the tank to moonlight. Glow strokes light up, and Night glow strokes appear.' },
  { at: 2, id: 'laser', type: 'toy', name: 'Laser Dot', blurb: 'Drag in the water and everyone chases the dot.' },
  { at: 3, id: 'ball', type: 'toy', name: 'Bouncy Ball', blurb: 'Your fish bop a beach ball around the surface. Tap it to toss it, or drag and throw it.' },
  { at: 4, id: 'jelly', type: 'species', name: 'Jellyfish', blurb: 'Drifts and pulses. Draw the bell on top and tentacles hanging down.' },
  { at: 5, id: 'wand', type: 'toy', name: 'Bubble Wand', blurb: 'Drag through the water to blow bubbles. Your fish chase them and pop them.' },
  { at: 6, id: 'crab', type: 'species', name: 'Crab', blurb: 'Scuttles along the sand and snacks on food that reaches the floor.' },
  { at: 7, id: 'pearl', type: 'toy', name: 'Pearl Race', blurb: 'A treasure chest for the sand. Tap it: the first fish to the pearl wins and shows off.' },
  { at: 8, id: 'seahorse', type: 'species', name: 'Seahorse', blurb: 'Bobs upright and drifts slowly. Draw it standing tall.' },
  { at: 9, id: 'octopus', type: 'species', name: 'Octopus', blurb: 'Jets around with wiggly arms. Draw a round head and eight arms (try the Tentacle brush).' },
  { at: 6, id: 'current', type: 'toy', name: 'Current', blurb: 'Swipe the water to send everyone tumbling gently across the tank.' },
  { at: 10, id: 'turtle', type: 'species', name: 'Sea Turtle', blurb: 'A big, slow, steady swimmer. Draw it side-on, flippers out.' },
];
export const DRAG_TOYS = ['wand', 'laser', 'current']; // these all use dragging in the water, so one at a time
export const SPECIES_LIST = [{ id: 'fish', name: 'Fish', at: 0 }, ...LADDER.filter(l => l.type === 'species')];
export const creatureCount = items => items.filter(i => i.kind === 'fish').length;
export const unlocked = (id, n) => { const l = LADDER.find(x => x.id === id); return !l || n >= l.at; };
export const nextUp = n => LADDER.find(l => l.at > n) || null;
export const newlyUnlocked = (before, after) => LADDER.filter(l => l.at > before && l.at <= after);
