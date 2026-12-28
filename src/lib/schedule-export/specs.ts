// Medidas das duas saídas.
import type { Fill, Ink, PageSpec } from './layout';

// A4 em pontos, duas colunas.
export const PDF_SPEC: PageSpec = {
  width: 595.28,
  height: 841.89,
  fit: false,
  margin: 34,
  columns: 2,
  gap: 14,
  padding: 8,
  spacing: 9,
  sizes: { parish: 15, subtitle: 11.5, heading: 9.5, title: 11, detail: 8.5, person: 9.5 },
  fullHeaderEveryPage: false,
};

// Para o WhatsApp: 1080 px de largura e no máximo 1600 de altura, o maior lado que a compressão dele mantém.
export const IMAGE_SPEC: PageSpec = {
  width: 1080,
  height: 1600,
  fit: true,
  margin: 32,
  columns: 2,
  gap: 16,
  padding: 16,
  spacing: 16,
  sizes: { parish: 40, subtitle: 32, heading: 24, title: 27, detail: 22, person: 24 },
  fullHeaderEveryPage: true,
};

// As cores das telas (globals.css).
export const INK_COLORS: Record<Ink, string> = {
  ink: '#1e1a16',
  muted: '#6b6259',
  accent: '#8a3b12',
  warning: '#7a4f00',
  white: '#ffffff',
};
export const FILL_COLORS: Record<Fill, string> = { accent: '#8a3b12', danger: '#a12a1a', line: '#efe8df' };
export const BORDER_COLOR = '#d8cec3';
