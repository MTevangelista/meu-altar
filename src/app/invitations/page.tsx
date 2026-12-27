import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName } from '@/components/ui';
import { getInviteContexts } from '@/lib/data/invite-contexts';
import { getSession } from '@/lib/data/session';
import { daysUntil, formatDayMonthName } from '@/lib/format';
import { INVITATION_ROLE_LABELS, MINISTRY_LABELS, type InvitationRole, type Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { InvitationItem, type InvitationStatus } from './invitation-item';
import { InviteForm } from './invite-form';

export const metadata: Metadata = { title: 'Convites' };

export default function InvitationsPage({ searchParams }: PageProps<'/invitations'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Invitations searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type InvitationRow = {
  id: string;
  email: string;
  role: InvitationRole;
  ministry: Ministry | null;
  status: 'PENDING' | 'ACCEPTED' | 'CANCELED';
  expires_at: string;
  accepted_at: string | null;
  community: { abbreviation: string } | null;
  accepted_profile: { name: string } | null;
};

// Convite pendente com prazo vencido aparece como expirado.
function currentStatus(row: InvitationRow): InvitationStatus {
  return row.status === 'PENDING' && new Date(row.expires_at).getTime() <= Date.now() ? 'EXPIRED' : row.status;
}

function describeRow(row: InvitationRow, status: InvitationStatus): string {
  const parts: string[] = [INVITATION_ROLE_LABELS[row.role]];
  if (row.community) parts.push(row.community.abbreviation);
  else if (row.ministry) parts.push(MINISTRY_LABELS[row.ministry]);

  if (status === 'PENDING') {
    const days = daysUntil(row.expires_at);
    parts.push(days <= 1 ? 'expira em 1 dia' : `expira em ${days} dias`);
  } else if (status === 'EXPIRED') {
    parts.push(`expirou em ${formatDayMonthName(row.expires_at)}`);
  } else if (status === 'ACCEPTED' && row.accepted_at) {
    parts.push(`aceito em ${formatDayMonthName(row.accepted_at)}`);
  } else if (status === 'CANCELED') {
    parts.push('cancelado');
  }
  return parts.join(' · ');
}

const isRole = (value: unknown): value is InvitationRole => typeof value === 'string' && value in INVITATION_ROLE_LABELS;
const isMinistry = (value: unknown): value is Ministry => typeof value === 'string' && value in MINISTRY_LABELS;

async function Invitations({ searchParams }: Pick<PageProps<'/invitations'>, 'searchParams'>) {
  const [session, query] = await Promise.all([getSession(), searchParams]);
  const contextKey = typeof query.context === 'string' ? query.context : undefined;
  const contexts = await getInviteContexts(session, contextKey);
  // Links da página da paróquia já escolhem a paróquia, o papel e a pastoral.
  const initial = {
    contextKey,
    role: isRole(query.role) ? query.role : undefined,
    ministry: isMinistry(query.ministry) ? query.ministry : undefined,
  };

  // Convites que a pessoa enviou e os das paróquias dela (o Master não vê aqui os de todas).
  const parishIds = [...new Set(session.memberships.map((membership) => membership.parish.id))];
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from('invitation')
    .select(
      'id, email, role, ministry, status, expires_at, accepted_at, community:community_id (abbreviation), accepted_profile:accepted_by (name)',
    )
    .or(`invited_by.eq.${session.id}${parishIds.length > 0 ? `,parish_id.in.(${parishIds.join(',')})` : ''}`)
    .order('created_at', { ascending: false })
    .limit(50);
  const rows = (data ?? []) as unknown as InvitationRow[];

  return (
    <>
      <ScreenHeader
        title="Convites"
        subtitle={contexts.length === 1 ? contexts[0].label : 'Convide quem vai usar o Meu Altar'}
      />

      {contexts.length > 0 ? (
        <section className={cardClassName}>
          <InviteForm contexts={contexts} initial={initial} />
        </section>
      ) : (
        <section className={`${cardClassName} text-sm text-muted`}>
          Só quem administra, coordena ou lidera uma pastoral envia convites.
        </section>
      )}

      {rows.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={sectionTitleClassName}>ENVIADOS</h2>
          <ul className="rounded-xl border border-line bg-white px-3.5">
            {rows.map((row) => {
              const status = currentStatus(row);
              return (
                <InvitationItem
                  key={row.id}
                  id={row.id}
                  title={status === 'ACCEPTED' && row.accepted_profile?.name ? row.accepted_profile.name : row.email}
                  details={describeRow(row, status)}
                  status={status}
                />
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
