export type OfficeTheme = {
  id: string;
  label: string;
  swatches: readonly [string, string, string];
  surfaces: {
    wall: string;
    baseboard: string;
    floor: string;
    floorLine: string;
    shelf: string;
    shelfLight: string;
    shelfSide: string;
  };
  light: {
    sky: string;
    ground: string;
    key: string;
    fill: string;
    fillOrigin?: 'window';
    window: string;
    ambientGain: number;
    fillGain: number;
    windowGain: number;
    exposure: number;
  };
};

// Surface colors are sRGB reflectances. Light colors tint the illuminants of
// each time of day in linear space. The floor lamp has its own bulb color.
export const officeThemes: readonly OfficeTheme[] = [
  {
    id: 'cinematic-warm', label: 'Cinematic Warm', swatches: ['#492f21', '#a66839', '#e1c4a1'],
    surfaces: { wall: '#564339', baseboard: '#80604b', floor: '#9e7452', floorLine: '#826045',
      shelf: '#bb8852', shelfLight: '#cf9c61', shelfSide: '#95663d' },
    light: { sky: '#fff3e6', ground: '#cdb9a9', key: '#fff0d8', fill: '#f5e4d4', window: '#ffd49c',
      ambientGain: 0.94, fillGain: 1, windowGain: 1, exposure: 1 },
  },
  {
    id: 'cool-studio', label: 'Cool Studio', swatches: ['#303c4a', '#697583', '#abb3ba'],
    surfaces: { wall: '#495668', baseboard: '#667282', floor: '#7c838c', floorLine: '#69717a',
      shelf: '#b39572', shelfLight: '#c9ac86', shelfSide: '#887154' },
    light: { sky: '#e0eeff', ground: '#c2cbd5', key: '#f4f8ff', fill: '#d8eaff', window: '#d4e6ff',
      ambientGain: 1.02, fillGain: 1.05, windowGain: 1.03, exposure: 1.01 },
  },
  {
    id: 'retro-film', label: 'Retro Film', swatches: ['#404231', '#80774e', '#c28c4c'],
    surfaces: { wall: '#54553b', baseboard: '#716854', floor: '#897454', floorLine: '#736249',
      shelf: '#b9844c', shelfLight: '#c89555', shelfSide: '#90643c' },
    light: { sky: '#f1eedb', ground: '#d4c0a1', key: '#ffebc6', fill: '#ebe5cb', window: '#f4d69d',
      ambientGain: 0.93, fillGain: 0.95, windowGain: 0.88, exposure: 0.99 },
  },
  {
    id: 'midnight-blue', label: 'Midnight Blue', swatches: ['#16263b', '#315374', '#d2a459'],
    surfaces: { wall: '#2e3e59', baseboard: '#455169', floor: '#636173', floorLine: '#575163',
      shelf: '#b48b58', shelfLight: '#d0a66a', shelfSide: '#8d6c4b' },
    light: { sky: '#bacfea', ground: '#adb1c5', key: '#fff0d8', fill: '#b2c8ed', window: '#85b6fa',
      ambientGain: 0.91, fillGain: 0.94, windowGain: 1.85, exposure: 0.98 },
  },
  {
    id: 'minimal-dark', label: 'Minimal Dark', swatches: ['#29292a', '#645f59', '#c8b6a0'],
    surfaces: { wall: '#3d3d3e', baseboard: '#575553', floor: '#68635f', floorLine: '#5a5552',
      shelf: '#a38a6e', shelfLight: '#bba287', shelfSide: '#796858' },
    light: { sky: '#e5e7eb', ground: '#bdbab8', key: '#fcf6ed', fill: '#e5e6e7', window: '#e9dfd2',
      ambientGain: 0.9, fillGain: 0.87, windowGain: 0.82, exposure: 0.97 },
  },
  {
    id: 'y2k-neon', label: 'Y2K / Neon', swatches: ['#392744', '#b6539d', '#85aed2'],
    surfaces: { wall: '#50385f', baseboard: '#725577', floor: '#726880', floorLine: '#70596d',
      shelf: '#bd895a', shelfLight: '#d4a16d', shelfSide: '#916345' },
    light: { sky: '#c5cafa', ground: '#c1a7c9', key: '#ffedec', fill: '#809bff', fillOrigin: 'window', window: '#ff88d5',
      ambientGain: 0.93, fillGain: 1.35, windowGain: 1.85, exposure: 1 },
  },
];

export const defaultOfficeTheme = officeThemes[0];
export const themeStorageKey = 'franz-office.color-theme';

export type LightingMode = 'Morning' | 'Noon' | 'Evening' | 'Night';
type Daylight = {
  name: LightingMode;
  sky: string; ground: string; key: string; fill: string; lamp: string;
  keyPosition: [number, number, number];
  ambientIntensity: number; exposure: number; keyIntensity: number; fillIntensity: number;
  windowIntensity: number; shadowRadius: number; shadowIntensity: number;
  lampIntensity: number; emissiveIntensity: number;
};

export const daylightModes: readonly Daylight[] = [
  { name: 'Morning', sky: '#fff8f1', ground: '#ac9f97', key: '#fff0dd', fill: '#edf3fb', lamp: '#ffdeab',
    keyPosition: [-5.5, 9, 8], ambientIntensity: 1.12, exposure: 1.0, keyIntensity: 260, fillIntensity: 13,
    windowIntensity: 215, shadowRadius: 3.4, shadowIntensity: 0.84, lampIntensity: 0, emissiveIntensity: 0.40 },
  { name: 'Noon', sky: '#eff5ff', ground: '#beb7b0', key: '#fffaf4', fill: '#f0f2f8', lamp: '#fff4df',
    keyPosition: [-2.5, 12, 5], ambientIntensity: 1.48, exposure: 1.05, keyIntensity: 345, fillIntensity: 15,
    windowIntensity: 250, shadowRadius: 2.4, shadowIntensity: 0.8, lampIntensity: 0, emissiveIntensity: 0.22 },
  { name: 'Evening', sky: '#ebdbd2', ground: '#988888', key: '#ffc294', fill: '#d7dfed', lamp: '#ffd2a0',
    keyPosition: [-7, 6.4, 6], ambientIntensity: 0.98, exposure: 0.97, keyIntensity: 235, fillIntensity: 10,
    windowIntensity: 180, shadowRadius: 4, shadowIntensity: 0.87, lampIntensity: 0.75, emissiveIntensity: 0.8 },
  { name: 'Night', sky: '#b8cce6', ground: '#8f8993', key: '#acbed5', fill: '#adc4db', lamp: '#ffdaaa',
    keyPosition: [-2, 6, 4], ambientIntensity: 0.91, exposure: 0.95, keyIntensity: 36, fillIntensity: 3.4,
    windowIntensity: 26, shadowRadius: 4, shadowIntensity: 0.76, lampIntensity: 6.2, emissiveIntensity: 1.7 },
];
