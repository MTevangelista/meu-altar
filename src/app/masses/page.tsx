import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import {
  cardClassName,
  primaryButtonClassName,
  ScreenHeader,
  secondaryButtonClassName,
  sectionTitleClassName,
  SuccessAlert,
} from '@/components/ui';
import { getMassParishes, getMonthMasses, isMassHorizonPending, type Mass } from '@/lib/data/mass';
import { getSession } from '@/lib/data/session';
import { MASS_TYPE_LABELS } from '@/lib/labels';
import { formatDayHeading, formatMonth, formatTime, isMonth, shiftMonth, todayInBrazil } from '@/lib/mass';
import { HorizonSync } from './horizon-sync';
import { chipClassName, ParishTabs } from './parish-tabs';

export const metadata: Metadata = { title: 'Missas' };

export default function MassesPage({ searchParams }: PageProps<'/masses'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Masses searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Masses({ searchParams }: Pick<PageProps<'/masses'>, 'searchParams'>) {
  const [query, session] = await Promise.all([searchParams, getSession()]);
  const parishes = await getMassParishes(session);

  if (parishes.length === 0) {
    return (
      <>
        <ScreenHeader title="Missas" />
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Só o Admin, a coordenação e a liderança de comunidade veem o cadastro de missas.
        </p>
      </>
    );
  }

  const parish = parishes.find((item) => item.id === query.parish) ?? parishes[0];
  const currentMonth = todayInBrazil().slice(0, 7);
  const month = isMonth(query.month) ? query.month : currentMonth;
  const community = parish.communities.find((item) => item.id === query.community);
  const canCreate = parish.communities.some((item) => item.canManage && item.active);

  // Com datas faltando, o mês só aparece depois de completado.
  const pending = await isMassHorizonPending(parish.id);
  const monthMasses = pending ? [] : await getMonthMasses(parish.id, month);
  const masses = community ? monthMasses.filter((mass) => mass.community.id === community.id) : monthMasses;
  const filters = parish.communities.filter(
    (item) => item.active || item.id === community?.id || monthMasses.some((mass) => mass.community.id === item.id),
  );

  const href = (targetMonth: string, communityId = community?.id) =>
    `/masses?parish=${parish.id}&month=${targetMonth}${communityId ? `&community=${communityId}` : ''}`;
  const days = [...new Set(masses.map((mass) => mass.date))];

  return (
    <>
      <ScreenHeader title="Missas" subtitle={parish.name} />

      {query.saved === '1' && <SuccessAlert>Missa salva.</SuccessAlert>}
      {query.deleted === '1' && <SuccessAlert>Missa excluída.</SuccessAlert>}

      <ParishTabs parishes={parishes} selectedId={parish.id} path="/masses" />

      <div className="grid grid-cols-2 gap-3">
        {canCreate && (
          <Link
            href={`/masses/new?parish=${parish.id}${community ? `&community=${community.id}` : ''}`}
            className={primaryButtonClassName}
          >
            Nova missa
          </Link>
        )}
        <Link href={`/masses/recurring?parish=${parish.id}`} className={secondaryButtonClassName}>
          Recorrentes
        </Link>
      </div>

      <nav aria-label="Mês" className="flex items-center justify-between gap-2">
        <Link href={href(shiftMonth(month, -1))} aria-label="Mês anterior" className={monthArrowClassName}>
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
        <Link href={href(shiftMonth(month, 1))} aria-label="Próximo mês" className={monthArrowClassName}>
          ›
        </Link>
      </nav>

      {filters.length > 1 && (
        <nav aria-label="Comunidade" className="flex flex-wrap gap-2">
          <Link href={href(month, '')} aria-current={community ? undefined : 'true'} className={chipClassName(!community)}>
            Todas
          </Link>
          {filters.map((item) => (
            <Link
              key={item.id}
              href={href(month, item.id)}
              title={item.name}
              aria-current={item.id === community?.id ? 'true' : undefined}
              className={chipClassName(item.id === community?.id)}
            >
              {item.abbreviation}
            </Link>
          ))}
        </nav>
      )}

      {month > shiftMonth(currentMonth, 12) && (
        <p className="rounded-[10px] bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning">
          As missas recorrentes aparecem com 12 meses de antecedência. As deste mês ainda não foram geradas.
        </p>
      )}

      {pending ? (
        <HorizonSync key={parish.id} parishId={parish.id} />
      ) : days.length === 0 ? (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Nenhuma missa {community ? `na comunidade ${community.name} ` : ''}em {formatMonth(month).toLowerCase()}.
        </p>
      ) : (
        days.map((day) => (
          <section key={day} className="flex flex-col gap-2">
            <h2 className={sectionTitleClassName}>{formatDayHeading(day).toUpperCase()}</h2>
            <ul className="flex flex-col gap-2">
              {masses
                .filter((mass) => mass.date === day)
                .map((mass) => (
                  <MassCard
                    key={mass.id}
                    mass={mass}
                    canManage={parish.communities.some((item) => item.id === mass.community.id && item.canManage)}
                  />
                ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

const monthArrowClassName =
  'flex size-11 items-center justify-center rounded-[10px] border border-line bg-white text-xl hover:bg-line-soft';

// Quem não gerencia a comunidade vê o cartão, mas não abre.
function MassCard({ mass, canManage }: { mass: Mass; canManage: boolean }) {
  const content = (
    <>
      <span className={`w-12 shrink-0 text-[15px] font-bold ${mass.canceled ? 'text-muted line-through' : ''}`}>
        {formatTime(mass.time)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <strong className={`text-sm ${mass.canceled ? 'text-muted line-through' : ''}`}>{mass.title ?? 'Missa'}</strong>
        <span className="text-xs text-muted">
          {MASS_TYPE_LABELS[mass.type]}
          {!mass.community.active && ' · comunidade desativada'}
        </span>
        {(mass.canceled || mass.allVested) && (
          <span className="flex flex-wrap gap-1.5">
            {mass.canceled && (
              <span className="rounded-md bg-danger-soft px-2 py-0.5 text-[11px] font-bold tracking-[0.04em] text-danger">
                CANCELADA
              </span>
            )}
            {mass.allVested && !mass.canceled && (
              <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-bold tracking-[0.04em] text-white">
                TODOS DE VESTES
              </span>
            )}
          </span>
        )}
        {mass.notes && <span className="text-xs leading-relaxed whitespace-pre-line text-muted">{mass.notes}</span>}
      </span>
      <span
        title={mass.community.name}
        className="self-start rounded-md bg-accent-soft px-2 py-1 text-[13px] font-bold text-accent"
      >
        {mass.community.abbreviation}
      </span>
    </>
  );
  const className = `flex items-start gap-3 rounded-[14px] border border-line p-3.5 ${mass.canceled ? 'bg-line-soft/50' : 'bg-white'}`;

  return (
    <li>
      {canManage ? (
        <Link href={`/masses/${mass.id}`} className={`${className} hover:border-accent/40 hover:bg-line-soft`}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}
