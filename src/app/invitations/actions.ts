'use server';

import { refresh } from 'next/cache';
import { describeInvitation, getInvitation } from '@/lib/data/invitation';
import { invitationEmail, sendEmail } from '@/lib/email';
import { getSiteUrl } from '@/lib/site-url';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { rpcErrorMessage } from '@/lib/rpc-error';

export type InvitationLinkState = {
  error?: string;
  link?: string;
  email?: string;
  emailSent?: boolean;
};

// Monta o link e, se pedido, envia o e-mail. Sem e-mail configurado, a tela mostra o link para copiar.
async function deliver(token: string, sendByEmail: boolean): Promise<InvitationLinkState> {
  const link = `${await getSiteUrl()}/invite/${token}`;
  const invitation = await getInvitation(token);
  if (!invitation) return { error: 'Convite criado, mas não foi possível ler os dados dele.' };

  const emailSent = sendByEmail
    ? await sendEmail(
        invitationEmail({
          to: invitation.email,
          inviterName: invitation.inviter_name,
          description: describeInvitation(invitation),
          link,
        }),
      )
    : false;
  return { link, email: invitation.email, emailSent };
}

export async function createInvitation(_previous: InvitationLinkState, formData: FormData): Promise<InvitationLinkState> {
  const optional = (name: string) => String(formData.get(name) ?? '') || null;
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('create_invitation', {
    p_email: String(formData.get('email') ?? ''),
    p_role: String(formData.get('role') ?? ''),
    p_ministry: optional('ministry'),
    p_parish_id: optional('parish_id'),
    p_community_id: optional('community_id'),
  });
  if (error) return { error: rpcErrorMessage(error) };

  const { token } = (data as { id: string; token: string }[])[0];
  const result = await deliver(token, formData.get('intent') !== 'link');
  refresh();
  return result;
}

// Reenviar ou enviar de novo: gera um novo link (o anterior para de funcionar) e renova o prazo.
export async function renewInvitation(_previous: InvitationLinkState, formData: FormData): Promise<InvitationLinkState> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('renew_invitation', { p_invitation_id: String(formData.get('id') ?? '') });
  if (error) return { error: rpcErrorMessage(error) };
  const result = await deliver(data as string, true);
  refresh();
  return result;
}

export async function cancelInvitation(_previous: InvitationLinkState, formData: FormData): Promise<InvitationLinkState> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('cancel_invitation', { p_invitation_id: String(formData.get('id') ?? '') });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}
