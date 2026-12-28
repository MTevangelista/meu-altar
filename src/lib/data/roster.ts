import 'server-only';
import { notFound } from 'next/navigation';
import type { AltarServerRole, Ministry } from '@/lib/labels';
import type { MonthStatus } from '@/lib/roster';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// Pastoral de uma paróquia em que quem está logado vê escalas: como equipe ou como servidor/responsável.
export type RosterScope = {
  parishId: string;
  parishName: string;
  ministry: Ministry;
  isTeam: boolean;
  canPublish: boolean;
};

export type RosterSkill = { id: string; name: string };

export type RosterEntry = {
  id: string;
  // Ficha desativada numa missa que ainda vai acontecer: quem não é da equipe não recebe o nome.
  vacant: boolean;
  serverId: string | null;
  name: string | null;
  abbreviation: string | null;
  skills: RosterSkill[];
  // Só para a equipe.
  role: AltarServerRole | null;
  registeredSkillIds: string[];
};

export type RosterMass = {
  id: string;
  communityId: string;
  communityName: string;
  communityAbbreviation: string;
  date: string;
  time: string;
  title: string | null;
  allVested: boolean;
  canceled: boolean;
  canEdit: boolean;
  group: string | null;
  entries: RosterEntry[];
  excusedCommunityIds: string[];
};

export type RosterServer = { id: string; name: string; abbreviation: string; communityId: string };

export type RosterMonth = { publishedAt: string | null; masses: RosterMass[]; servers: RosterServer[] };

export type MassRoster = {
  id: string;
  parishId: string;
  communityId: string;
  communityName: string;
  communityAbbreviation: string;
  date: string;
  time: string;
  title: string | null;
  allVested: boolean;
  canceled: boolean;
  canEdit: boolean;
  monthStatus: MonthStatus;
  published: boolean;
  // Muda a cada gravação; nula = ainda não há escala. Vai junto em toda mudança.
  revision: string | null;
  group: string | null;
  entries: RosterEntry[];
  skills: (RosterSkill & { masterOfCeremoniesOnly: boolean })[];
  communities: { id: string; name: string; abbreviation: string; excused: boolean }[];
};

export type Candidate = {
  id: string;
  name: string;
  abbreviation: string;
  eligible: boolean;
  isHome: boolean;
  servesCommunity: boolean;
  available: boolean;
  missingSkillIds: string[];
  // Vezes nas funções escolhidas nos últimos 12 meses e missas em que já está no mês.
  skillCount: number;
  monthCount: number;
  // Siglas das comunidades em que já está no mesmo horário.
  conflict: string | null;
};

export type ProgressMass = { id: string; date: string; time: string; title: string | null };

export type CommunityProgress = {
  id: string;
  name: string;
  abbreviation: string;
  status: MonthStatus;
  needsReview: boolean;
  canManage: boolean;
  total: number;
  filled: number;
  missing: ProgressMass[];
  vacancies: (ProgressMass & { count: number })[];
};

export type MonthProgress = {
  publishedAt: string | null;
  canPublish: boolean;
  missingDates: boolean;
  communities: CommunityProgress[];
  conflicts: {
    name: string;
    abbreviation: string;
    date: string;
    time: string;
    masses: { id: string; community: string }[];
  }[];
};

export type UpcomingMass = {
  massId: string;
  serverId: string;
  serverName: string;
  parishId: string;
  ministry: Ministry;
  communityName: string;
  communityAbbreviation: string;
  date: string;
  time: string;
  title: string | null;
  allVested: boolean;
  canceled: boolean;
  skills: string[];
};

type EntryRecord = {
  id: string;
  vacant: boolean;
  server_id: string | null;
  name: string | null;
  abbreviation: string | null;
  skills: RosterSkill[];
  role?: AltarServerRole | null;
  registered_skill_ids?: string[];
};

type MassRecord = {
  id: string;
  community_id: string;
  community_name: string;
  community_abbreviation: string;
  date: string;
  time: string;
  title: string | null;
  all_vested: boolean;
  canceled: boolean;
  can_edit: boolean;
  group: string | null;
  entries: EntryRecord[];
};

const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function failed(what: string, error: { message: string }): never {
  throw new Error(`Não foi possível ler ${what}: ${error.message}`);
}

const toEntry = (record: EntryRecord): RosterEntry => ({
  id: record.id,
  vacant: record.vacant,
  serverId: record.server_id,
  name: record.name,
  abbreviation: record.abbreviation,
  skills: record.skills,
  role: record.role ?? null,
  registeredSkillIds: record.registered_skill_ids ?? [],
});

const toMassFields = (record: MassRecord) => ({
  id: record.id,
  communityId: record.community_id,
  communityName: record.community_name,
  communityAbbreviation: record.community_abbreviation,
  date: record.date,
  time: record.time,
  title: record.title,
  allVested: record.all_vested,
  canceled: record.canceled,
  canEdit: record.can_edit,
  group: record.group,
  entries: record.entries.map(toEntry),
});

export async function getRosterScopes(): Promise<RosterScope[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('roster_scopes');
  if (error) failed('as escalas', error);
  type Row = { parish_id: string; parish_name: string; ministry: Ministry; is_team: boolean; can_publish: boolean };
  return ((data ?? []) as Row[]).map((row) => ({
    parishId: row.parish_id,
    parishName: row.parish_name,
    ministry: row.ministry,
    isTeam: row.is_team,
    canPublish: row.can_publish,
  }));
}

