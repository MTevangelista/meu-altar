'use client';

import { useLayoutEffect, useState, useTransition } from 'react';
import { ToggleChips } from '@/components/toggle-chips';
import { ErrorAlert } from '@/components/ui';
import type { MassRoster } from '@/lib/data/roster';
import type { Ministry } from '@/lib/labels';
import { setCommunityExcused } from '../actions';

// Todos de Vestes: as comunidades convocadas. Desmarcar dispensa os servidores de lá (RF-84).
export function CallCommunities({
  massId,
  ministry,
  communities,
}: {
  massId: string;
  ministry: Ministry;
  communities: MassRoster['communities'];
}) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useLayoutEffect(() => () => setError(null), []);

  function toggle(id: string) {
    const community = communities.find((item) => item.id === id);
    if (!community || isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await setCommunityExcused(massId, ministry, id, !community.excused);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <ToggleChips
        options={communities.map((community) => ({ id: community.id, name: community.name }))}
        selected={new Set(communities.filter((community) => !community.excused).map((community) => community.id))}
        onToggle={toggle}
      />
    </div>
  );
}
