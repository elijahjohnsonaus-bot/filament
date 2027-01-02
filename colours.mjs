// Colour names -> a swatch and a colour family, so the app can draw each card's colours and filter by them.
// Families: K black, W white, S grey and silver, R red, O orange, Y yellow and gold, G green, B blue,
// V purple, P pink, N brown and beige, C clear, M several colours.
const D = {
  // black, white, grey
  black: ['#17181b', 'K'], charcoal: ['#33363c', 'K'], jet: ['#101114', 'K'], onyx: ['#1b1c20', 'K'], obsidian: ['#1a1b21', 'K'], graphite: ['#3a3d44', 'K'], carbon: ['#2a2c31', 'K'], midnight: ['#191c33', 'K'],
  white: ['#f6f6f3', 'W'], ivory: ['#f3ecd8', 'W'], snow: ['#fbfcfd', 'W'], pearl: ['#eeebe3', 'W'], salt: ['#f1efe9', 'W'], chalk: ['#eceae2', 'W'], cotton: ['#f5f3ee', 'W'], marble: ['#dedcd6', 'W'], milk: ['#f5f0e3', 'W'], milky: ['#f5f0e3', 'W'], coconut: ['#f4efe4', 'W'], porcelain: ['#eef0f0', 'W'], frost: ['#e4eef2', 'W'], lily: ['#f4f1ee', 'W'], bone: ['#e5dcc5', 'W'],
  grey: ['#8b8f97', 'S'], gray: ['#8b8f97', 'S'], silver: ['#b9bdc4', 'S'], ash: ['#a3a6a9', 'S'], slate: ['#5f6873', 'S'], titanium: ['#8a8782', 'S'], titan: ['#76777a', 'S'], nardo: ['#7a7f84', 'S'], gunmetal: ['#4c5158', 'S'], steel: ['#7b858f', 'S'], iron: ['#5d6064', 'S'], chrome: ['#c9cdd2', 'S'], cement: ['#9b9a96', 'S'], concrete: ['#9a9994', 'S'], granite: ['#77787a', 'S'], stone: ['#9d978c', 'S'], smoke: ['#80858b', 'S'], fossil: ['#8f8b83', 'S'], aluminium: ['#b2b6ba', 'S'], aluminum: ['#b2b6ba', 'S'], pewter: ['#8e9094', 'S'], shark: ['#6f757c', 'S'],
  // reds, oranges, yellows
  red: ['#d3262b', 'R'], scarlet: ['#d4261c', 'R'], crimson: ['#a81732', 'R'], burgundy: ['#6d1a2c', 'R'], maroon: ['#6a1b23', 'R'], wine: ['#6f1d33', 'R'], ruby: ['#a5122f', 'R'], cherry: ['#b2152c', 'R'], brick: ['#9c3a2b', 'R'], blood: ['#8a0f16', 'R'], lava: ['#c8321b', 'R'], strawberry: ['#dd3b4a', 'R'], fire: ['#d8341a', 'R'], rust: ['#9a4422', 'R'], terracotta: ['#b65a3d', 'R'], bordeaux: ['#641d2f', 'R'], holly: ['#a3161f', 'R'], chilli: ['#bb2315', 'R'],
  orange: ['#f0761e', 'O'], tangerine: ['#f2861f', 'O'], mandarin: ['#f27b1d', 'O'], mandarine: ['#f27b1d', 'O'], pumpkin: ['#e26d1c', 'O'], apricot: ['#f5b27a', 'O'], mango: ['#f8a32b', 'O'], amber: ['#e79a24', 'O'], sunset: ['#ec6a3a', 'O'], coral: ['#f2705a', 'O'], salmon: ['#f08a76', 'O'], carrot: ['#ec7420', 'O'],
  yellow: ['#f4cd1c', 'Y'], gold: ['#c9a03a', 'Y'], golden: ['#c9a03a', 'Y'], lemon: ['#f6e13b', 'Y'], mustard: ['#cf9f2c', 'Y'], banana: ['#f5db58', 'Y'], sunflower: ['#f5b91b', 'Y'], champagne: ['#dcc695', 'Y'], champaign: ['#dcc695', 'Y'], honey: ['#dc9c2c', 'Y'], brass: ['#b0913f', 'Y'], vanilla: ['#f0e3b6', 'Y'], cream: ['#f1e6c8', 'Y'], butter: ['#f3df95', 'Y'], canola: ['#f2c91a', 'Y'],
  // greens, blues
  green: ['#2f9a4b', 'G'], olive: ['#6d7340', 'G'], lime: ['#a3d23a', 'G'], mint: ['#a4dcc0', 'G'], emerald: ['#158a5c', 'G'], jade: ['#2f9e7c', 'G'], forest: ['#22573a', 'G'], army: ['#555c3b', 'G'], khaki: ['#948b62', 'G'], sage: ['#9aac8d', 'G'], moss: ['#67763f', 'G'], pine: ['#245943', 'G'], grass: ['#55a53b', 'G'], leaf: ['#4f9c43', 'G'], apple: ['#86bb3c', 'G'], matcha: ['#9db069', 'G'], avocado: ['#778a3c', 'G'], mistletoe: ['#3f7d47', 'G'], pear: ['#c2cd58', 'G'], jungle: ['#2b6b3f', 'G'], fern: ['#5b8c4a', 'G'], seafoam: ['#9bd9c3', 'G'], camo: ['#616648', 'G'], pistachio: ['#b0cb8b', 'G'], chartreuse: ['#b8d930', 'G'],
  blue: ['#2165c9', 'B'], navy: ['#1d2b53', 'B'], cyan: ['#14a5d6', 'B'], sky: ['#73b9e8', 'B'], teal: ['#16868a', 'B'], turquoise: ['#2bb9b4', 'B'], aqua: ['#46c6cf', 'B'], azure: ['#3a8bdf', 'B'], cobalt: ['#1b49a8', 'B'], sapphire: ['#173f98', 'B'], ocean: ['#1b6f9f', 'B'], indigo: ['#3a3593', 'B'], denim: ['#3c5c86', 'B'], marine: ['#14507f', 'B'], ice: ['#bfe0ee', 'B'], aegean: ['#1f5d83', 'B'], klein: ['#1136a6', 'B'], peacock: ['#0d6c7c', 'B'], lake: ['#3b84a7', 'B'], jeans: ['#4c6d95', 'B'], sea: ['#2d8fa0', 'B'], blueberry: ['#39497f', 'B'], tiffany: ['#73cfc4', 'B'],
  // purples, pinks, browns
  purple: ['#6e3ba7', 'V'], violet: ['#7146b6', 'V'], lavender: ['#b5a3db', 'V'], lilac: ['#c2a7dc', 'V'], plum: ['#62295c', 'V'], grape: ['#57307c', 'V'], amethyst: ['#8f60c0', 'V'], mauve: ['#a984a8', 'V'], orchid: ['#b673c4', 'V'], eggplant: ['#43234e', 'V'], taro: ['#a894c4', 'V'], iris: ['#6a57c4', 'V'],
  pink: ['#f283b0', 'P'], magenta: ['#cf2681', 'P'], megenta: ['#cf2681', 'P'], rose: ['#e0688c', 'P'], sakura: ['#f6c0d0', 'P'], fuchsia: ['#cf2f9b', 'P'], blush: ['#edbfbd', 'P'], bubblegum: ['#f594c0', 'P'], peach: ['#f9bf9d', 'P'], flamingo: ['#f2859a', 'P'], raspberry: ['#b92656', 'P'], peony: ['#e78bab', 'P'], barbie: ['#e94c9b', 'P'],
  brown: ['#6c4630', 'N'], chocolate: ['#4b2f22', 'N'], coffee: ['#5b4032', 'N'], beige: ['#d9c6a3', 'N'], tan: ['#c4a176', 'N'], sand: ['#d5bf93', 'N'], skin: ['#e5bb96', 'N'], latte: ['#c3a382', 'N'], caramel: ['#b6763a', 'N'], cocoa: ['#5f3f2f', 'N'], copper: ['#b5683d', 'N'], bronze: ['#8b6233', 'N'], wood: ['#b0875a', 'N'], oak: ['#b18f5f', 'N'], walnut: ['#60432d', 'N'], maple: ['#c9a06b', 'N'], rosewood: ['#6b2e29', 'N'], birch: ['#dcc49b', 'N'], bamboo: ['#d3b87a', 'N'], chestnut: ['#6f3d28', 'N'], desert: ['#cfae80', 'N'], earth: ['#6f5640', 'N'], mocha: ['#6d4f3e', 'N'], peanut: ['#c39a66', 'N'], cinnamon: ['#9c5a32', 'N'], bread: ['#b17f49', 'N'], ochre: ['#b9812f', 'N'], clay: ['#a86b4d', 'N'], biscuit: ['#d4b283', 'N'], toffee: ['#8a5a32', 'N'], redwood: ['#7c3a2b', 'N'],
  // see-through
  clear: ['#dfe7ea', 'C'], transparent: ['#dfe7ea', 'C'], translucent: ['#dfe7ea', 'C'], natural: ['#e9e3d0', 'C'], crystal: ['#dce8ee', 'C'], nature: ['#e9e3d0', 'C'],
};
const PHRASE = {
  'rose gold': ['#c98f7e', 'P'], 'red copper': ['#a9543a', 'N'], 'off white': ['#eeeade', 'W'], 'jade white': ['#f3f5f1', 'W'], 'hot pink': ['#ec3f8c', 'P'], 'sky blue': ['#73b9e8', 'B'], 'ice blue': ['#aed8ec', 'B'], 'mint green': ['#a4dcc0', 'G'], 'army green': ['#555c3b', 'G'],
  'navy blue': ['#1d2b53', 'B'], 'royal blue': ['#2344ae', 'B'], 'baby blue': ['#a5cdec', 'B'], 'klein blue': ['#1136a6', 'B'], 'peak green': ['#9fca3e', 'G'], 'grass green': ['#55a53b', 'G'], 'forest green': ['#22573a', 'G'], 'lemon lime': ['#d6e03a', 'Y'], 'burnt orange': ['#b9541f', 'O'],
  'burnt titanium': ['#55506b', 'S'], 'army brown': ['#6b5a3f', 'N'], 'bambu green': ['#17a349', 'G'], 'nardo gray': ['#7a7f84', 'S'], 'nardo grey': ['#7a7f84', 'S'], 'cool white': ['#eef3f6', 'W'], 'cold white': ['#eef3f6', 'W'], 'warm white': ['#f6efdf', 'W'], 'bone white': ['#ebe3cf', 'W'], 'olive drab': ['#5c5f34', 'G'],
  'sea green': ['#2e9a77', 'G'], 'lake blue': ['#3b84a7', 'B'], 'space grey': ['#5a5e65', 'S'], 'space gray': ['#5a5e65', 'S'], 'fire engine red': ['#c61a1f', 'R'], 'neon green': ['#56e339', 'G'], 'neon orange': ['#ff7a2a', 'O'], 'neon pink': ['#ff4d9d', 'P'], 'neon yellow': ['#eaf03c', 'Y'],
};
const PLAIN = /^(?:black|white|gr[ae]y|silver|red|orange|yellow|gold|green|blue|purple|violet|pink|brown)$/;
const WORD = new RegExp(`\\b(?:${Object.keys(D).join('|')})\\b`, 'g');
const MANY = /rainbow|multi|gradient|mix|random|assorted|colou?r ?shift|chameleon|tri[- ]?colou?r|dual|trio|festive|\b\d+ (?:colou?rs|options)\b/;
const MANY_IF_UNNAMED = /galaxy|nebula|aurora|sunset|pastel|lights|universe|starry/;

