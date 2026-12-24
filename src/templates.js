import { clip } from './sheet.js';
const yes = (name) => ({ type: 'check', name });
const scale = (name, low, high, levels = 5) => ({ type: 'scale', name, levels, low, high });
const times = (name, ...parts) => ({ type: 'multi', name, parts });

export const TEMPLATES = [
  { key: 'symptoms', title: 'How I felt', about: 'Pain, energy and sleep beside the things that might affect them', items: [scale('Pain', 'none', 'worst'), scale('Energy', 'empty', 'full'), scale('Sleep', 'bad', 'good', 3), times('Tablets', 'Morning', 'Evening'), yes('Exercise'), yes('Caffeine'), yes('Alcohol')] },
  { key: 'migraine', title: 'Headache log', about: 'How bad, what you took and the usual suspects', items: [scale('Headache', 'none', 'severe'), scale('Nausea', 'none', 'severe', 3), yes('Took a painkiller'), yes('Slept badly'), yes('Skipped a meal'), yes('Period'), yes('Alcohol'), yes('Screen all day')] },
  { key: 'meds', title: 'Medicines', about: 'One page on the fridge that everyone who helps can tick', items: [times('Blood pressure', 'Morning', 'Evening'), times('Metformin', 'Breakfast', 'Dinner'), yes('Vitamin D'), times('Eye drops', 'Morning', 'Midday', 'Evening', 'Night'), yes('Drank enough'), yes('Went outside')] },
  { key: 'mood', title: 'Mood and sleep', about: 'Two scales, and the habits around them', items: [scale('Mood', 'low', 'high'), scale('Anxiety', 'calm', 'tense'), scale('Sleep', 'bad', 'good'), yes('Medication'), yes('Exercise'), yes('Saw someone'), yes('Alcohol')] },
  { key: 'habits', title: 'Habits', about: 'Eight yes-or-no rows and nothing that buzzes', items: ['Read 10 pages', 'Stretch', 'Walk', 'No phone in bed', 'Practice guitar', 'Cook at home', 'Water the plants', 'Floss'].map(yes) },
  { key: 'pet', title: 'Looking after Biscuit', about: 'For an old or unwell pet, and whoever is feeding them', items: [scale('Appetite', 'none', 'good', 3), scale('Comfort', 'poor', 'good'), times('Fed', 'Morning', 'Evening'), times('Tablet', 'Morning', 'Evening'), yes('Good walk'), yes('Was sick'), yes('Played')] },
  { key: 'chores', title: 'Who did what', about: 'A shared house, settled by evidence', items: [times('Washing up', 'Ana', 'Ben'), times('Bins', 'Ana', 'Ben'), times('Cooked', 'Ana', 'Ben'), times('Shopping', 'Ana', 'Ben'), times('Laundry', 'Ana', 'Ben'), times('Bathroom', 'Ana', 'Ben')] },
  { key: 'blank', title: 'My sheet', about: 'Start with one row and build your own', items: [yes('Something to track')] },
];
export const itemOf = { check: () => yes(''), scale: () => scale('', 'low', 'high'), multi: () => times('', 'Morning', 'Evening') };
export function tidy(spec) {
  return { ...spec, title: clip(spec.title) || 'My sheet', items: spec.items.map((it) => ({
    type: it.type, name: clip(it.name) || 'Untitled',
    ...(it.type === 'scale' ? { levels: it.levels, low: clip(it.low, 16), high: clip(it.high, 16) } : {}),
    ...(it.type === 'multi' ? { parts: it.parts.map((p, i) => clip(p, 16) || String(i + 1)) } : {}),
  })) };
}
