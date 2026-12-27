import 'server-only';
import type { CommunityOption } from '@/lib/data/invitation';
import type { Session } from '@/lib/data/session';
import { MINISTRY_LABELS, type InvitationRole, type Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// De onde a pessoa pode convidar: cada vínculo de coordenação ou liderança, e a área do Master.
// A interface só mostra as opções; quem confere a permissão é a RPC create_invitation.
export type InviteContext = {
  key: string;
  label: string;
  // null = o Master escolhe a pastoral
  ministry: Ministry | null;
  parishId: string | null;
  roles: InvitationRole[];
  communities: CommunityOption[];
};

export async function getInviteContexts(session: Session): Promise<InviteContext[]> {
  const contexts: InviteContext[] = [];
  const coordinatorParishes = session.memberships
    .filter((membership) => membership.role === 'COORDINATOR')
    .map((membership) => membership.parish.id);

  let communities: (CommunityOption & { parish_id: string })[] = [];
  if (coordinatorParishes.length > 0) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('community')
      .select('id, name, abbreviation, parish_id')
      .in('parish_id', coordinatorParishes)
      .eq('active', true)
      .order('is_main_church', { ascending: false })
      .order('name');
    communities = data ?? [];
  }

  for (const membership of session.memberships) {
    if (!membership.ministry) continue;
    const label = `${MINISTRY_LABELS[membership.ministry]} · ${membership.parish.name}`;
    if (membership.role === 'COORDINATOR') {
      contexts.push({
        key: membership.id,
        label,
        ministry: membership.ministry,
        parishId: membership.parish.id,
        roles: ['ALTAR_SERVER', 'COMMUNITY_LEADER', 'COORDINATOR'],
        communities: communities
          .filter((community) => community.parish_id === membership.parish.id)
          .map(({ id, name, abbreviation }) => ({ id, name, abbreviation })),
      });
    } else if (membership.role === 'COMMUNITY_LEADER' && membership.community) {
      contexts.push({
        key: membership.id,
        label: `${label} · ${membership.community.abbreviation}`,
        ministry: membership.ministry,
        parishId: membership.parish.id,
        roles: ['ALTAR_SERVER'],
        communities: [membership.community],
      });
    }
  }

  if (session.isMaster) {
    contexts.push({ key: 'master', label: 'Master · coordenadores sem paróquia', ministry: null, parishId: null, roles: ['COORDINATOR'], communities: [] });
    // Por paróquia: indicar coordenador para pastoral sem coordenação (RF-14) e criar Admins (RF-12).
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase.from('parish').select('id, name').eq('active', true).order('name');
    for (const parish of data ?? []) {
      contexts.push({
        key: `parish-${parish.id}`,
        label: `Master · ${parish.name}`,
        ministry: null,
        parishId: parish.id,
        roles: ['COORDINATOR', 'PARISH_ADMIN'],
        communities: [],
      });
    }
  }
  return contexts;
}
