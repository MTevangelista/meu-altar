import 'server-only';
import type { Ministry } from '@/lib/labels';
import type { CalendarMass } from '@/lib/mass-event';
import { createAnonSupabaseClient } from '@/lib/supabase/anon';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// Desde quando existe o link de calendário da conta; nulo = não há link.
export async function getCalendarFeedSince(): Promise<string | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('my_calendar_feed');
  if (error) throw new Error(`Não foi possível ler o link do calendário: ${error.message}`);
  return data as string | null;
}

// As missas do link. Nulo = link inválido, trocado ou desligado. O token nunca entra em mensagem nem em log.
export async function getCalendarFeed(token: string): Promise<CalendarMass[] | null> {
  const supabase = await createAnonSupabaseClient();
  const { data, error } = await supabase.rpc('get_calendar_feed', { p_token: token });
  if (error) throw new Error(`Não foi possível ler o calendário: ${error.code} ${error.message}`);
  if (!data) return null;
  type Row = {
    mass_id: string;
    server_id: string;
    server_name: string | null;
    ministry: Ministry;
    community_name: string;
    starts_at: string;
    title: string | null;
    all_vested: boolean;
    canceled: boolean;
    skills: string[];
  };
  return (data as { events: Row[] }).events.map((row) => ({
    massId: row.mass_id,
    serverId: row.server_id,
    serverName: row.server_name,
    ministry: row.ministry,
    communityName: row.community_name,
    start: new Date(row.starts_at),
    title: row.title,
    allVested: row.all_vested,
    canceled: row.canceled,
    skills: row.skills,
  }));
}
