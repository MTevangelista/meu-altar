'use client';

import { useEffect, useState } from 'react';
import { inputClassName } from '@/components/ui';
import type { DioceseOption } from '@/lib/parish';
import { searchDioceses } from './actions';

export type DioceseValue = { id: string | null; name: string; manual: boolean };

// Diocese da lista pré-carregada ou digitada à mão (fica pendente de revisão do Master, RF-43).
export function DioceseField({ value, onChange }: { value: DioceseValue; onChange: (value: DioceseValue) => void }) {
  const [results, setResults] = useState<{ query: string; items: DioceseOption[] }>({ query: '', items: [] });
  const searching = !value.manual && !value.id && value.name.trim().length >= 2;

  useEffect(() => {
    if (!searching) return;
    let ignore = false;
    const query = value.name;
    const timer = setTimeout(async () => {
      const items = await searchDioceses(query).catch(() => []);
      if (!ignore) setResults({ query, items });
    }, 300);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [searching, value.name]);

  const items = searching && results.query === value.name ? results.items : [];
  const searched = searching && results.query === value.name;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="diocese" className="text-[13px] font-semibold">
        Diocese
      </label>
      <input
        id="diocese"
        value={value.name}
        onChange={(event) => onChange({ ...value, id: null, name: event.target.value })}
        placeholder={value.manual ? 'Ex.: Diocese de Jundiaí' : 'Buscar diocese ou arquidiocese'}
        autoComplete="off"
        className={inputClassName}
      />
      {items.length > 0 && (
        <ul className="overflow-hidden rounded-[10px] border border-line bg-white">
          {items.map((item) => (
            <li key={item.id} className="border-b border-line-soft last:border-b-0">
              <button
                type="button"
                onClick={() => onChange({ id: item.id, name: item.name, manual: false })}
                className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm"
              >
                <span>{item.name}</span>
                <span className="text-xs text-muted">{item.reviewed ? item.state : 'em revisão'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.id && <span className="text-xs font-semibold text-success">✓ Da lista</span>}
      {searched && items.length === 0 && <span className="text-xs text-muted">Nenhuma diocese encontrada.</span>}
      {value.manual ? (
        <span className="text-xs leading-relaxed text-muted">
          Digitada à mão: o Master confere o nome depois.{' '}
          <button type="button" onClick={() => onChange({ ...value, manual: false })} className="font-semibold text-accent">
            Buscar na lista
          </button>
        </span>
      ) : (
        !value.id && (
          <button
            type="button"
            onClick={() => onChange({ ...value, id: null, manual: true })}
            className="self-start text-xs font-semibold text-accent"
          >
            Não encontrei — digitar manualmente
          </button>
        )
      )}
    </div>
  );
}
