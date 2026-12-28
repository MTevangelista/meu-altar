'use server';

import { redirect, RedirectType } from 'next/navigation';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// Apaga a conta de quem está logado. As regras (último Admin, última pessoa da paróquia) são do banco.
export async function deleteOwnAccount(confirmedParishIds: string[]): Promise<{ error?: string }> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('delete_own_account', { p_confirmed_parish_ids: confirmedParishIds });
  if (error) return { error: rpcErrorMessage(error) };
  // "local": a conta já não existe no servidor, só falta tirar a sessão deste navegador.
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login?deleted=1', RedirectType.replace);
}
