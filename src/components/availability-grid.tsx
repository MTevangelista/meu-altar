import { availabilityKey } from '@/lib/availability';
import { SHIFT_LABELS, WEEKDAY_INITIALS, WEEKDAY_NAMES, type Shift } from '@/lib/labels';

const SHIFTS = Object.keys(SHIFT_LABELS) as Shift[];

// Grade de disponibilidade (dia × turno). Sem onToggle, só mostra o que está marcado.
export function AvailabilityGrid({
  selected,
  onToggle,
}: {
  selected: ReadonlySet<string>;
  onToggle?: (key: string) => void;
}) {
  return (
    <div className="grid grid-cols-[4.5rem_repeat(7,minmax(0,1fr))] gap-1 text-center">
      <span />
      {WEEKDAY_INITIALS.map((letter, weekday) => (
        <span key={weekday} className="text-xs font-bold text-muted" title={WEEKDAY_NAMES[weekday]}>
          {letter}
        </span>
      ))}
      {SHIFTS.map((shift) => (
        <div key={shift} className="contents">
          <span className="self-center text-left text-xs font-semibold">{SHIFT_LABELS[shift]}</span>
          {WEEKDAY_NAMES.map((weekdayName, weekday) => {
            const key = availabilityKey(weekday, shift);
            const isSelected = selected.has(key);
            const label = `${weekdayName}, ${SHIFT_LABELS[shift]}`;
            return onToggle ? (
              <button
                key={weekday}
                type="button"
                aria-pressed={isSelected}
                aria-label={label}
                onClick={() => onToggle(key)}
                className={`h-10 rounded-lg border text-sm font-bold ${
                  isSelected ? 'border-accent bg-accent text-white' : 'border-field bg-white text-transparent hover:bg-accent-soft'
                }`}
              >
                ✓
              </button>
            ) : (
              <span
                key={weekday}
                role="img"
                aria-label={`${label}: ${isSelected ? 'disponível' : 'não disponível'}`}
                className={`flex h-8 items-center justify-center rounded-lg text-sm font-bold ${
                  isSelected ? 'bg-accent text-white' : 'bg-line-soft'
                }`}
              >
                {isSelected && '✓'}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
