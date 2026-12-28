import 'server-only';
import { notFound } from 'next/navigation';
import { availabilityKey } from '@/lib/availability';
import type { Session } from '@/lib/data/session';
import { MINISTRY_LABELS, type AltarServerRole, type Ministry, type Shift } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type CommunityOption = { id: string; name: string; abbreviation: string };

export type Guardian = {
  id: string;
  name: string;
  phone: string;
  relationship: string | null;
  hasAccount: boolean;
  consentAt: string | null;
  isMine: boolean;
};

export type Skill = { id: string; name: string; masterOfCeremoniesOnly: boolean };

export type AltarServerProfile = {
  id: string;
  parishId: string;
  ministry: Ministry;
  fullName: string;
  displayName: string;
  birthDate: string;
  phone: string | null;
  role: AltarServerRole | null;
  hasOwnAccount: boolean;
  isSelf: boolean;
  active: boolean;
  // Quando a última conta com acesso ao cadastro foi apagada (RF-09).
  accountDeletedAt: string | null;
  skillsSetAt: string | null;
  // Muda a cada gravação: os formulários se reiniciam quando ela muda.
  version: string;
  homeCommunity: CommunityOption | null;
  otherCommunityOptions: CommunityOption[];
  otherCommunityIds: string[];
  availability: string[];
  guardians: Guardian[];
  skills: Skill[];
  assignedSkillIds: string[];
  // Da equipe da pastoral (vê); canManage é quem gerencia a comunidade de origem (altera); isFamily é o
  // próprio servidor ou um responsável. Quem decide é o banco, com as mesmas funções das políticas.
  isTeam: boolean;
  canManage: boolean;
  isFamily: boolean;
};

type ServerRecord = {
  id: string;
  parish_id: string;
  home_community_id: string;
  ministry: Ministry;
  full_name: string;
  display_name: string;
  birth_date: string;
  phone: string | null;
  role: AltarServerRole | null;
  user_id: string | null;
  active: boolean;
  account_deleted_at: string | null;
  skills_set_at: string | null;
  updated_at: string;
};

type GuardianRecord = {
  id: string;
  name: string;
  phone: string;
  relationship: string | null;
  user_id: string | null;
  consent_at: string | null;
};

