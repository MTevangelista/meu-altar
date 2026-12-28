import 'server-only';
import PDFDocument from 'pdfkit';
import type { ExportDocument } from './document';
import { createMeasure, loadFonts } from './fonts';
import { layoutDocument } from './layout';
import { BORDER_COLOR, FILL_COLORS, INK_COLORS, PDF_SPEC } from './specs';

// PDF A4 com texto selecionável.
export async function renderPdf(document: ExportDocument): Promise<Buffer> {
  const [{ regular, bold }, measure] = await Promise.all([loadFonts(), createMeasure()]);
  const pages = layoutDocument(document, PDF_SPEC, measure);

  const doc = new PDFDocument({
    autoFirstPage: false,
    font: regular as unknown as string,
    lang: 'pt-BR',
    displayTitle: true,
    info: { Title: `Escala de ${document.ministry} · ${document.month}`, Author: document.parishName },
  });
  doc.registerFont('regular', regular);
  doc.registerFont('bold', bold);

  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  for (const page of pages) {
    doc.addPage({ size: [page.width, page.height], margin: 0 });
    for (const box of page.boxes) {
      doc.rect(box.x, box.y, box.width, box.height);
      if (box.fill) doc.fill(FILL_COLORS[box.fill]);
      else doc.lineWidth(0.7).stroke(BORDER_COLOR);
    }
    for (const text of page.texts) {
      doc
        .font(text.bold ? 'bold' : 'regular')
        .fontSize(text.size)
        .fillColor(INK_COLORS[text.ink])
        .text(text.text, text.x, text.y, { lineBreak: false });
    }
  }
  doc.end();
  return finished;
}
