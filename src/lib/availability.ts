import type { Shift } from '@/lib/labels';

export type AvailabilitySlot = { weekday: number; shift: Shift };

// Chave de um turno da semana na grade: "0-MORNING" = domingo de manhã.
export function availabilityKey(weekday: number, shift: Shift): string {
  return `${weekday}-${shift}`;
}

export function availabilitySlots(keys: Iterable<string>): AvailabilitySlot[] {
  return [...keys].map((key) => {
    const [weekday, shift] = key.split('-');
    return { weekday: Number(weekday), shift: shift as Shift };
  });
}
