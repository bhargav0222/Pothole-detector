import { Platform } from 'react-native';

// ─── Modern Light Palette (default) ─────────────────────────────────────────
// Clean, minimal iOS 17-inspired: white backgrounds, bold black type,
// soft pastel action cards, dark pill navigation.
export const modern = {
  background: '#FFFFFF',
  surface: '#F7F7F7',
  surfaceElevated: '#FFFFFF',
  mutedSurface: '#F0F0F0',
  border: '#E8E8E8',
  borderStrong: '#D0D0D0',
  textPrimary: '#0D0D0D',
  textSecondary: '#6B6B6B',
  textTertiary: '#A0A0A0',
  heading: '#0D0D0D',
  primary: '#1A1A1A',          // dark pill / FAB
  primaryFg: '#FFFFFF',
  secondary: '#6B6B6B',
  destructive: '#DC2626',
  destructiveBg: 'rgba(220,38,38,0.08)',
  success: '#16A34A',
  successBg: 'rgba(22,163,74,0.08)',
  warning: '#D97706',
  warningBg: 'rgba(217,119,6,0.08)',
  info: '#2563EB',
  infoBg: 'rgba(37,99,235,0.08)',
  // Pastel action card fills
  cardBlue: '#DBEAFE',         // Report Pothole
  cardBlueFg: '#1E40AF',
  cardGreen: '#DCFCE7',        // My Reports / Whole Road
  cardGreenFg: '#166534',
  cardYellow: '#FEF9C3',       // Road Map
  cardYellowFg: '#854D0E',
  cardLavender: '#EDE9FE',     // Stats
  cardLavenderFg: '#5B21B6',
  cardOrange: '#FFEDD5',       // misc
  cardOrangeFg: '#9A3412',
  mapMarkerBlue: '#2563EB',
  cardRing: 'rgba(0,0,0,0.04)',
  overlay: 'rgba(0,0,0,0.40)',
  inputBg: '#F7F7F7',
  shadow: 'rgba(0,0,0,0.07)',
} as const;

// ─── Retro / Old-Fashioned Palette (dark toggle) ─────────────────────────────
export const dark = {
  background: '#0D0900',       // near-black warm base
  surface: '#1C1000',          // dark brown surface
  mutedSurface: '#261600',     // slightly lighter brown
  border: '#5C3800',           // warm amber-brown border
  textPrimary: '#FFFDE7',      // cream / off-white
  textSecondary: '#C8A96E',    // aged parchment / tan
  heading: '#FFE082',          // bright vintage amber
  primary: '#F5C518',          // classic amber-yellow (like old road signs)
  primaryHex: '#F5C518',
  secondary: '#CC3300',        // vintage brick-red
  destructive: '#CC1100',      // deep danger-red
  destructiveBg: 'rgba(204,17,0,0.15)',
  success: '#2D6A2D',          // forest green
  successBg: 'rgba(45,106,45,0.20)',
  mapMarkerBlue: '#1A6E3C',    // dark green map pin (fits retro palette)
  cardRing: 'rgba(245,197,24,0.10)',  // faint yellow ring
  overlay: 'rgba(0,0,0,0.65)',
  inputBg: 'rgba(245,197,24,0.04)',
  shadow: 'rgba(0,0,0,0.40)',
} as const;

export const light = modern; // alias

export type ThemeColors = typeof modern;

export const radii = {
  none: 0,
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  '2xl': 28,
  '3xl': 36,
  full: 9999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 48,
} as const;

const systemFont = Platform.select({ ios: 'System', default: 'sans-serif' });
const systemMono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export const typography = {
  fontFamily: systemFont,
  fontFamilyRegular: systemFont,
  fontFamilyMedium: systemFont,
  fontFamilyBold: systemFont,
  fontFamilyExtraBold: systemFont,
  monoFamily: systemMono,
  sizes: {
    xs: 12,
    sm: 14,
    base: 16,
    lg: 18,
    xl: 20,
    '2xl': 24,
    '3xl': 30,
    '4xl': 36,
    '5xl': 48,
    '6xl': 60,
  },
  weights: {
    thin: '100' as const,
    normal: '400' as const,
    medium: '500' as const,
    bold: '700' as const,
    extrabold: '800' as const,
  },
};