// Quem não pode ver o cadastro cai na página de não encontrado: a consulta é filtrada pelas políticas RLS.
export async function getAltarServerProfile(id: string): Promise<AltarServerProfile> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const supabase = await createServerSupabaseClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims.sub;

  const serverResult = await supabase
    .from('altar_server')
    .select(
      'id, parish_id, home_community_id, ministry, full_name, display_name, birth_date, phone, role, user_id, active, account_deleted_at, skills_set_at, updated_at',
    )
    .eq('id', id)
    .maybeSingle();
  if (serverResult.error) throw new Error(`Não foi possível ler o cadastro: ${serverResult.error.message}`);
  const server = serverResult.data as ServerRecord | null;
  if (!server) notFound();

  const results = await Promise.all([
    supabase.rpc('is_altar_server_team', { p_altar_server: id }),
    supabase.rpc('manages_altar_server', { p_altar_server: id }),
    supabase.rpc('is_self_or_guardian', { p_altar_server: id }),
    supabase
      .from('community')
      .select('id, name, abbreviation, active')
      .eq('parish_id', server.parish_id)
      .order('is_main_church', { ascending: false })
      .order('name'),
    supabase
      .from('guardian')
      .select('id, name, phone, relationship, user_id, consent_at')
      .eq('altar_server_id', id)
      .order('created_at')
      .order('name'),
    supabase.from('altar_server_community').select('community_id').eq('altar_server_id', id),
    supabase.from('availability').select('weekday, shift').eq('altar_server_id', id),
    supabase.from('altar_server_skill').select('skill_id').eq('altar_server_id', id),
    supabase
      .from('skill')
      .select('id, name, master_of_ceremonies_only')
      .eq('ministry', server.ministry)
      .eq('active', true)
      .or(`parish_id.is.null,parish_id.eq.${server.parish_id}`)
      .order('sort_order')
      .order('name'),
  ]);
  // Uma lista que falhou não pode parecer vazia: salvar em cima dela apagaria o que já está gravado.
  const failed = results.find((result) => result.error);
  if (failed) throw new Error(`Não foi possível ler o cadastro: ${failed.error?.message}`);
  const [team, manages, family, communities, guardians, otherCommunities, availability, assigned, skills] = results;

  const parishCommunities = (communities.data ?? []) as (CommunityOption & { active: boolean })[];
  const otherCommunityOptions = parishCommunities.filter(
    (community) => community.active && community.id !== server.home_community_id,
  );

  return {
    id: server.id,
    parishId: server.parish_id,
    ministry: server.ministry,
    fullName: server.full_name,
    displayName: server.display_name,
    birthDate: server.birth_date,
    phone: server.phone,
    role: server.role,
    hasOwnAccount: server.user_id !== null,
    isSelf: server.user_id !== null && server.user_id === userId,
    active: server.active,
    accountDeletedAt: server.account_deleted_at,
    skillsSetAt: server.skills_set_at,
    version: server.updated_at,
    homeCommunity: parishCommunities.find((community) => community.id === server.home_community_id) ?? null,
    otherCommunityOptions,
    otherCommunityIds: ((otherCommunities.data ?? []) as { community_id: string }[])
      .map((row) => row.community_id)
      .filter((communityId) => otherCommunityOptions.some((community) => community.id === communityId)),
    availability: ((availability.data ?? []) as { weekday: number; shift: Shift }[]).map((slot) =>
      availabilityKey(slot.weekday, slot.shift),
    ),
    guardians: ((guardians.data ?? []) as GuardianRecord[]).map((guardian) => ({
      id: guardian.id,
      name: guardian.name,
      phone: guardian.phone,
      relationship: guardian.relationship,
      hasAccount: guardian.user_id !== null,
      consentAt: guardian.consent_at,
      isMine: guardian.user_id !== null && guardian.user_id === userId,
    })),
    skills: ((skills.data ?? []) as { id: string; name: string; master_of_ceremonies_only: boolean }[]).map((skill) => ({
      id: skill.id,
      name: skill.name,
      masterOfCeremoniesOnly: skill.master_of_ceremonies_only,
    })),
    assignedSkillIds: ((assigned.data ?? []) as { skill_id: string }[]).map((row) => row.skill_id),
    isTeam: team.data === true,
    canManage: manages.data === true,
    isFamily: family.data === true,
  };
}

// Onde quem está logado pode cadastrar um servidor: uma comunidade ativa e as pastorais permitidas nela.
export type RegistrationScope = {
  community: CommunityOption & { parishId: string; parishName: string };
  ministries: Ministry[];
  otherCommunities: CommunityOption[];
};

// A mesma regra de manages_community, só para montar a tela: quem decide é o banco, que confere de novo.
export async function getRegistrationScopes({ memberships }: Session): Promise<RegistrationScope[]> {
  if (memberships.length === 0) return [];
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from('community')
    .select('id, parish_id, name, abbreviation')
    .in('parish_id', [...new Set(memberships.map((membership) => membership.parish.id))])
    .eq('active', true)
    .order('is_main_church', { ascending: false })
    .order('name');
  if (error) throw new Error(`Não foi possível ler as comunidades: ${error.message}`);
  const communities = (data ?? []) as (CommunityOption & { parish_id: string })[];

  return communities.flatMap(({ id, parish_id: parishId, name, abbreviation }) => {
    const here = memberships.filter(
      (membership) =>
        membership.parish.id === parishId && (membership.role !== 'COMMUNITY_LEADER' || membership.community?.id === id),
    );
    const ministries = (Object.keys(MINISTRY_LABELS) as Ministry[]).filter((ministry) =>
      here.some((membership) => membership.role === 'PARISH_ADMIN' || membership.ministry === ministry),
    );
    if (ministries.length === 0) return [];
    return {
      community: { id, name, abbreviation, parishId, parishName: here[0].parish.name },
      ministries,
      otherCommunities: communities
        .filter((other) => other.parish_id === parishId && other.id !== id)
        .map((other) => ({ id: other.id, name: other.name, abbreviation: other.abbreviation })),
    };
  });
}
