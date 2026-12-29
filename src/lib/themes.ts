import type { CardThemeId } from '../types/bingo';

export interface CardTheme {
  id: CardThemeId;
  label: string;
  primary: string;      // Header bar, primary border
  primaryRgb: [number, number, number];
  softTint: string;     // Subtle free-space or alternating cell tint
  softTintRgb: [number, number, number];
  borderRgb: [number, number, number];
  textOnPrimary: string;
}

export const CARD_THEMES: Record<CardThemeId, CardTheme> = {
  emerald: {
    id: 'emerald',
    label: 'Vinyl Emerald',
    primary: '#15803d',
    primaryRgb: [21, 128, 61],
    softTint: '#f0fdf4',
    softTintRgb: [240, 253, 244],
    borderRgb: [187, 247, 208],
    textOnPrimary: '#ffffff',
  },
  ink: {
    id: 'ink',
    label: 'Pressroom Ink',
    primary: '#18181b',
    primaryRgb: [24, 24, 27],
    softTint: '#f4f4f5',
    softTintRgb: [244, 244, 245],
    borderRgb: [212, 212, 216],
    textOnPrimary: '#ffffff',
  },
  navy: {
    id: 'navy',
    label: 'Classic Navy',
    primary: '#1e3a5f',
    primaryRgb: [30, 58, 95],
    softTint: '#f0f5fa',
    softTintRgb: [240, 245, 250],
    borderRgb: [191, 212, 235],
    textOnPrimary: '#ffffff',
  },
  burgundy: {
    id: 'burgundy',
    label: 'Velvet Wine',
    primary: '#7f1d32',
    primaryRgb: [127, 29, 50],
    softTint: '#fdf2f4',
    softTintRgb: [253, 242, 244],
    borderRgb: [245, 198, 209],
    textOnPrimary: '#ffffff',
  },
  slate: {
    id: 'slate',
    label: 'Studio Slate',
    primary: '#334155',
    primaryRgb: [51, 65, 85],
    softTint: '#f1f5f9',
    softTintRgb: [241, 245, 249],
    borderRgb: [203, 213, 225],
    textOnPrimary: '#ffffff',
  },
};

export const THEME_LIST: CardTheme[] = Object.values(CARD_THEMES);
