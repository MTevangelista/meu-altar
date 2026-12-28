import { unstable_rethrow } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { getScheduleExport } from '@/lib/data/schedule-export';
import { layoutImages, renderImage } from '@/lib/schedule-export/image';

const HEADERS = { 'Cache-Control': 'private, no-store' };

// Uma imagem do mês publicado (RF-89, RF-100). Um mês cheio vira várias: "page" escolhe qual, e o cabeçalho
// X-Page-Count diz quantas são.
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const found = await getScheduleExport(params);
    if ('error' in found) return Response.json({ error: found.error }, { status: found.status, headers: HEADERS });

    const pages = await layoutImages(found.document);
    const number = Number(params.get('page') ?? 1);
    const page = pages[number - 1];
    if (!page) return Response.json({ error: 'Essa imagem não existe.' }, { status: 404, headers: HEADERS });

    const suffix = pages.length > 1 ? `-${number}` : '';
    return new Response(await renderImage(page), {
      headers: {
        ...HEADERS,
        'Content-Type': 'image/png',
        'Content-Disposition': `attachment; filename="${found.baseName}${suffix}.png"`,
        'X-Page-Count': String(pages.length),
      },
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error('Falha ao gerar a imagem da escala', error);
    return Response.json({ error: 'Não foi possível gerar a imagem. Tente de novo.' }, { status: 500, headers: HEADERS });
  }
}
