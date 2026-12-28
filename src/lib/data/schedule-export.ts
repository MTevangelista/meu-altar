import 'server-only';
import { getRosterMonth, getRosterScopes } from '@/lib/data/roster';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import { isMonth } from '@/lib/mass';
import { buildExportDocument, type ExportDocument } from '@/lib/schedule-export/document';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type ScheduleExport =
  | { error: string; status: number }
  // "baseName" é o nome do arquivo, sem extensão.
  | { document: ExportDocument; baseName: string };

// "Coroinhas e Cerimoniários" → "coroinhas-e-cerimoniarios"
const slug = (label: string) => label.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z]+/g, '-');

const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// O mês pedido, para quem o vê, e só se já foi publicado (rascunho não vai para o grupo). Quem decide o que a
// pessoa vê é o banco, com a sessão dela.
export async function getScheduleExport(params: URLSearchParams): Promise<ScheduleExport> {
  const supabase = await createServerSupabaseClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims.sub) return { error: 'Entre na sua conta para baixar a escala.', status: 401 };

  const parishId = params.get('parish') ?? '';
  const ministry = (params.get('ministry') ?? '') as Ministry;
  const month = params.get('month') ?? '';
  const communityId = params.get('community');
  if (!isUuid(parishId) || !Object.hasOwn(MINISTRY_LABELS, ministry) || !isMonth(month) || (communityId && !isUuid(communityId))) {
    return { error: 'Pedido inválido. Abra a escala e tente de novo.', status: 400 };
  }

  const scopes = await getRosterScopes();
  if (!scopes.some((scope) => scope.parishId === parishId && scope.ministry === ministry)) {
    return { error: 'Você não tem acesso a essa escala.', status: 403 };
  }
  const roster = await getRosterMonth(parishId, ministry, month);
  if (!roster.publishedAt) {
    return { error: 'A escala deste mês ainda não foi publicada.', status: 409 };
  }

  const [parish, communities] = await Promise.all([
    supabase.from('parish').select('name, deanery').eq('id', parishId).single(),
    supabase.from('community').select('id, name, abbreviation').eq('parish_id', parishId),
  ]);
  if (parish.error || communities.error) {
    throw new Error(`Não foi possível ler a paróquia: ${(parish.error ?? communities.error)!.message}`);
  }

  const document = buildExportDocument({
    parish: parish.data,
    communities: communities.data,
    ministryLabel: MINISTRY_LABELS[ministry],
    month,
    communityId,
    roster,
  });
  if (document.masses.length === 0) return { error: 'Nenhuma missa neste mês para exportar.', status: 404 };
  return { document, baseName: `escala-${slug(MINISTRY_LABELS[ministry])}-${month}` };
}
