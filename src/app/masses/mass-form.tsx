'use client';

import { useState } from 'react';
import { Field, inputClassName } from '@/components/ui';
import { WEEKDAY_NAMES, type MassType } from '@/lib/labels';
import { weekdayOf, type MassPayload } from '@/lib/mass';
import { saveMass } from './actions';
import {
  CommunitySelect,
  defaultMassType,
  MassDetailsFields,
  MassFormShell,
  useResetAfterSubmit,
  type CommunityChoice,
  type Track,
} from './mass-fields';

type Props = {
  communities: CommunityChoice[];
  massId: string | null;
  initial: {
    communityId: string;
    date: string;
    time: string;
    title: string;
    type: MassType | null;
    allVested: boolean;
    notes: string;
  };
  // Primeira data aceita; vazio numa missa que já passou, que pode ser corrigida sem mudar o dia.
  minDate?: string;
};

export function MassForm(props: Props) {
  const { formKey, track } = useResetAfterSubmit();
  // Os dados gravados mudaram: o formulário recomeça deles.
  return <Fields key={`${formKey}:${JSON.stringify(props.initial)}`} {...props} track={track} />;
}

function Fields({ communities, massId, initial, minDate, track }: Props & { track: Track }) {
  const [communityId, setCommunityId] = useState(initial.communityId);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [title, setTitle] = useState(initial.title);
  const [pickedType, setPickedType] = useState(initial.type);
  const [allVested, setAllVested] = useState(initial.allVested);
  const [notes, setNotes] = useState(initial.notes);

  const weekday = /^\d{4}-\d{2}-\d{2}$/.test(date) ? weekdayOf(date) : null;
  const community = communities.find((item) => item.id === communityId);
  const payload: MassPayload = {
    community_id: communityId,
    date,
    time,
    title: title.trim(),
    mass_type: pickedType ?? defaultMassType(weekday),
    all_vested: allVested,
    notes: notes.trim(),
  };

  function validate() {
    if (!community) return 'Escolha a comunidade.';
    if (weekday === null) return 'Informe a data.';
    if (!time) return 'Informe o horário.';
    return null;
  }

  return (
    <MassFormShell
      payload={payload}
      validate={validate}
      save={(allowDuplicate) => track(() => saveMass(massId, payload, community!.parishId, allowDuplicate))}
      label={massId ? 'Salvar' : 'Cadastrar missa'}
    >
      <CommunitySelect communities={communities} value={communityId} onChange={setCommunityId} />

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <Field label="Data" hint={weekday !== null && WEEKDAY_NAMES[weekday]}>
          <input
            type="date"
            min={minDate}
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className={inputClassName}
          />
        </Field>
        <Field label="Horário">
          <input type="time" value={time} onChange={(event) => setTime(event.target.value)} className={inputClassName} />
        </Field>
      </div>

      <MassDetailsFields
        weekday={weekday}
        time={time}
        title={title}
        onTitle={setTitle}
        type={payload.mass_type}
        onType={setPickedType}
        allVested={allVested}
        onAllVested={setAllVested}
      />

      <Field label="Observação (opcional)">
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={500}
          rows={3}
          className={`${inputClassName} h-auto py-2`}
        />
      </Field>
    </MassFormShell>
  );
}
