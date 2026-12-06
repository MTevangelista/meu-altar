import 'server-only';
import { redirect } from 'next/navigation';
import type { MembershipRole, Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type Membership = {
  id: string;
  role: MembershipRole;
  ministry: Ministry | null;
  is_lead: boolean;
  parish: { id: string; name: string; code: string };
  community: { id: string; name: string; abbreviation: string } | null;
};

export type AccountAltarServer = {
  id: string;
  display_name: string;
  ministry: Ministry;
  isSelf: boolean;
};

export type Session = {
  id: string;
  name: string;
  email: string;
  isMaster: boolean;
  memberships: Membership[];
  altarServers: AccountAltarServer[];
  // Pastorais em que a pessoa aceitou ser coordenadora mas ainda não tem paróquia (RF-20).
  ministriesWithoutParish: Ministry[];
};

type GuardianRow = {
  altar_server: { id: string; display_name: string; ministry: Ministry; active: boolean } | null;
};

// Lê quem está logado, com vínculos e servidores (próprio ou dependentes).
// Tudo passa pelas políticas RLS: a consulta só devolve o que o usuário pode ver.
export async function getSession(): Promise<Session> {
  const supabase = await createServerSupabaseClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims.sub;
  if (!userId) redirect('/login');

  const [profile, memberships, ownServers, dependents, coordinatorInvitations] = await Promise.all([
    supabase.from('profile').select('name, email, is_master').eq('id', userId).single(),
    supabase
      .from('membership')
      .select('id, role, ministry, is_lead, parish:parish_id (id, name, code), community:community_id (id, name, abbreviation)')
      .eq('user_id', userId)
      .eq('status', 'ACTIVE'),
    supabase.from('altar_server').select('id, display_name, ministry').eq('user_id', userId).eq('active', true),
    supabase.from('guardian').select('altar_server:altar_server_id (id, display_name, ministry, active)').eq('user_id', userId),
    supabase
      .from('invitation')
      .select('ministry')
      .eq('accepted_by', userId)
      .eq('role', 'COORDINATOR')
      .is('parish_id', null),
  ]);

  if (profile.error || !profile.data) redirect('/login');

  const altarServers: AccountAltarServer[] = [
    ...((ownServers.data ?? []) as Omit<AccountAltarServer, 'isSelf'>[]).map((server) => ({ ...server, isSelf: true })),
    ...((dependents.data ?? []) as unknown as GuardianRow[])
      .map((row) => row.altar_server)
      .filter((server): server is NonNullable<GuardianRow['altar_server']> => Boolean(server?.active))
      .map(({ id, display_name, ministry }) => ({ id, display_name, ministry, isSelf: false })),
  ];

  const activeMemberships = (memberships.data ?? []) as unknown as Membership[];
  const coordinatedMinistries = new Set(
    activeMemberships.filter((membership) => membership.role === 'COORDINATOR').map((membership) => membership.ministry),
  );
  const ministriesWithoutParish = [
    ...new Set(((coordinatorInvitations.data ?? []) as { ministry: Ministry }[]).map((invitation) => invitation.ministry)),
  ].filter((ministry) => !coordinatedMinistries.has(ministry));

  return {
    id: userId,
    name: profile.data.name,
    email: profile.data.email,
    isMaster: profile.data.is_master,
    memberships: activeMemberships,
    altarServers,
    ministriesWithoutParish,
  };
}
