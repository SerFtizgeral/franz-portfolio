export type OfficeTheme = {
  id: string;
  label: string;
  swatches: readonly [string, string, string];
  surfaces: {
    wall: string;
    baseboard: string;
    floor: string;
    shelf: string;
    shelfLight: string;
    shelfSide: string;
  };
  light: {
    sky: string;
    ground: string;
    fill: string;
    fillOrigin?: 'window';
    window: string;
    ambientGain: number;
    fillGain: number;
    windowGain: number;
    exposure: number;
  };
};

// Surface colors are sRGB reflectances. The floor color tints the walnut
// texture. Light colors tint each illuminant in linear space.
export const officeThemes: readonly OfficeTheme[] = [
  {
    id: 'cinematic-warm', label: 'Cinematic Warm', swatches: ['#492f21', '#a66839', '#e1c4a1'],
    surfaces: { wall: '#b5a08a', baseboard: '#785539', floor: '#fff8f0',
      shelf: '#bb8852', shelfLight: '#cf9c61', shelfSide: '#95663d' },
    light: { sky: '#fff6ec', ground: '#cdb9a9', fill: '#f5e4d4', window: '#fff0da',
      ambientGain: 0.94, fillGain: 1, windowGain: 1, exposure: 1 },
  },
  {
    id: 'cool-studio', label: 'Cool Studio', swatches: ['#303c4a', '#697583', '#abb3ba'],
    surfaces: { wall: '#8d9aaa', baseboard: '#667282', floor: '#edf1f8',
      shelf: '#b39572', shelfLight: '#c9ac86', shelfSide: '#887154' },
    light: { sky: '#e0eeff', ground: '#c2cbd5', fill: '#d8eaff', window: '#e0edff',
      ambientGain: 1.02, fillGain: 1.05, windowGain: 1.03, exposure: 1.01 },
  },
  {
    id: 'retro-film', label: 'Retro Film', swatches: ['#404231', '#80774e', '#c28c4c'],
    surfaces: { wall: '#a4a087', baseboard: '#716854', floor: '#f5e9d6',
      shelf: '#b9844c', shelfLight: '#c89555', shelfSide: '#90643c' },
    light: { sky: '#f1eedb', ground: '#d4c0a1', fill: '#ebe5cb', window: '#f4d69d',
      ambientGain: 0.93, fillGain: 0.95, windowGain: 0.88, exposure: 0.99 },
  },
  {
    id: 'midnight-blue', label: 'Midnight Blue', swatches: ['#16263b', '#315374', '#d2a459'],
    surfaces: { wall: '#596a83', baseboard: '#455169', floor: '#e4deef',
      shelf: '#b48b58', shelfLight: '#d0a66a', shelfSide: '#8d6c4b' },
    light: { sky: '#bacfea', ground: '#adb1c5', fill: '#b2c8ed', window: '#a7c9f9',
      ambientGain: 0.91, fillGain: 0.94, windowGain: 1.85, exposure: 0.98 },
  },
  {
    id: 'minimal-dark', label: 'Minimal Dark', swatches: ['#29292a', '#645f59', '#c8b6a0'],
    surfaces: { wall: '#706c67', baseboard: '#575553', floor: '#d5ccc4',
      shelf: '#a38a6e', shelfLight: '#bba287', shelfSide: '#796858' },
    light: { sky: '#e5e7eb', ground: '#bdbab8', fill: '#e5e6e7', window: '#e9dfd2',
      ambientGain: 0.9, fillGain: 0.87, windowGain: 0.82, exposure: 0.97 },
  },
  {
    id: 'y2k-neon', label: 'Y2K / Neon', swatches: ['#392744', '#b6539d', '#85aed2'],
    surfaces: { wall: '#806a8b', baseboard: '#725577', floor: '#eadcf5',
      shelf: '#bd895a', shelfLight: '#d4a16d', shelfSide: '#916345' },
    light: { sky: '#c5cafa', ground: '#c1a7c9', fill: '#809bff', fillOrigin: 'window', window: '#fdb3e4',
      ambientGain: 0.93, fillGain: 1.35, windowGain: 1.85, exposure: 1 },
  },
];

export const defaultOfficeTheme = officeThemes[0];
export const themeStorageKey = 'franz-office.color-theme';

export type LightingMode = 'Morning' | 'Noon' | 'Evening' | 'Night';
type Daylight = {
  name: LightingMode;
  sky: string; ground: string; sunColor: string; fill: string; lamp: string;
  sunOffset: [number, number];
  ambientIntensity: number; exposure: number; fillIntensity: number;
  sunPower: number; windowBounce: number; outside: number; shadowRadius: number;
  lampIntensity: number; emissiveIntensity: number;
};

export const daylightModes: readonly Daylight[] = [
  { name: 'Morning', sky: '#fff8ee', ground: '#ac9f97', sunColor: '#fff4df', fill: '#fff1df', lamp: '#ffdeab',
    sunOffset: [0, 0], ambientIntensity: 1.22, exposure: 1, fillIntensity: 43,
    sunPower: 2180, windowBounce: 4.6, outside: 1.05, shadowRadius: 2.5, lampIntensity: 0, emissiveIntensity: 0.40 },
  { name: 'Noon', sky: '#f3f7ff', ground: '#beb7b0', sunColor: '#fffaf4', fill: '#f6f1e9', lamp: '#fff4df',
    sunOffset: [-0.55, -0.8], ambientIntensity: 1.37, exposure: 1.02, fillIntensity: 48,
    sunPower: 2200, windowBounce: 5.4, outside: 1.22, shadowRadius: 2.1, lampIntensity: 0, emissiveIntensity: 0.22 },
  { name: 'Evening', sky: '#ebdbd2', ground: '#988888', sunColor: '#ffbc84', fill: '#ecdcca', lamp: '#ffd2a0',
    sunOffset: [0.8, 0.95], ambientIntensity: 1.03, exposure: 0.97, fillIntensity: 36,
    sunPower: 1650, windowBounce: 2.4, outside: 0.69, shadowRadius: 3.2, lampIntensity: 0.85, emissiveIntensity: 0.8 },
  { name: 'Night', sky: '#a6bcdf', ground: '#8f8993', sunColor: '#b7ceff', fill: '#adc4db', lamp: '#ffdaaa',
    sunOffset: [0.4, 0.65], ambientIntensity: 0.8, exposure: 0.95, fillIntensity: 20,
    sunPower: 32, windowBounce: 0.55, outside: 0.24, shadowRadius: 3.8, lampIntensity: 6.2, emissiveIntensity: 1.7 },
];
