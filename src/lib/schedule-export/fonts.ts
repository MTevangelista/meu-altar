import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import './text-decoder-fix';
import type { Measure } from './layout';

// Inter, a fonte das telas. Fica no projeto (src/assets/fonts, com a licença): nada é buscado fora.
let cached: Promise<{ regular: Buffer; bold: Buffer }> | undefined;

export function loadFonts() {
  cached ??= Promise.all([
    readFile(path.join(process.cwd(), 'src/assets/fonts/Inter-Regular.ttf')),
    readFile(path.join(process.cwd(), 'src/assets/fonts/Inter-Bold.ttf')),
  ]).then(([regular, bold]) => ({ regular, bold }));
  return cached;
}

// Largura de um texto, medida com os mesmos arquivos de fonte usados para desenhar.
export async function createMeasure(): Promise<Measure> {
  const { regular, bold } = await loadFonts();
  const doc = new PDFDocument({ autoFirstPage: false, font: regular as unknown as string });
  doc.registerFont('regular', regular);
  doc.registerFont('bold', bold);
  return (text, size, isBold) => doc.font(isBold ? 'bold' : 'regular').fontSize(size).widthOfString(text);
}
