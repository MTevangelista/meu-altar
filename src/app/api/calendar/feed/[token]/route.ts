import { unstable_rethrow } from 'next/navigation';
import { getCalendarFeed } from '@/lib/data/calendar';
import { buildCalendar } from '@/lib/ics';
import { icsResponse, textError } from '@/lib/ics-response';
import { toCalendarEvent } from '@/lib/mass-event';

const INVALID = 'Link de calendário inválido ou desligado.';

// Link de assinatura (RF-103): quem busca é o aplicativo de calendário, sem login; o token é a chave.
// Nada aqui pode registrar o token, nem o endereço da requisição.
export async function GET(_request: Request, ctx: RouteContext<'/api/calendar/feed/[token]'>) {
  const token = (await ctx.params).token.replace(/\.ics$/, '');
  // O mesmo para um token malformado, errado, trocado ou desligado.
  if (!/^[0-9a-f]{64}$/.test(token)) return textError(INVALID, 404);

  let masses;
  try {
    masses = await getCalendarFeed(token);
  } catch (error) {
    // O pré-render e a navegação do Next usam erros próprios, que precisam seguir adiante.
    unstable_rethrow(error);
    console.error('Falha ao montar o calendário', error instanceof Error ? error.message : error);
    return textError('Não foi possível montar o calendário agora. Tente de novo.', 500);
  }
  if (!masses) return textError(INVALID, 404);

  return icsResponse(buildCalendar(masses.map(toCalendarEvent), { name: 'Meu Altar' }), 'meu-altar.ics', 'inline');
}
