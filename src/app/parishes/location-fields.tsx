'use client';

import { useEffect, useState } from 'react';
import { Field, inputClassName } from '@/components/ui';
import { BRAZILIAN_STATES } from '@/lib/labels';

type City = { code: number; name: string };

export type LocationValue = { state: string; city: string; cityCode: number | null };

// Estado e cidade pela lista do IBGE (RF-42). Se a lista não carregar, a cidade é digitada.
export function LocationFields({ value, onChange }: { value: LocationValue; onChange: (value: LocationValue) => void }) {
  const [loaded, setLoaded] = useState<{ state: string; cities: City[] | null }>({ state: '', cities: null });

  useEffect(() => {
    if (!value.state) return;
    let ignore = false;
    fetch(`/api/cities/${value.state}`)
      .then((response) => (response.ok ? (response.json() as Promise<City[]>) : null))
      .catch(() => null)
      .then((cities) => {
        if (!ignore) setLoaded({ state: value.state, cities });
      });
    return () => {
      ignore = true;
    };
  }, [value.state]);

  const loading = value.state !== '' && loaded.state !== value.state;
  const cities = loaded.state === value.state ? loaded.cities : null;
  const typeCity = value.state !== '' && !loading && cities === null;

  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-2.5">
      <Field label="Estado">
        <select
          value={value.state}
          onChange={(event) => onChange({ state: event.target.value, city: '', cityCode: null })}
          className={`${inputClassName} px-2`}
          required
        >
          <option value="" disabled>
            UF
          </option>
          {BRAZILIAN_STATES.map(([code, name]) => (
            <option key={code} value={code} title={name}>
              {code}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Cidade">
        {typeCity ? (
          <input
            value={value.city}
            onChange={(event) => onChange({ ...value, city: event.target.value, cityCode: null })}
            placeholder="Digite a cidade"
            className={inputClassName}
            required
          />
        ) : (
          <select
            // Enquanto a lista carrega, mostra a cidade já salva pela primeira opção.
            value={(cities && value.cityCode) || ''}
            disabled={!value.state || loading}
            onChange={(event) => {
              const city = cities?.find((item) => item.code === Number(event.target.value));
              if (city) onChange({ ...value, city: city.name, cityCode: city.code });
            }}
            className={`${inputClassName} px-2`}
            required
          >
            <option value="" disabled>
              {value.city || (loading ? 'Carregando…' : 'Selecione a cidade')}
            </option>
            {cities?.map((city) => (
              <option key={city.code} value={city.code}>
                {city.name}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}
