// The 25 palettes of "Color palettes from beautiful landscapes" by Sarah Renae Clark
// (https://sarahrenaeclark.com/color-palettes-beautiful-landscapes/), sampled from each palette image's swatches.
export const PALETTES = [
  { id: '051', name: 'Mountains', colors: ['#4eacba', '#327482', '#164048', '#34332e', '#7d7d7b'] },
  { id: '052', name: 'Rock arch', colors: ['#6a9fd8', '#296eac', '#f1a334', '#eb6a32', '#96341e'] },
  { id: '053', name: 'Tree', colors: ['#293c0a', '#95ad16', '#fdf531', '#dc712e', '#691812'] },
  { id: '054', name: 'Landscape', colors: ['#070c11', '#62462f', '#d79155', '#4b9dba', '#1f526d'] },
  { id: '055', name: 'Iceberg', colors: ['#0d314f', '#b3d3df', '#4aabcc', '#1e5c8a', '#0c3050'] },
  { id: '056', name: 'Mountain', colors: ['#7faa1c', '#3b6819', '#822759', '#bcc1d4', '#244283'] },
  { id: '057', name: 'Woodland', colors: ['#f8e8b3', '#e4ae6a', '#b46a4d', '#482d29', '#071130'] },
  { id: '058', name: 'Landscape (green)', colors: ['#ac9f2b', '#b6b855', '#7a8245', '#2f3d23', '#0e0f0a'] },
  { id: '059', name: 'Mountains (dusk)', colors: ['#040412', '#301c2f', '#6b354c', '#923a3d', '#d26761'] },
  { id: '060', name: 'Maldives', colors: ['#5e8409', '#f8ddd9', '#b6dad9', '#65c4ca', '#2b7bb7'] },
  { id: '061', name: 'Forest', colors: ['#0e0402', '#712517', '#d4763a', '#f5ba75', '#4c83c0'] },
  { id: '062', name: 'Boat', colors: ['#1b1d19', '#474847', '#c3c4c3', '#dfb543', '#bf362b'] },
  { id: '063', name: 'Vietnam', colors: ['#050001', '#977c87', '#ca9392', '#f8d8a3', '#625565'] },
  { id: '064', name: 'Glacier', colors: ['#1f2a32', '#5ca7cc', '#9194a0', '#3e4956', '#15181c'] },
  { id: '065', name: 'Abstract', colors: ['#2d1b13', '#c2c4d0', '#294a9c', '#c54f37', '#e4cd36'] },
  { id: '066', name: 'Sunset', colors: ['#751e2b', '#a53b25', '#d77a3e', '#eaac78', '#180c0b'] },
  { id: '067', name: 'Autumn', colors: ['#170301', '#a12c20', '#c56628', '#deae2d', '#828a2d'] },
  { id: '068', name: 'Sky', colors: ['#000100', '#ed7632', '#f6bb32', '#dfb6b6', '#406ba1'] },
  { id: '069', name: 'Path', colors: ['#cd7844', '#5b2932', '#8d5d58', '#c8b1a4', '#848b71'] },
  { id: '070', name: 'Coast', colors: ['#fbece3', '#f7c632', '#4e252c', '#1c1929', '#898fa2'] },
  { id: '071', name: 'Road side', colors: ['#535e67', '#2a94f9', '#e8a977', '#d28a2b', '#0d151d'] },
  { id: '072', name: 'Bench', colors: ['#030200', '#3b1007', '#99351c', '#ed7c33', '#eea532'] },
  { id: '073', name: 'Sky (night)', colors: ['#bac2d1', '#2865a6', '#10395c', '#091d35', '#030200'] },
  { id: '074', name: 'Beach', colors: ['#f3f0e3', '#67dce1', '#3c91ab', '#c19c56', '#60482d'] },
  { id: '075', name: 'Sunset (sea)', colors: ['#ec7732', '#f6bd33', '#e09061', '#295c58', '#000416'] },
];

export const paletteById = (id) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (hex) => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const chroma = (hex) => {
  const c = rgb(hex);
  return Math.max(...c) - Math.min(...c);
};

/**
 * A palette's colours as roles for a glowing core on a dark stage. Near-black swatches would vanish under
 * additive blending, so every role is lifted to a minimum brightness.
 *   core   the brightest  (nucleus, sparks)
 *   main   the most vivid (rings, shell)
 *   accent the second most vivid
 *   deep   the darkest usable (inner haze)
 *   soft   the remaining one (particles)
 */
export function roles(palette) {
  const colors = [...palette.colors];
  const byLight = [...colors].sort((a, b) => luminance(b) - luminance(a));
  const core = byLight[0];
  const rest = colors.filter((c) => c !== core);
  const byChroma = [...rest].sort((a, b) => chroma(b) * (0.4 + luminance(b)) - chroma(a) * (0.4 + luminance(a)));
  const main = byChroma[0];
  const accent = byChroma[1] ?? main;
  const left = rest.filter((c) => c !== main && c !== accent);
  const deep = [...left].sort((a, b) => luminance(a) - luminance(b))[0] ?? accent;
  const soft = left.find((c) => c !== deep) ?? main;
  return { core, main, accent, deep, soft };
}

/** Lifts a dark colour so it still glows (keeps the hue). */
export function lift(hex, min = 0.35) {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  if (max >= min) return [r, g, b];
  if (max === 0) return [min, min, min];
  const k = min / max;
  return [r * k, g * k, b * k];
}
