import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { formatDayMonthName } from '@/lib/format';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Suporte' };

export default function MasterPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <MasterArea />
      </Suspense>
    </main>
  );
}

type ParishRow = {
  id: string;
  name: string;
  city: string;
  state: string;
  created_at: string;
  community_count: number;
  altar_server_count: number;
  admins: string | null;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// Suporte da plataforma (RF-14): o Master não aprova nada, só consulta e ajuda quando pedem.
async function MasterArea() {
  const session = await getSession();
  if (!session.isMaster) {
    return (
      <section className={`${cardClassName} text-sm text-muted`}>
        Esta área é só do suporte.{' '}
        <Link href="/" className="font-semibold text-accent hover:underline">
          Voltar ao início
        </Link>
      </section>
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('master_parishes');
  if (error) throw new Error(`Falha ao listar as paróquias: ${error.message}`);
  const parishes = data as ParishRow[];
  const serverCount = parishes.reduce((total, parish) => total + Number(parish.altar_server_count), 0);

  return (
    <>
      <ScreenHeader
        title="Suporte"
        subtitle={`${plural(parishes.length, 'paróquia', 'paróquias')} · ${plural(serverCount, 'servidor', 'servidores')}`}
      />
      <section className="flex flex-col gap-2">
        <h2 className={sectionTitleClassName}>PARÓQUIAS</h2>
        {parishes.length === 0 ? (
          <p className={`${cardClassName} text-sm text-muted`}>Nenhuma paróquia criada ainda.</p>
        ) : (
          <ul className="rounded-xl border border-line bg-white px-3.5">
            {parishes.map((parish) => (
              <li key={parish.id} className="border-b border-line-soft last:border-b-0">
                <Link href={`/parishes/${parish.id}`} className="flex flex-col gap-0.5 py-2.5 hover:text-accent">
                  <strong className="text-sm">{parish.name}</strong>
                  <span className="text-xs text-muted">
                    {parish.city}/{parish.state} · {plural(Number(parish.community_count), 'comunidade', 'comunidades')} ·{' '}
                    {plural(Number(parish.altar_server_count), 'servidor', 'servidores')}
                  </span>
                  <span className="text-xs text-muted">
                    Admin: {parish.admins ?? 'ninguém'} · criada em {formatDayMonthName(parish.created_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
