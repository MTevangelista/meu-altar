'use client';

import { useRouter } from 'next/navigation';
import { inputClassName } from '@/components/ui';
import type { RosterServer } from '@/lib/data/roster';
import { scheduleHref, type ScheduleQuery } from '@/lib/roster';

// Filtro por servidor (RF-87). A escolha vai para a URL, junto com os outros filtros.
export function ServerFilter({ servers, query }: { servers: RosterServer[]; query: ScheduleQuery }) {
  const router = useRouter();
  return (
    <select
      aria-label="Servidor"
      value={query.server ?? ''}
      onChange={(event) => router.replace(scheduleHref({ ...query, server: event.target.value }), { scroll: false })}
      className={inputClassName}
    >
      <option value="">Todos os servidores</option>
      {servers.map((server) => (
        <option key={server.id} value={server.id}>
          {server.name} ({server.abbreviation})
        </option>
      ))}
    </select>
  );
}
