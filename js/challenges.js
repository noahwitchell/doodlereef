// Drawing challenges: one card at a time, no timer, no score, skip any. Saving a drawing for the card finishes it.
// needs = species that must be unlocked; orn = an ornament you must own. kind 'paint' = paint on that ornament.
export const CARDS = [
  { id: 'stripes', text: 'Draw a fish with stripes' },
  { id: 'grumpy', text: 'Draw a fish that looks grumpy' },
  { id: 'friend', text: 'The diver is lonely. Draw them a friend', orn: 'diver' },
  { id: 'three', text: 'Draw something using only three colors' },
  { id: 'p-diver', text: 'Give the diver a new suit', orn: 'diver', kind: 'paint' },
  { id: 'plant', text: 'Draw a plant nobody has discovered yet', kind: 'decor' },
  { id: 'glow', text: 'Draw a deep-sea creature that glows. Use the Glow brush, then try Night Mode' },
  { id: 'secret', text: 'Draw a fish with a secret that only shows at night. Use the Night glow brush' },
  { id: 'p-castle', text: 'Finish the castle: draw your own flag and walls', orn: 'castle', kind: 'paint' },
  { id: 'tiny', text: 'Draw the smallest, bravest fish in the reef' },
  { id: 'fancy', text: 'Draw a fish dressed for a fancy party' },
  { id: 'food', text: 'Draw a fish that looks like your favorite snack' },
  { id: 'home', text: 'Draw a cozy house for a crab', kind: 'decor' },
  { id: 'closed', text: 'Draw a fish without lifting your pencil' },
  { id: 'old', text: 'Draw the oldest, wisest creature in the sea' },
  { id: 'p-filter', text: 'Give the bubble filter a funny face', orn: 'filter', kind: 'paint' },
  { id: 'sign', text: 'Draw a sign for your reef', kind: 'decor' },
  { id: 'teeth', text: 'Draw a fish with far too many teeth' },
  { id: 'jelly', text: 'Draw a jellyfish with fancy tentacles', needs: 'jelly' },
  { id: 'p-chest', text: 'Decorate the treasure chest like it belongs to a pirate', orn: 'chest', kind: 'paint' },
  { id: 'half', text: 'Draw half fish, half something else' },
  { id: 'coral', text: 'Draw a patch of coral with five colors', kind: 'decor' },
  { id: 'sleepy', text: 'Draw someone who just woke up' },
  { id: 'lost', text: 'Draw something a person dropped in the ocean', kind: 'decor' },
  { id: 'p-ship', text: 'Give the sunken ship its name and colors', orn: 'ship', kind: 'paint' },
  { id: 'octo', text: 'Draw an octopus holding something', needs: 'octopus' },
  { id: 'family', text: 'Draw a baby version of one of your fish' },
  { id: 'eyes', text: 'Draw a fish with your eyes closed' },
];
// state: { n: finished in total, done: [ids this round], cur: id }
export function currentCard(st, can) {
  const open = CARDS.filter(c => !st.done.includes(c.id) && can(c));
  let c = open.find(x => x.id === st.cur);
  if (!c) { if (!open.length) { st.done = []; return currentCard({ ...st, done: [], cur: null }, can) } c = open[0]; st.cur = c.id; }
  return c;
}
export function skipCard(st, can) {
  const open = CARDS.filter(c => !st.done.includes(c.id) && can(c)), i = open.findIndex(c => c.id === st.cur);
  if (open.length) st.cur = open[(i + 1) % open.length].id;
}
export function finishCard(st, id) { st.n++; st.done.push(id); st.cur = null; }
