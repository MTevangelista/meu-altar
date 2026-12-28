import 'server-only';
import type { CommunityOption } from '@/lib/data/invitation';
import type { Session } from '@/lib/data/session';
import { MINISTRY_LABELS, type InvitationRole, type Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// De onde a pessoa pode convidar: cada paróquia que administra e cada vínculo de coordenação ou liderança.
// A interface só mostra as opções; quem confere a permissão é a RPC create_invitation.
export type InviteContext = {
  key: string;
  label: string;
  // null = quem convida escolhe a pastoral
  ministry: Ministry | null;
  // Pastoral já marcada quando quem convida escolhe (a que o Admin também coordena)
  suggestedMinistry?: Ministry;
  parishId: string;
  roles: InvitationRole[];
  communities: CommunityOption[];
};

// Contexto de uma paróquia inteira, usado nos links da página dela.
export const parishContextKey = (parishId: string) => `parish-${parishId}`;

export async function getInviteContexts(session: Session, requestedKey?: string): Promise<InviteContext[]> {
  const contexts: InviteContext[] = [];
  const adminParishes = new Set(
    session.memberships.filter((membership) => membership.role === 'PARISH_ADMIN').map((membership) => membership.parish.id),
  );
  const managedParishes = [
    ...new Set(
      session.memberships
        .filter((membership) => membership.role !== 'COMMUNITY_LEADER')
        .map((membership) => membership.parish.id),
    ),
  ];

  const supabase = await createServerSupabaseClient();
  let communities: (CommunityOption & { parish_id: string })[] = [];
  if (managedParishes.length > 0) {
    const { data } = await supabase
      .from('community')
      .select('id, name, abbreviation, parish_id')
      .in('parish_id', managedParishes)
      .eq('active', true)
      .order('is_main_church', { ascending: false })
      .order('name');
    communities = data ?? [];
  }
  const communitiesOf = (parishId: string): CommunityOption[] =>
    communities
      .filter((community) => community.parish_id === parishId)
      .map(({ id, name, abbreviation }) => ({ id, name, abbreviation }));

  for (const { id, role, ministry, parish, community } of session.memberships) {
    if (role === 'PARISH_ADMIN') {
      const own = session.memberships.find((item) => item.parish.id === parish.id && item.role === 'COORDINATOR');
      contexts.push({
        key: parishContextKey(parish.id),
        label: parish.name,
        ministry: null,
        suggestedMinistry: own?.ministry ?? undefined,
        parishId: parish.id,
        roles: ['ALTAR_SERVER', 'COMMUNITY_LEADER', 'COORDINATOR', 'PARISH_ADMIN'],
        communities: communitiesOf(parish.id),
      });
      continue;
    }
    // O Admin já convida para tudo: os outros vínculos dele na paróquia não acrescentam nada.
    if (!ministry || adminParishes.has(parish.id)) continue;
    const label = `${MINISTRY_LABELS[ministry]} · ${parish.name}`;
    if (role === 'COORDINATOR') {
      contexts.push({
        key: id,
        label,
        ministry,
        parishId: parish.id,
        roles: ['ALTAR_SERVER', 'COMMUNITY_LEADER', 'COORDINATOR'],
        communities: communitiesOf(parish.id),
      });
    } else if (community) {
      contexts.push({
        key: id,
        label: `${label} · ${community.abbreviation}`,
        ministry,
        parishId: parish.id,
        roles: ['ALTAR_SERVER'],
        communities: [community],
      });
    }
  }

  // Suporte: o Master convida um Admin para a paróquia que abriu (RF-12).
  const supportParishId = requestedKey?.match(/^parish-([0-9a-f-]{36})$/)?.[1];
  if (session.isMaster && supportParishId && !adminParishes.has(supportParishId)) {
    const { data: parish } = await supabase.from('parish').select('id, name').eq('id', supportParishId).maybeSingle();
    if (parish) {
      contexts.unshift({
        key: parishContextKey(parish.id),
        label: `Suporte · convidar Admin para ${parish.name}`,
        ministry: null,
        parishId: parish.id,
        roles: ['PARISH_ADMIN'],
        communities: [],
      });
    }
  }
  return contexts;
}
