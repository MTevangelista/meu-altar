import 'server-only';
import type { InvitationRole, Ministry } from '@/lib/labels';
import { MINISTRY_LABELS } from '@/lib/labels';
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
  parish_id: string;
  parish_name: string;
  parish_city: string;
  parish_state: string;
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

export type ReceivedInvitation = {
  id: string;
  role: InvitationRole;
  ministry: Ministry | null;
  inviter_name: string;
  parish_name: string;
  parish_city: string;
  parish_state: string;
  community_name: string | null;
  expires_at: string;
};

// Convites pendentes para o e-mail de quem está logado ("Fui convidado", RF-04a).
export async function getReceivedInvitations(): Promise<ReceivedInvitation[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('my_pending_invitations');
  if (error) throw new Error(`Falha ao ler os convites recebidos: ${error.message}`);
  return data as ReceivedInvitation[];
}

const ROLE_VERBS: Record<InvitationRole, string> = {
  PARISH_ADMIN: 'administrar',
  COORDINATOR: 'coordenar a pastoral',
  COMMUNITY_LEADER: 'liderar a pastoral',
  ALTAR_SERVER: 'servir na pastoral',
};

// "liderar a pastoral Coroinhas e Cerimoniários, na comunidade São José, Paróquia N. Sra. de Fátima (Campinas/SP)"
// A cidade ajuda a reconhecer a paróquia, porque os nomes podem se repetir.
export function describeInvitation(invitation: {
  role: InvitationRole;
  ministry: Ministry | null;
  parish_name: string;
  parish_city: string;
  parish_state: string;
  community_name: string | null;
}): string {
  const parts = [ROLE_VERBS[invitation.role]];
  if (invitation.ministry) parts[0] += ` ${MINISTRY_LABELS[invitation.ministry]}`;
  if (invitation.community_name) parts.push(`na comunidade ${invitation.community_name}`);
  const parish = `${invitation.parish_name} (${invitation.parish_city}/${invitation.parish_state})`;
  if (invitation.role === 'PARISH_ADMIN') return `${parts[0]} ${parish}`;
  parts.push(parish);
  return parts.join(', ');
}
