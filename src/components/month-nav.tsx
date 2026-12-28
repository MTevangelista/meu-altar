import Link from 'next/link';
import { formatMonth, shiftMonth } from '@/lib/mass';

const arrowClassName =
  'flex size-11 items-center justify-center rounded-[10px] border border-line bg-white text-xl hover:bg-line-soft';

// Troca de mês ("AAAA-MM") nas telas de missas e de escala. "href" monta o endereço de outro mês.
export function MonthNav({
  month,
  currentMonth,
  href,
}: {
  month: string;
  currentMonth: string;
  href: (month: string) => string;
}) {
  return (
    <nav aria-label="Mês" className="flex items-center justify-between gap-2">
      <Link href={href(shiftMonth(month, -1))} aria-label="Mês anterior" className={arrowClassName}>
        ‹
      </Link>
      <span className="flex flex-col items-center">
        <strong className="text-[17px]">{formatMonth(month)}</strong>
        {month !== currentMonth && (
          <Link href={href(currentMonth)} className="text-xs font-semibold text-accent hover:underline">
            Voltar ao mês atual
          </Link>
        )}
      </span>
      <Link href={href(shiftMonth(month, 1))} aria-label="Próximo mês" className={arrowClassName}>
        ›
      </Link>
    </nav>
  );
}
