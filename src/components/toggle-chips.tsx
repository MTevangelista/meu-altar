// Opções que se marcam e desmarcam (comunidades, habilidades).
export function ToggleChips({
  options,
  selected,
  onToggle,
}: {
  options: { id: string; name: string }[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const isSelected = selected.has(option.id);
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onToggle(option.id)}
            className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${
              isSelected ? 'border-accent bg-accent-soft text-accent' : 'border-field bg-white hover:bg-line-soft'
            }`}
          >
            {isSelected && '✓ '}
            {option.name}
          </button>
        );
      })}
    </div>
  );
}
