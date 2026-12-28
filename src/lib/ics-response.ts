// Respostas das rotas de calendário: o arquivo não pode ficar em cache de terceiros nem ser indexado.
const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };

export function icsResponse(body: string, fileName: string, disposition: 'inline' | 'attachment' = 'attachment'): Response {
  return new Response(body, {
    headers: {
      ...PRIVATE_HEADERS,
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `${disposition}; filename="${fileName}"`,
    },
  });
}

export function textError(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: { ...PRIVATE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
