import Link from 'next/link';
import { chipClassName } from '@/app/masses/parish-tabs';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';

// Só para quem vê a escala de mais de uma pastoral.
export function MinistryTabs({
  ministries,
  selected,
  href,
}: {
  ministries: Ministry[];
  selected: Ministry;
  href: (ministry: Ministry) => string;
}) {
  if (ministries.length < 2) return null;
  return (
    <nav aria-label="Pastoral" className="flex flex-wrap gap-2">
      {ministries.map((ministry) => (
        <Link
          key={ministry}
          href={href(ministry)}
          aria-current={ministry === selected ? 'page' : undefined}
          className={chipClassName(ministry === selected)}
        >
          {MINISTRY_LABELS[ministry]}
        </Link>
      ))}
    </nav>
  );
}
