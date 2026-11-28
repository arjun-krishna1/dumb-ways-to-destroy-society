/** The game palette from GAME_DESIGN.md §2. Use these names, never raw hex in microgames. */
export const C = {
  navy: '#1B2140',
  ink: '#1B2140',
  paper: '#FFF7DB',
  paperShade: '#F3E9B8',
  white: '#FFFFFF',
  offWhite: '#F7F4EC',
  mint: '#BFE8D9',
  mintDeep: '#8FD1BA',
  yellow: '#FFD566',
  yellowDeep: '#F2B93B',
  coral: '#F79C8C',
  coralDeep: '#E5705E',
  lilac: '#C3B4F2',
  lilacDeep: '#A592E0',
  pink: '#F7A8C4',
  cyan: '#39C6E8',
  red: '#D8402F',
  green: '#5FD3A8',
  greenDeep: '#12805C',
  grey: '#9AA1B8',
  greyLight: '#D5D9E6',
  cardboard: '#D9B98A',
  cardboardDeep: '#B9935F',
  wood: '#B98552',
  sky: '#BDE6F5',
  skyDeep: '#8DCFEA',
  night: '#2A2F4A',
} as const;

export type TabColour = 'yellow' | 'coral' | 'lilac' | 'mint' | 'white' | 'pink' | 'cyan' | 'navy';

/** Body fill, fold (lighter) and edge-shade (darker) for each Tab colour. */
export const TAB_COLOURS: Record<TabColour, { body: string; fold: string; shade: string }> = {
  yellow: { body: '#FFC94D', fold: '#FFE39A', shade: '#E8A92A' },
  coral: { body: '#F58A7A', fold: '#FBC0B5', shade: '#DE6A58' },
  lilac: { body: '#BBA8F0', fold: '#DDD3FA', shade: '#9C86DE' },
  mint: { body: '#8FD9BE', fold: '#C9F0E1', shade: '#6CC0A2' },
  white: { body: '#FAF8F2', fold: '#FFFFFF', shade: '#DCD8CC' },
  pink: { body: '#F7A8C4', fold: '#FCD3E2', shade: '#E185A6' },
  cyan: { body: '#7FD8EE', fold: '#C2EEF8', shade: '#4FBCD9' },
  navy: { body: '#2C3460', fold: '#4A5388', shade: '#1B2140' },
};

export type ActTheme = 'mint' | 'yellow' | 'coral' | 'sky' | 'night' | 'paper';

export const THEMES: Record<ActTheme, { wall: string; wallDeep: string; desk: string; deskDeep: string; bar: string; accent: string }> = {
  mint: { wall: '#CDEEE2', wallDeep: '#BFE8D9', desk: '#8FD1BA', deskDeep: '#76BFA6', bar: '#3E6E63', accent: '#12805C' },
  yellow: { wall: '#FFE7A3', wallDeep: '#FFD566', desk: '#F2B93B', deskDeep: '#D9A12C', bar: '#6E5420', accent: '#B07A10' },
  coral: { wall: '#FBC3B8', wallDeep: '#F79C8C', desk: '#E5705E', deskDeep: '#C9594A', bar: '#6E2E28', accent: '#B23A2C' },
  sky: { wall: '#D3EEF8', wallDeep: '#BDE6F5', desk: '#8FD1BA', deskDeep: '#76BFA6', bar: '#2F5F75', accent: '#12805C' },
  night: { wall: '#2A2F4A', wallDeep: '#232842', desk: '#1B2140', deskDeep: '#151a33', bar: '#0F1226', accent: '#9AA1B8' },
  paper: { wall: '#FFF7DB', wallDeep: '#F3E9B8', desk: '#E9D9A0', deskDeep: '#D8C584', bar: '#5E5536', accent: '#D8402F' },
};

export const actTheme = (act: number): ActTheme => (act === 2 ? 'yellow' : act === 3 ? 'coral' : 'mint');

export const FONT_DISPLAY = '"Baloo 2", "Trebuchet MS", system-ui, sans-serif';
export const FONT_BODY = 'Figtree, system-ui, -apple-system, "Segoe UI", sans-serif';
