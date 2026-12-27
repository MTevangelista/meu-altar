import 'server-only';
import { redirect } from 'next/navigation';
import type { MembershipRole, Ministry, RequestStatus } from '@/lib/labels';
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

// Pastoral que a pessoa coordena sem paróquia (RF-20, RF-26) e o andamento dos pedidos dela.
export type ParishlessMinistry = {
  ministry: Ministry;
  // Convite novo do Master ou autorização aprovada: pode cadastrar a paróquia.
  can_create: boolean;
  new_parish_request_id: string | null;
  new_parish_request_status: RequestStatus | null;
  new_parish_request_name: string | null;
  join_request_id: string | null;
  join_parish_name: string | null;
  join_parish_code: string | null;
};

export type Session = {
  id: string;
  name: string;
  email: string;
  isMaster: boolean;
  memberships: Membership[];
  altarServers: AccountAltarServer[];
  parishless: ParishlessMinistry[];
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

  const [profile, memberships, ownServers, dependents, parishless] = await Promise.all([
    supabase.from('profile').select('name, email, is_master').eq('id', userId).single(),
    supabase
      .from('membership')
      .select('id, role, ministry, is_lead, parish:parish_id (id, name, code), community:community_id (id, name, abbreviation)')
      .eq('user_id', userId)
      .eq('status', 'ACTIVE'),
    supabase.from('altar_server').select('id, display_name, ministry').eq('user_id', userId).eq('active', true),
    supabase.from('guardian').select('altar_server:altar_server_id (id, display_name, ministry, active)').eq('user_id', userId),
    supabase.rpc('my_parishless_ministries'),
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

  return {
    id: userId,
    name: profile.data.name,
    email: profile.data.email,
    isMaster: profile.data.is_master,
    memberships: activeMemberships,
    altarServers,
    parishless: (parishless.data ?? []) as ParishlessMinistry[],
  };
}
