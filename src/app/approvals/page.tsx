import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { daysUntil } from '@/lib/format';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { decideJoinRequest } from '../parishes/actions';
import { DecisionButtons } from './decision-buttons';

export const metadata: Metadata = { title: 'Aprovações' };

export default function ApprovalsPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Approvals />
      </Suspense>
    </main>
  );
}

export type JoinRequestRow = {
  id: string;
  created_at: string;
  ministry: Ministry;
  parish_id: string;
  parish_name: string;
  parish_code: string;
  requester_name: string;
  requester_email: string;
};

// "hoje", "há 1 dia", "há 3 dias"
function age(createdAt: string): string {
  const days = -daysUntil(createdAt);
  if (days <= 0) return 'hoje';
  return days === 1 ? 'há 1 dia' : `há ${days} dias`;
}

// Pedidos de entrada (RF-22). Trocas e ausências chegam aqui na etapa da escala.
async function Approvals() {
  const session = await getSession();
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.rpc('pending_join_requests');
  const requests = (data ?? []) as JoinRequestRow[];
  const showParish = session.isMaster || new Set(requests.map((request) => request.parish_id)).size > 1;

  return (
    <>
      <ScreenHeader
        title="Aprovações"
        subtitle={requests.length === 1 ? '1 pendente' : `${requests.length} pendentes`}
        backHref={session.isMaster && session.memberships.length === 0 ? '/master' : '/'}
      />
      {requests.length === 0 && (
        <section className={`${cardClassName} text-sm text-muted`}>Nenhum pedido aguardando. Tudo em dia!</section>
      )}
      {requests.map((request) => (
        <article key={request.id} className={`${cardClassName} flex flex-col gap-2.5`}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-[0.05em] text-success">PEDIDO DE ENTRADA</span>
            <span className="text-xs text-muted">{age(request.created_at)}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <strong className="text-[15px]">{request.requester_name || request.requester_email}</strong>
            <span className="text-[13px] text-muted">
              Quer coordenar {MINISTRY_LABELS[request.ministry]}
              {showParish && ` · ${request.parish_name}`}
            </span>
            <span className="text-xs text-muted">{request.requester_email}</span>
          </div>
          <DecisionButtons
            rejectConfirm={`Recusar o pedido de ${request.requester_name || request.requester_email}?`}
            decide={decideJoinRequest.bind(null, request.id)}
          />
        </article>
      ))}
    </>
  );
}
