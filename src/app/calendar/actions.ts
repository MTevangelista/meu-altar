'use server';

import { refresh } from 'next/cache';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { getSiteUrl } from '@/lib/site-url';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type CalendarLinkResult = { error?: string; link?: string };

// Gera o link (ou troca: o anterior para de funcionar). O endereço completo só existe nesta resposta.
export async function createCalendarLink(): Promise<CalendarLinkResult> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('create_calendar_feed');
  if (error) return { error: rpcErrorMessage(error, 'Não foi possível gerar o link. Tente de novo.') };
  const link = `${await getSiteUrl()}/api/calendar/feed/${data as string}.ics`;
  refresh();
  return { link };
}

export async function removeCalendarLink(): Promise<CalendarLinkResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('delete_calendar_feed');
  if (error) return { error: rpcErrorMessage(error, 'Não foi possível desligar o link. Tente de novo.') };
  refresh();
  return {};
}
