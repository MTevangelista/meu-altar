'use server';

import { redirect } from 'next/navigation';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type OpenInvitationState = { error?: string };

// Abre um convite recebido sem precisar do link do e-mail (RF-04a).
export async function openReceivedInvitation(_previous: OpenInvitationState, formData: FormData): Promise<OpenInvitationState> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('open_my_invitation', { p_invitation_id: String(formData.get('id') ?? '') });
  if (error) return { error: rpcErrorMessage(error, 'Não foi possível abrir o convite. Tente de novo.') };
  redirect(`/invite/${data}`);
}
