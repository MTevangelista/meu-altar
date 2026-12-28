import 'server-only';
import { ImageResponse } from 'next/og';
import type { ExportDocument } from './document';
import { createMeasure, loadFonts } from './fonts';
import { layoutDocument, type Page } from './layout';
import { BORDER_COLOR, FILL_COLORS, IMAGE_SPEC, INK_COLORS } from './specs';

export async function layoutImages(document: ExportDocument): Promise<Page[]> {
  return layoutDocument(document, IMAGE_SPEC, await createMeasure());
}

// Uma página como PNG. Tudo em posição fixa: a quebra de linha já foi decidida no layout.
export async function renderImage(page: Page): Promise<ArrayBuffer> {
  const { regular, bold } = await loadFonts();
  const response = new ImageResponse(
    (
      <div style={{ display: 'flex', position: 'relative', width: '100%', height: '100%', background: '#ffffff' }}>
        {page.boxes.map((box, index) => (
          <div
            key={`box-${index}`}
            style={{
              display: 'flex',
              position: 'absolute',
              left: box.x,
              top: box.y,
              width: box.width,
              height: box.height,
              ...(box.fill
                ? { background: FILL_COLORS[box.fill], borderRadius: box.fill === 'line' ? 0 : 8 }
                : { border: `2px solid ${BORDER_COLOR}`, borderRadius: 14 }),
            }}
          />
        ))}
        {page.texts.map((text, index) => (
          <div
            key={`text-${index}`}
            style={{
              display: 'flex',
              position: 'absolute',
              left: text.x,
              top: text.y,
              fontSize: text.size,
              fontWeight: text.bold ? 700 : 400,
              lineHeight: 1.25,
              whiteSpace: 'nowrap',
              color: INK_COLORS[text.ink],
            }}
          >
            {text.text}
          </div>
        ))}
      </div>
    ),
    {
      width: page.width,
      height: page.height,
      fonts: [
        { name: 'Inter', data: regular, weight: 400, style: 'normal' },
        { name: 'Inter', data: bold, weight: 700, style: 'normal' },
      ],
    },
  );
  // Lido inteiro aqui: um erro no desenho vira resposta de erro, não um arquivo pela metade.
  return response.arrayBuffer();
}
