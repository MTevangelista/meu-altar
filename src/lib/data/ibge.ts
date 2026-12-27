import 'server-only';
import { cacheLife } from 'next/cache';
import type { BrazilianState } from '@/lib/labels';

export type City = { code: number; name: string };

// Municípios do estado pela API de localidades do IBGE (RF-42). A lista quase nunca muda,
// então fica em cache. Em caso de falha, lança erro (não entra no cache) e a tela
// deixa a cidade ser digitada.
export async function getCities(state: BrazilianState): Promise<City[]> {
  'use cache';
  cacheLife('max');

  const response = await fetch(
    `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${state}/municipios?orderBy=nome`,
  );
  if (!response.ok) throw new Error(`IBGE respondeu ${response.status}`);
  const data = (await response.json()) as { id: number; nome: string }[];
  return data.map((city) => ({ code: city.id, name: city.nome }));
}
