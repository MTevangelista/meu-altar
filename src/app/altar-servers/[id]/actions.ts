'use server';

import { refresh } from 'next/cache';
import { redirect, RedirectType } from 'next/navigation';
import type { AltarServerUpdate } from '@/lib/altar-server';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type ActionResult = { error?: string };

// Nome na escala já usado por outro servidor da pastoral? Devolve "Nome (SIGLA)" ou null (RF-68).
export async function checkAltarServerName(altarServerId: string, displayName: string): Promise<string | null> {
  if (displayName.trim().length < 3) return null;
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.rpc('find_altar_server_name_conflict', {
    p_altar_server_id: altarServerId,
    p_display_name: displayName,
  });
  return (data as string | null) ?? null;
}

// Quem pode mudar o quê é conferido no banco.
export async function updateAltarServer(altarServerId: string, payload: AltarServerUpdate): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('update_altar_server', { p_altar_server_id: altarServerId, p_data: payload });
  if (error) return { error: rpcErrorMessage(error) };
  // "replace": o "voltar" do navegador não reabre o formulário já salvo.
  redirect(`/altar-servers/${altarServerId}?saved=1`, RedirectType.replace);
}

export async function setAltarServerSkills(altarServerId: string, skillIds: string[]): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('set_altar_server_skills', { p_altar_server_id: altarServerId, p_skill_ids: skillIds });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}

export async function setAltarServerActive(altarServerId: string, active: boolean): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('set_altar_server_active', { p_altar_server_id: altarServerId, p_active: active });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}
