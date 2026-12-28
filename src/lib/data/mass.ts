import 'server-only';
import { notFound } from 'next/navigation';
import type { Session } from '@/lib/data/session';
import type { MassType } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type MassCommunity = { id: string; name: string; abbreviation: string; active: boolean };

// As paróquias em que quem está logado é da equipe, e em quais comunidades ele mexe nas missas.
export type MassParish = {
  id: string;
  name: string;
  communities: (MassCommunity & { canManage: boolean })[];
};

export type Mass = {
  id: string;
  parishId: string;
  community: MassCommunity;
  recurrenceId: string | null;
  date: string;
  time: string;
  title: string | null;
  type: MassType;
  allVested: boolean;
  notes: string | null;
  canceled: boolean;
  hasRoster: boolean;
};

export type Recurrence = {
  id: string;
  communityId: string;
  weekday: number;
  time: string;
  title: string | null;
  type: MassType;
  allVested: boolean;
  startsOn: string;
  endsOn: string | null;
};

type MassRecord = {
  id: string;
  parish_id: string;
  community_id: string;
  community_name: string;
  community_abbreviation: string;
  community_active: boolean;
  recurrence_id: string | null;
  local_date: string;
  local_time: string;
  title: string | null;
  mass_type: MassType;
  all_vested: boolean;
  notes: string | null;
  canceled: boolean;
  has_roster: boolean;
};

type RecurrenceRecord = {
  id: string;
  community_id: string;
  weekday: number;
  start_time: string;
  title: string | null;
  mass_type: MassType;
  all_vested: boolean;
  starts_on: string;
  ends_on: string | null;
};

const RECURRENCE_COLUMNS = 'id, community_id, weekday, start_time, title, mass_type, all_vested, starts_on, ends_on';

const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// A mesma regra de manages_masses, só para montar a tela: quem decide é o banco, que confere de novo.
export async function getMassParishes({ memberships }: Session): Promise<MassParish[]> {
  if (memberships.length === 0) return [];
  const parishes = [...new Map(memberships.map((membership) => [membership.parish.id, membership.parish])).values()];
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from('community')
    .select('id, parish_id, name, abbreviation, active')
    .in(
      'parish_id',
      parishes.map((parish) => parish.id),
    )
    .order('is_main_church', { ascending: false })
    .order('name');
  if (error) throw new Error(`Não foi possível ler as comunidades: ${error.message}`);
  const communities = (data ?? []) as (MassCommunity & { parish_id: string })[];

  return parishes
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .map((parish) => ({
      id: parish.id,
      name: parish.name,
      communities: communities
        .filter((community) => community.parish_id === parish.id)
        .map(({ id, name, abbreviation, active }) => ({
          id,
          name,
          abbreviation,
          active,
          canManage: memberships.some(
            (membership) =>
              membership.parish.id === parish.id &&
              (membership.role !== 'COMMUNITY_LEADER' || membership.community?.id === id),
          ),
        })),
    }));
}

function toMass(record: MassRecord): Mass {
  return {
    id: record.id,
    parishId: record.parish_id,
    community: {
      id: record.community_id,
      name: record.community_name,
      abbreviation: record.community_abbreviation,
      active: record.community_active,
    },
    recurrenceId: record.recurrence_id,
    date: record.local_date,
    time: record.local_time,
    title: record.title,
    type: record.mass_type,
    allVested: record.all_vested,
    notes: record.notes,
    canceled: record.canceled,
    hasRoster: record.has_roster,
  };
}

// Há datas de recorrência dentro do limite ainda não geradas? (ver extend_mass_recurrences)
export async function isMassHorizonPending(parishId: string): Promise<boolean> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('mass_horizon_pending', { p_parish_id: parishId });
  if (error) throw new Error(`Não foi possível ler as missas: ${error.message}`);
  return data === true;
}

export async function getMonthMasses(parishId: string, month: string): Promise<Mass[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('list_masses', { p_parish_id: parishId, p_month: `${month}-01` });
  if (error) throw new Error(`Não foi possível ler as missas: ${error.message}`);
  return ((data ?? []) as MassRecord[]).map(toMass);
}

export async function getMass(id: string): Promise<Mass> {
  if (!isUuid(id)) notFound();
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('list_masses', { p_mass_id: id });
  if (error) throw new Error(`Não foi possível ler a missa: ${error.message}`);
  const record = ((data ?? []) as MassRecord[])[0];
  if (!record) notFound();
  return toMass(record);
}

function toRecurrence(record: RecurrenceRecord): Recurrence {
  return {
    id: record.id,
    communityId: record.community_id,
    weekday: record.weekday,
    time: record.start_time.slice(0, 5),
    title: record.title,
    type: record.mass_type,
    allVested: record.all_vested,
    startsOn: record.starts_on,
    endsOn: record.ends_on,
  };
}

export async function getRecurrences(communityIds: string[]): Promise<Recurrence[]> {
  if (communityIds.length === 0) return [];
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from('mass_recurrence')
    .select(RECURRENCE_COLUMNS)
    .in('community_id', communityIds)
    .order('weekday')
    .order('start_time');
  if (error) throw new Error(`Não foi possível ler as missas recorrentes: ${error.message}`);
  return ((data ?? []) as RecurrenceRecord[]).map(toRecurrence);
}

export async function getRecurrence(id: string): Promise<Recurrence> {
  if (!isUuid(id)) notFound();
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from('mass_recurrence').select(RECURRENCE_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw new Error(`Não foi possível ler a missa recorrente: ${error.message}`);
  if (!data) notFound();
  return toRecurrence(data as RecurrenceRecord);
}
