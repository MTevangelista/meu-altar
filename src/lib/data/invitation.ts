import 'server-only';
import type { InvitationRole, Ministry } from '@/lib/labels';
import { INVITATION_ROLE_LABELS, MINISTRY_LABELS } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type InvitationState = 'PENDING' | 'EXPIRED' | 'ACCEPTED' | 'CANCELED';

export type CommunityOption = { id: string; name: string; abbreviation: string };

export type InvitationDetails = {
  id: string;
  email: string;
  role: InvitationRole;
  ministry: Ministry | null;
  state: InvitationState;
  expires_at: string;
  inviter_name: string;
  parish_id: string | null;
  parish_name: string | null;
  community_id: string | null;
  community_name: string | null;
  community_abbreviation: string | null;
  has_account: boolean;
  communities: CommunityOption[] | null;
};

// Lê o convite pelo token do link (funciona antes do login: RPC get_invitation).
export async function getInvitation(token: string): Promise<InvitationDetails | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('get_invitation', { p_token: token });
  if (error) throw new Error(`Falha ao ler o convite: ${error.message}`);
  return (data as InvitationDetails[])[0] ?? null;
}

// "ser Liderança dos Coroinhas e Cerimoniários da comunidade São José, Paróquia N. Sra. de Fátima"
export function describeInvitation(invitation: {
  role: InvitationRole;
  ministry: Ministry | null;
  parish_name: string | null;
  community_name: string | null;
}): string {
  const parts = [`ser ${INVITATION_ROLE_LABELS[invitation.role]}`];
  if (invitation.ministry) parts[0] += ` · ${MINISTRY_LABELS[invitation.ministry]}`;
  if (invitation.community_name) parts.push(`na comunidade ${invitation.community_name}`);
  if (invitation.parish_name) parts.push(invitation.parish_name);
  return parts.join(', ');
}
