// Ajudas das telas de escala, usadas no servidor e no navegador.
import type { Ministry } from '@/lib/labels';

export const MONTH_STATUS_LABELS = {
  NOT_STARTED: 'Não iniciada',
  IN_PROGRESS: 'Em andamento',
  READY: 'Pronta',
} as const;

export type MonthStatus = keyof typeof MONTH_STATUS_LABELS;

export type ScheduleQuery = {
  parish: string;
  ministry: Ministry;
  month?: string;
  community?: string;
  server?: string;
};

// Endereço do mês ou do andamento com os filtros escolhidos.
export function scheduleHref(query: ScheduleQuery, path: '/schedule' | '/schedule/progress' = '/schedule'): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  return `${path}?${params}`;
}

// Endereço da montagem de uma missa: as funções escolhidas e "mostrar todos" ficam na URL.
export function rosterHref(
  massId: string,
  ministry: Ministry,
  { skillIds = [], showAll = false }: { skillIds?: string[]; showAll?: boolean } = {},
): string {
  const params = new URLSearchParams({ ministry });
  if (skillIds.length > 0) params.set('f', skillIds.join(','));
  if (showAll) params.set('all', '1');
  return `/schedule/${massId}?${params}`;
}
