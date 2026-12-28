'use server';

import { refresh } from 'next/cache';
import { redirect, RedirectType } from 'next/navigation';
import type { MassPayload, RecurrencePayload } from '@/lib/mass';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// "duplicate": já há missa na comunidade e horário; a tela pergunta se salva mesmo assim (RF-74).
export type MassActionResult = { error?: string; duplicate?: boolean };

function failure(error: { code?: string; message: string; hint?: string }): MassActionResult {
  return { error: rpcErrorMessage(error), duplicate: error.hint === 'DUPLICATE_MASS' };
}

// Quem pode mexer em cada comunidade é conferido no banco. "parishId" só decide para onde voltar.
export async function saveMass(
  massId: string | null,
  payload: MassPayload,
  parishId: string,
  allowDuplicate: boolean,
): Promise<MassActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('save_mass', {
    p_mass_id: massId,
    p_data: payload,
    p_allow_duplicate: allowDuplicate,
  });
  if (error) return failure(error);
  // "replace": o "voltar" do navegador não reabre o formulário já salvo.
  redirect(`/masses?parish=${parishId}&month=${payload.date.slice(0, 7)}&saved=1`, RedirectType.replace);
}

export async function setMassCanceled(massId: string, canceled: boolean): Promise<MassActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('set_mass_canceled', { p_mass_id: massId, p_canceled: canceled });
  if (error) return failure(error);
  refresh();
  return {};
}

export async function deleteMass(massId: string, parishId: string, month: string): Promise<MassActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('delete_mass', { p_mass_id: massId });
  if (error) return failure(error);
  redirect(`/masses?parish=${parishId}&month=${month}&deleted=1`, RedirectType.replace);
}

export async function saveRecurrence(
  recurrenceId: string | null,
  payload: RecurrencePayload,
  parishId: string,
  allowDuplicate: boolean,
): Promise<MassActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('save_mass_recurrence', {
    p_recurrence_id: recurrenceId,
    p_data: payload,
    p_allow_duplicate: allowDuplicate,
  });
  if (error) return failure(error);
  redirect(`/masses/recurring?parish=${parishId}&saved=1`, RedirectType.replace);
}

export async function endRecurrence(recurrenceId: string, endsOn: string): Promise<MassActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('end_mass_recurrence', { p_recurrence_id: recurrenceId, p_ends_on: endsOn || null });
  if (error) return failure(error);
  refresh();
  return {};
}

// Completa as datas das recorrentes até o limite. Grava, por isso não acontece durante a renderização.
export async function extendRecurrences(parishId: string): Promise<MassActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('extend_mass_recurrences', { p_parish_id: parishId });
  if (error) return failure(error);
  refresh();
  return {};
}
