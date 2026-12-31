export default function speciesName(label) {
  return String(label).split('|').at(-1).replace(/^s__/, '').replaceAll('_', ' ');
}
