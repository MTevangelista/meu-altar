import { getCities } from '@/lib/data/ibge';
import { isBrazilianState } from '@/lib/labels';

// Lista de cidades do estado para os formulários de paróquia.
export async function GET(_request: Request, ctx: RouteContext<'/api/cities/[uf]'>) {
  const { uf } = await ctx.params;
  const state = uf.toUpperCase();
  if (!isBrazilianState(state)) return Response.json({ error: 'Estado inválido.' }, { status: 400 });
  try {
    return Response.json(await getCities(state));
  } catch (error) {
    console.error('Falha ao buscar cidades no IBGE', error);
    return Response.json({ error: 'Não foi possível carregar as cidades.' }, { status: 502 });
  }
}
