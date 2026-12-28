'use client';

import type { ChangeEvent, ComponentProps } from 'react';
import { inputClassName } from '@/components/ui';
import { formatPhone } from '@/lib/format';

type Props = Omit<ComponentProps<'input'>, 'type' | 'inputMode' | 'value' | 'defaultValue' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
};

// Telefone com DDD, formatado enquanto a pessoa digita ou cola.
export function PhoneInput({ value, onValueChange, ...props }: Props) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const caret = input.selectionStart ?? input.value.length;
    const formatted = formatPhone(input.value);
    onValueChange(formatted);

    // Quem corrige um número no meio não pode ter o cursor jogado para o fim.
    if (caret < input.value.length) {
      const digitsBefore = input.value.slice(0, caret).replace(/\D/g, '').length;
      const position = positionAfterDigits(formatted, digitsBefore);
      requestAnimationFrame(() => input.setSelectionRange(position, position));
    }
  }

  return (
    <input
      placeholder="(00) 00000-0000"
      className={inputClassName}
      {...props}
      type="tel"
      inputMode="tel"
      value={value}
      onChange={handleChange}
    />
  );
}

function positionAfterDigits(text: string, count: number): number {
  let position = 0;
  for (let seen = 0; position < text.length && seen < count; position += 1) {
    if (/\d/.test(text[position])) seen += 1;
  }
  return position;
}
