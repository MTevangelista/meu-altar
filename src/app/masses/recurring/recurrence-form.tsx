'use client';

import { useState } from 'react';
import { Field, inputClassName } from '@/components/ui';
import { WEEKDAY_NAMES, type MassType } from '@/lib/labels';
import { describeRecurrence, type RecurrencePayload } from '@/lib/mass';
import { saveRecurrence } from '../actions';
import {
  CommunitySelect,
  defaultMassType,
  MassDetailsFields,
  MassFormShell,
  useResetAfterSubmit,
  type CommunityChoice,
  type Track,
} from '../mass-fields';

type Props = {
  communities: CommunityChoice[];
  recurrenceId: string | null;
  initial: {
    communityId: string;
    weekday: number | null;
    time: string;
    title: string;
    type: MassType | null;
    allVested: boolean;
    startsOn: string;
    endsOn: string;
  };
};

export function RecurrenceForm(props: Props) {
  const { formKey, track } = useResetAfterSubmit();
  return <Fields key={`${formKey}:${JSON.stringify(props.initial)}`} {...props} track={track} />;
}

function Fields({ communities, recurrenceId, initial, track }: Props & { track: Track }) {
  const [communityId, setCommunityId] = useState(initial.communityId);
  const [weekday, setWeekday] = useState(initial.weekday);
  const [time, setTime] = useState(initial.time);
  const [title, setTitle] = useState(initial.title);
  const [pickedType, setPickedType] = useState(initial.type);
  const [allVested, setAllVested] = useState(initial.allVested);
  const [startsOn, setStartsOn] = useState(initial.startsOn);
  const [endsOn, setEndsOn] = useState(initial.endsOn);

  const community = communities.find((item) => item.id === communityId);
  const payload: RecurrencePayload = {
    community_id: communityId,
    weekday: weekday ?? -1,
    time,
    title: title.trim(),
    mass_type: pickedType ?? defaultMassType(weekday),
    all_vested: allVested,
    starts_on: startsOn,
    ends_on: endsOn,
  };

  function validate() {
    if (!community) return 'Escolha a comunidade.';
    if (weekday === null) return 'Escolha o dia da semana.';
    if (!time) return 'Informe o horário.';
    if (!startsOn) return 'Informe a data de início.';
    return null;
  }

  return (
    <MassFormShell
      payload={payload}
      validate={validate}
      save={(allowDuplicate) =>
        track(() => saveRecurrence(recurrenceId, payload, community!.parishId, allowDuplicate))
      }
      label={recurrenceId ? 'Salvar' : 'Cadastrar missa recorrente'}
    >
      <CommunitySelect communities={communities} value={communityId} onChange={setCommunityId} />

      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
          <Field label="Dia da semana">
            <select
              value={weekday ?? ''}
              onChange={(event) => setWeekday(event.target.value === '' ? null : Number(event.target.value))}
              className={inputClassName}
            >
              <option value="">Escolha o dia</option>
              {WEEKDAY_NAMES.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Horário">
            <input type="time" value={time} onChange={(event) => setTime(event.target.value)} className={inputClassName} />
          </Field>
        </div>
        {weekday !== null && time && <p className="text-xs text-muted">{describeRecurrence(weekday, time)}</p>}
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

      <div className="grid grid-cols-2 gap-3">
        <Field label="Início">
          <input type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} className={inputClassName} />
        </Field>
        <Field label="Fim (opcional)">
          <input
            type="date"
            min={startsOn}
            value={endsOn}
            onChange={(event) => setEndsOn(event.target.value)}
            className={inputClassName}
          />
        </Field>
      </div>
    </MassFormShell>
  );
}
