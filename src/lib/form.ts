// Ajudas dos formulários do servidor.

// Marca ou desmarca um item do conjunto, sem alterar o original.
export function toggled(current: ReadonlySet<string>, value: string): Set<string> {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

// Telefone com DDD.
export function hasPhone(value: string): boolean {
  return value.replace(/\D/g, '').length >= 10;
}
