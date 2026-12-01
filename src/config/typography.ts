import { loadFont as loadCinzel } from '@remotion/google-fonts/Cinzel';
import { loadFont as loadCormorantGaramond } from '@remotion/google-fonts/CormorantGaramond';
import { loadFont as loadEBGaramond } from '@remotion/google-fonts/EBGaramond';
import { loadFont as loadLora } from '@remotion/google-fonts/Lora';
import { loadFont as loadPlayfairDisplay } from '@remotion/google-fonts/PlayfairDisplay';

export interface TypographyConfig {
  fontFamily: string;
  fontSizeSmall: number;
  fontSizeMedium: number;
  fontSizeLarge: number;
  highlightSizeBoost: number;
  fontWeightNormal: number;
  fontWeightActive: number;
  colorActive: string;
  colorInactive: string;
  letterSpacing: string;
  lineHeight: number;
  highlightItalic: boolean;
}

type FontLoader = () => { fontFamily: string };

const GOOGLE_FONT_LOADERS: Record<string, FontLoader> = {
  playfairdisplay: () =>
    loadPlayfairDisplay('normal', {
      weights: ['400', '600', '700'],
      subsets: ['latin'],
    }),
  cormorantgaramond: () =>
    loadCormorantGaramond('normal', {
      weights: ['400', '600', '700'],
      subsets: ['latin'],
    }),
  ebgaramond: () =>
    loadEBGaramond('normal', {
      weights: ['400', '600', '700'],
      subsets: ['latin'],
    }),
  cinzel: () =>
    loadCinzel('normal', {
      weights: ['400', '600', '700'],
      subsets: ['latin'],
    }),
  lora: () =>
    loadLora('normal', {
      weights: ['400', '600', '700'],
      subsets: ['latin'],
    }),
};

const loadedFontFamilies = new Map<string, string>();

function loadCachedGoogleFont(key: string): string {
  const cached = loadedFontFamilies.get(key);
  if (cached) {
    return cached;
  }
  const loader =
    GOOGLE_FONT_LOADERS[key] ?? GOOGLE_FONT_LOADERS.playfairdisplay;
  const loaded = loader().fontFamily;
  loadedFontFamilies.set(key, loaded);
  return loaded;
}

function normalizeFontKey(rawFamily: string): string {
  return rawFamily.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Resolve and cache the configured Google Font (or custom CSS font with Playfair Display fallback).
 */
export function resolveFontFamily(rawFamily: string): string {
  const key = normalizeFontKey(rawFamily);
  if (key in GOOGLE_FONT_LOADERS) {
    const loaded = loadCachedGoogleFont(key);
    return `${loaded}, "${rawFamily}", Georgia, serif`;
  }

  const fallback = loadCachedGoogleFont('playfairdisplay');
  return `"${rawFamily}", ${fallback}, Georgia, serif`;
}

function stripInlineCommentAndQuotes(raw: string): string {
  const trimmed = raw.trim();
  const quoteMatch = trimmed.match(/^(['"])(.*)\1(?:\s+#.*)?$/);
  if (quoteMatch) {
    return quoteMatch[2].trim();
  }
  const hashIdx = trimmed.indexOf(' #');
  const withoutComment =
    hashIdx >= 0 ? trimmed.slice(0, hashIdx).trim() : trimmed;
  return withoutComment.replace(/^['"]|['"]$/g, '').trim();
}

function readEnvRaw(key: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) {
    return undefined;
  }
  const value = process.env[key];
  if (value === undefined) {
    return undefined;
  }
  const cleaned = stripInlineCommentAndQuotes(value);
  return cleaned.length > 0 ? cleaned : undefined;
}

function readEnvString(key: string, fallback: string): string {
  return readEnvRaw(key) ?? fallback;
}

function readEnvNumber(key: string, fallback: number, min = 0): number {
  const raw = readEnvRaw(key);
  if (raw === undefined) {
    return fallback;
  }
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < min) {
    return fallback;
  }
  return parsed;
}

function readEnvBool(key: string, fallback: boolean): boolean {
  const raw = readEnvRaw(key);
  if (raw === undefined) {
    return fallback;
  }
  return !['false', '0', 'no', 'n', 'off'].includes(raw.toLowerCase());
}

/**
 * Read typography configuration from REMOTION_FONT_* environment variables with safe defaults.
 */
export function getTypographyConfig(): TypographyConfig {
  const rawFamily = readEnvString('REMOTION_FONT_FAMILY', 'Playfair Display');

  return {
    fontFamily: resolveFontFamily(rawFamily),
    fontSizeSmall: readEnvNumber('REMOTION_FONT_SIZE_SMALL', 15, 1),
    fontSizeMedium: readEnvNumber('REMOTION_FONT_SIZE_MEDIUM', 22, 1),
    fontSizeLarge: readEnvNumber('REMOTION_FONT_SIZE_LARGE', 34, 1),
    highlightSizeBoost: readEnvNumber(
      'REMOTION_FONT_HIGHLIGHT_SIZE_BOOST',
      4,
      0,
    ),
    fontWeightNormal: readEnvNumber('REMOTION_FONT_WEIGHT_NORMAL', 400, 100),
    fontWeightActive: readEnvNumber('REMOTION_FONT_WEIGHT_ACTIVE', 600, 100),
    colorActive: readEnvString('REMOTION_FONT_COLOR_ACTIVE', '#FFFFFF'),
    colorInactive: readEnvString('REMOTION_FONT_COLOR_INACTIVE', '#EDE7E1'),
    letterSpacing: readEnvString('REMOTION_FONT_LETTER_SPACING', '0.02em'),
    lineHeight: readEnvNumber('REMOTION_FONT_LINE_HEIGHT', 1.2, 0.5),
    highlightItalic: readEnvBool('REMOTION_FONT_HIGHLIGHT_ITALIC', true),
  };
}