// A paróquia e a pastoral pedidas na URL, ou as primeiras a que a pessoa tem acesso.
export function pickScope(scopes: RosterScope[], parishId: unknown, ministry: unknown) {
  const parishes = [...new Map(scopes.map((scope) => [scope.parishId, { id: scope.parishId, name: scope.parishName }])).values()];
  const parish = parishes.find((item) => item.id === parishId) ?? parishes[0];
  const inParish = scopes.filter((scope) => scope.parishId === parish?.id);
  const scope = inParish.find((item) => item.ministry === ministry) ?? inParish[0];
  return { parishes, parish, ministries: inParish.map((item) => item.ministry), scope };
}

// "month" é "AAAA-MM".
export async function getRosterMonth(parishId: string, ministry: Ministry, month: string): Promise<RosterMonth> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('roster_month', {
    p_parish_id: parishId,
    p_ministry: ministry,
    p_month: `${month}-01`,
  });
  if (error) failed('a escala', error);
  const record = data as {
    published_at: string | null;
    masses: (MassRecord & { excused_community_ids: string[] })[];
    servers: { id: string; name: string; abbreviation: string; community_id: string }[];
  };
  return {
    publishedAt: record.published_at,
    masses: record.masses.map((mass) => ({ ...toMassFields(mass), excusedCommunityIds: mass.excused_community_ids })),
    servers: record.servers.map(({ community_id: communityId, ...server }) => ({ ...server, communityId })),
  };
}

// A montagem de uma missa. Quem não é da equipe da pastoral cai em "não encontrado".
export async function getMassRoster(massId: string, ministry: Ministry): Promise<MassRoster> {
  if (!isUuid(massId)) notFound();
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('mass_roster', { p_mass_id: massId, p_ministry: ministry });
  if (error) failed('a escala', error);
  if (!data) notFound();
  const record = data as MassRecord & {
    parish_id: string;
    month_status: MonthStatus;
    published: boolean;
    revision: string | null;
    skills: { id: string; name: string; master_of_ceremonies_only: boolean }[];
    communities: MassRoster['communities'];
  };
  return {
    ...toMassFields(record),
    parishId: record.parish_id,
    monthStatus: record.month_status,
    published: record.published,
    revision: record.revision,
    skills: record.skills.map((skill) => ({
      id: skill.id,
      name: skill.name,
      masterOfCeremoniesOnly: skill.master_of_ceremonies_only,
    })),
    communities: record.communities,
  };
}

// Já vêm na ordem de sugestão (RF-81, RF-91, RF-91a).
export async function getCandidates(massId: string, ministry: Ministry, skillIds: string[]): Promise<Candidate[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('roster_candidates', {
    p_mass_id: massId,
    p_ministry: ministry,
    p_skill_ids: skillIds,
  });
  if (error) failed('os servidores', error);
  type Row = {
    altar_server_id: string;
    display_name: string;
    abbreviation: string;
    eligible: boolean;
    is_home: boolean;
    serves_community: boolean;
    available: boolean;
    missing_skill_ids: string[];
    skill_count: number;
    month_count: number;
    conflict: string | null;
  };
  return ((data ?? []) as Row[]).map((row) => ({
    id: row.altar_server_id,
    name: row.display_name,
    abbreviation: row.abbreviation,
    eligible: row.eligible,
    isHome: row.is_home,
    servesCommunity: row.serves_community,
    available: row.available,
    missingSkillIds: row.missing_skill_ids,
    skillCount: row.skill_count,
    monthCount: row.month_count,
    conflict: row.conflict,
  }));
}

export async function getMonthProgress(parishId: string, ministry: Ministry, month: string): Promise<MonthProgress> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('roster_month_progress', {
    p_parish_id: parishId,
    p_ministry: ministry,
    p_month: `${month}-01`,
  });
  if (error) failed('o andamento do mês', error);
  const record = data as {
    published_at: string | null;
    can_publish: boolean;
    missing_dates: boolean;
    communities: (Omit<CommunityProgress, 'needsReview' | 'canManage'> & { needs_review: boolean; can_manage: boolean })[];
    conflicts: MonthProgress['conflicts'];
  };
  return {
    publishedAt: record.published_at,
    canPublish: record.can_publish,
    missingDates: record.missing_dates,
    communities: record.communities.map(({ needs_review: needsReview, can_manage: canManage, ...community }) => ({
      ...community,
      needsReview,
      canManage,
    })),
    conflicts: record.conflicts,
  };
}

export async function getUpcomingMasses(): Promise<UpcomingMass[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('my_upcoming_masses');
  if (error) failed('as próximas missas', error);
  type Row = {
    mass_id: string;
    altar_server_id: string;
    server_name: string;
    parish_id: string;
    ministry: Ministry;
    community_name: string;
    community_abbreviation: string;
    local_date: string;
    local_time: string;
    title: string | null;
    all_vested: boolean;
    canceled: boolean;
    skills: string[];
  };
  return ((data ?? []) as Row[]).map((row) => ({
    massId: row.mass_id,
    serverId: row.altar_server_id,
    serverName: row.server_name,
    parishId: row.parish_id,
    ministry: row.ministry,
    communityName: row.community_name,
    communityAbbreviation: row.community_abbreviation,
    date: row.local_date,
    time: row.local_time,
    title: row.title,
    allVested: row.all_vested,
    canceled: row.canceled,
    skills: row.skills,
  }));
}
