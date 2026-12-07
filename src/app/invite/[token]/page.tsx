import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { cardClassName, primaryButtonClassName, secondaryButtonClassName } from '@/components/ui';
import { describeInvitation, getInvitation } from '@/lib/data/invitation';
import { formatDayMonth } from '@/lib/format';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AcceptForm } from './accept-form';
import { signOutFromInvitation } from './actions';
import { InviteAuthForm } from './invite-auth-form';

export const metadata: Metadata = { title: 'Convite' };

export default function InvitePage({ params }: PageProps<'/invite/[token]'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-10">
      <header className="flex flex-col gap-1">
        <span className="text-xs font-bold uppercase tracking-[0.08em] text-accent">Meu Altar</span>
        <p className="text-sm text-muted">Escalas dos Servidores do Altar</p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted">Abrindo o convite…</p>}>
        <InviteContent params={params} />
      </Suspense>
    </main>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${cardClassName} flex flex-col gap-2 text-sm leading-relaxed`}>
      <h1 className="text-lg font-bold">{title}</h1>
      {children}
    </section>
  );
}

async function InviteContent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await getInvitation(token);

  if (!invitation) {
    return (
      <Notice title="Convite não encontrado">
        <p className="text-muted">
          O link pode estar incompleto ou ter sido trocado por um convite reenviado. Use o link do e-mail mais recente ou
          peça um novo convite.
        </p>
      </Notice>
    );
  }
  if (invitation.state === 'ACCEPTED') {
    return (
      <Notice title="Convite já usado">
        <p className="text-muted">Esse convite já foi aceito. Entre com a sua conta para continuar.</p>
        <Link href="/login" className={`mt-2 ${primaryButtonClassName}`}>
          Entrar
        </Link>
      </Notice>
    );
  }
  if (invitation.state === 'CANCELED') {
    return (
      <Notice title="Convite cancelado">
        <p className="text-muted">Quem convidou cancelou esse convite. Se foi engano, peça um novo a {invitation.inviter_name}.</p>
      </Notice>
    );
  }
  if (invitation.state === 'EXPIRED') {
    return (
      <Notice title="Convite expirado">
        <p className="text-muted">
          O convite venceu em {formatDayMonth(invitation.expires_at)}. Peça a {invitation.inviter_name} para enviar de novo.
        </p>
      </Notice>
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  const profile = userId
    ? (await supabase.from('profile').select('name, email, phone, birth_date').eq('id', userId).single()).data
    : null;

  return (
    <>
      <section className="flex flex-col gap-2 rounded-[14px] bg-accent-soft p-4">
        <span className="text-[11px] font-bold tracking-[0.08em] text-accent">VOCÊ FOI CONVIDADO</span>
        <p className="text-[15px] leading-relaxed">
          <strong>{invitation.inviter_name}</strong> convidou você para {describeInvitation(invitation)}.
        </p>
        <span className="text-xs text-muted">Convite válido até {formatDayMonth(invitation.expires_at)}</span>
      </section>

      {!profile ? (
        <InviteAuthForm token={token} email={invitation.email} hasAccount={invitation.has_account} />
      ) : profile.email !== invitation.email ? (
        <Notice title="Conta diferente do convite">
          <p className="text-muted">
            Você entrou como <strong className="text-ink">{profile.email}</strong>, mas o convite é para{' '}
            <strong className="text-ink">{invitation.email}</strong>. Saia e entre com o e-mail do convite.
          </p>
          <form action={signOutFromInvitation} className="mt-2">
            <input type="hidden" name="token" value={token} />
            <button type="submit" className={secondaryButtonClassName}>
              Sair desta conta
            </button>
          </form>
        </Notice>
      ) : invitation.role === 'ALTAR_SERVER' ? (
        <section className="flex flex-col gap-3 text-sm leading-relaxed">
          <p className="text-muted">
            Agora preencha o cadastro do servidor. Se você é pai, mãe ou responsável, cadastre o seu filho(a): você vai
            acompanhar as escalas dele pela sua conta.
          </p>
          <Link href={`/invite/${token}/altar-server`} className={primaryButtonClassName}>
            Começar o cadastro
          </Link>
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          <p className="text-sm text-muted">Confira seus dados para aceitar o convite.</p>
          <AcceptForm token={token} profile={profile} />
        </section>
      )}
    </>
  );
}
