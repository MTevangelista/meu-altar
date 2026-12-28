import { unstable_rethrow } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { getScheduleExport } from '@/lib/data/schedule-export';
import { renderPdf } from '@/lib/schedule-export/pdf';

const HEADERS = { 'Cache-Control': 'private, no-store' };

// PDF do mês publicado (RF-89, RF-100).
export async function GET(request: NextRequest) {
  try {
    const found = await getScheduleExport(request.nextUrl.searchParams);
    if ('error' in found) return Response.json({ error: found.error }, { status: found.status, headers: HEADERS });
    return new Response(new Uint8Array(await renderPdf(found.document)), {
      headers: {
        ...HEADERS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${found.baseName}.pdf"`,
      },
    });
  } catch (error) {
    // O pré-render e a navegação do Next usam erros próprios, que precisam seguir adiante.
    unstable_rethrow(error);
    console.error('Falha ao gerar o PDF da escala', error);
    return Response.json({ error: 'Não foi possível gerar o PDF. Tente de novo.' }, { status: 500, headers: HEADERS });
  }
}
