// Destaques de uma missa, iguais no calendário, na escala e no início.
const badgeClassName = 'rounded-md px-2 py-0.5 text-[11px] font-bold tracking-[0.04em]';

export function CanceledBadge() {
  return <span className={`${badgeClassName} bg-danger-soft text-danger`}>CANCELADA</span>;
}

export function AllVestedBadge() {
  return <span className={`${badgeClassName} bg-accent text-white`}>TODOS DE VESTES</span>;
}
