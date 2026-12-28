import Link from 'next/link';

export function chipClassName(selected: boolean): string {
  return `rounded-full border px-3 py-1.5 text-[13px] font-semibold ${
    selected ? 'border-accent bg-accent-soft text-accent' : 'border-field bg-white hover:bg-line-soft'
  }`;
}

// Só para quem é da equipe de mais de uma paróquia.
export function ParishTabs({
  parishes,
  selectedId,
  path,
}: {
  parishes: { id: string; name: string }[];
  selectedId: string;
  path: string;
}) {
  if (parishes.length < 2) return null;
  return (
    <nav aria-label="Paróquia" className="flex flex-wrap gap-2">
      {parishes.map((parish) => (
        <Link
          key={parish.id}
          href={`${path}?parish=${parish.id}`}
          aria-current={parish.id === selectedId ? 'page' : undefined}
          className={chipClassName(parish.id === selectedId)}
        >
          {parish.name}
        </Link>
      ))}
    </nav>
  );
}
