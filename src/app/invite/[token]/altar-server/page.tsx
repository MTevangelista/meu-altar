import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getInvitation } from '@/lib/data/invitation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { RegistrationForm } from './registration-form';

export const metadata: Metadata = { title: 'Cadastro do servidor' };

export default function AltarServerRegistrationPage({ params }: PageProps<'/invite/[token]/altar-server'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Registration params={params} />
      </Suspense>
    </main>
  );
}

async function Registration({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await getInvitation(token);
  const supabase = await createServerSupabaseClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  const profile = userId
    ? (await supabase.from('profile').select('name, email, phone').eq('id', userId).single()).data
    : null;

  // Convite inválido, conta errada ou sem login: a página do convite explica o que fazer.
  if (
    !invitation ||
    invitation.state !== 'PENDING' ||
    invitation.role !== 'ALTAR_SERVER' ||
    !invitation.ministry ||
    !invitation.community_id ||
    !profile ||
    profile.email !== invitation.email
  ) {
    redirect(`/invite/${encodeURIComponent(token)}`);
  }

  const communities = invitation.communities ?? [];
  const homeCommunity = communities.find((community) => community.id === invitation.community_id) ?? {
    id: invitation.community_id,
    name: invitation.community_name ?? '',
    abbreviation: invitation.community_abbreviation ?? '',
  };

  return (
    <RegistrationForm
      token={token}
      ministry={invitation.ministry}
      parishName={invitation.parish_name ?? ''}
      homeCommunity={homeCommunity}
      otherCommunities={communities.filter((community) => community.id !== homeCommunity.id)}
      account={{ name: profile.name, phone: profile.phone ?? '' }}
    />
  );
}