const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
function shade(hex, by) {
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return '#' + n.map((c) => clamp(by > 0 ? c + (255 - c) * by : c * (1 + by)).toString(16).padStart(2, '0')).join('');
}

function single(name) {
  for (const [p, v] of Object.entries(PHRASE)) if (name.includes(p)) return v;
  const words = name.match(WORD);
  if (!words) return null;
  // "Translucent Red" is red; "Forest Green" is a green; the last real colour word names it.
  const real = words.filter((w) => D[w][1] !== 'C');
  let [hex, fam] = D[(real.length ? real : words).at(-1)];
  const closer = real.slice(0, -1).reverse().find((w) => D[w][1] === fam); // "Avocado Green" is avocado, not just any green
  if (closer && PLAIN.test(real.at(-1))) hex = D[closer][0];
  if (/\b(?:dark|deep|midnight|burnt)\b/.test(name) && fam !== 'K') hex = shade(hex, -0.32);
  else if (/\b(?:light|pale|pastel|baby|soft)\b/.test(name)) hex = shade(hex, 0.42);
  else if (/\b(?:bright|neon|fluoro|fluro|fluorescent|vivid|electric)\b/.test(name)) hex = shade(hex, 0.14);
  return [hex, fam];
}

// Returns [swatch, family]. A swatch is '#rrggbb', '#rrggbb/#rrggbb' for two-tone, 'many', or '' when the name says nothing.
// In a pack of several rolls "Black+White" means a roll of each, so there the family is 'MKW': it's found under both.
export function swatch(raw, rolls = false) {
  const name = String(raw || '').toLowerCase().replace(/grassgreen/g, 'grass green').replace(/[×x]\s?\d+/g, ' ').replace(/[^a-z0-9/+&,\s-]/g, ' ');
  if (!name.trim()) return ['', ''];
  const parts = name.split(/\s*(?:\/|\+|&|,|\band\b|(?<=[a-z])-(?=[a-z]))\s*/).map((p) => single(p)).filter(Boolean);
  const distinct = parts.filter((p, i) => parts.findIndex((q) => q[0] === p[0]) === i);
  if (distinct.length >= 2) return [distinct.slice(0, 3).map((p) => p[0]).join('/'), rolls ? 'M' + [...new Set(distinct.map((p) => p[1]))].join('') : 'M'];
  if (MANY.test(name)) return ['many', 'M'];
  return distinct[0] || (MANY_IF_UNNAMED.test(name) ? ['many', 'M'] : ['', '']);
}
