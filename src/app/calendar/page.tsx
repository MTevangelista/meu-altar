import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName } from '@/components/ui';
import { getCalendarFeedSince } from '@/lib/data/calendar';
import { formatDayMonth } from '@/lib/format';
import { FeedManager } from './feed-manager';

export const metadata: Metadata = { title: 'Calendário' };

export default function CalendarPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <ScreenHeader title="Calendário" subtitle="As suas missas no calendário do celular" />

      <p className="text-sm leading-relaxed">
        Com o link de assinatura, as suas missas (e as dos seus dependentes) entram no calendário do celular ou no
        Google Agenda e se atualizam sozinhas quando a escala publicada muda.
      </p>
      <p className="rounded-[10px] bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning">
        Quem tiver o link vê essas missas: data, horário, comunidade, função e o nome dos dependentes. Não mande para
        grupos. Se ele vazar, troque ou desligue.
      </p>

      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Feed />
      </Suspense>

      <section className="flex flex-col gap-2">
        <h2 className={sectionTitleClassName}>COMO ASSINAR</h2>
        <div className={`${cardClassName} flex flex-col gap-3 text-sm leading-relaxed`}>
          <p>
            <strong>iPhone:</strong> toque em “Abrir no calendário do celular” e confirme a assinatura.
          </p>
          <p>
            <strong>Android (Google Agenda):</strong> copie o link e, no computador, abra o Google Agenda, toque em “+”
            ao lado de “Outras agendas”, escolha “Do URL” e cole. Depois ela aparece no celular.
          </p>
          <p className="text-muted">
            O calendário busca as mudanças de tempos em tempos; o Google Agenda pode demorar até um dia. Entram as
            missas dos meses publicados, a partir dos últimos 30 dias, com duração de uma hora.
          </p>
        </div>
      </section>
    </main>
  );
}

async function Feed() {
  const since = await getCalendarFeedSince();
  return <FeedManager activeSince={since ? formatDayMonth(since) : null} />;
}
