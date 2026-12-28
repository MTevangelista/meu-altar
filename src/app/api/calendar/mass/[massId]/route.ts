import type { NextRequest } from 'next/server';
import { getUpcomingMasses } from '@/lib/data/roster';
import { buildCalendar, fromBrazilTime } from '@/lib/ics';
import { icsResponse, textError } from '@/lib/ics-response';
import { toCalendarEvent } from '@/lib/mass-event';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// "Adicionar ao calendário" de uma missa (RF-103): só para quem a vê em "próximas missas".
export async function GET(request: NextRequest, ctx: RouteContext<'/api/calendar/mass/[massId]'>) {
  const { massId } = await ctx.params;
  const serverId = request.nextUrl.searchParams.get('server');

  const supabase = await createServerSupabaseClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims.sub;
  if (!userId) return textError('Entre na sua conta para adicionar a missa ao calendário.', 401);

  const mass = (await getUpcomingMasses()).find((item) => item.massId === massId && item.serverId === serverId);
  if (!mass) return textError('Missa não encontrada entre as suas próximas missas.', 404);

  // O nome só vai no evento quando a missa é de um dependente.
  const { data: own } = await supabase
    .from('altar_server')
    .select('id')
    .eq('id', mass.serverId)
    .eq('user_id', userId)
    .maybeSingle();

  const event = toCalendarEvent({
    ...mass,
    serverName: own ? null : mass.serverName,
    start: fromBrazilTime(mass.date, mass.time),
  });
  return icsResponse(buildCalendar([event], { name: 'Meu Altar' }), `missa-${mass.date}.ics`);
}
