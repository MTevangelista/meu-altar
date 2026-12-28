// Ajudas das telas de missas. Datas ("AAAA-MM-DD"), meses ("AAAA-MM") e horários ("HH:MM") são sempre os do
// fuso da paróquia; o banco guarda e devolve neles, então aqui não há conversão de fuso, só o "hoje".
import { WEEKDAY_NAMES, type MassType } from '@/lib/labels';

// O que as RPCs save_mass e save_mass_recurrence recebem.
export type MassPayload = {
  community_id: string;
  date: string;
  time: string;
  title: string;
  mass_type: MassType;
  all_vested: boolean;
  notes: string;
};

export type RecurrencePayload = {
  community_id: string;
  weekday: number;
  time: string;
  title: string;
  mass_type: MassType;
  all_vested: boolean;
  starts_on: string;
  ends_on: string;
};

export const VIGIL_TITLE = 'Sábado (Vésperas do Domingo)';

const brazilDate = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'America/Sao_Paulo',
});
// Em UTC, para uma data sem hora não mudar de dia.
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export function todayInBrazil(now = new Date()): string {
  return brazilDate.format(now);
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function isMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
}

// "Janeiro de 2027"
export function formatMonth(month: string): string {
  const name = monthName.format(new Date(`${month}-01T00:00:00Z`));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// "Domingo, 6 de dezembro"
export function formatDayHeading(date: string): string {
  return `${WEEKDAY_NAMES[weekdayOf(date)]}, ${dayName.format(new Date(`${date}T00:00:00Z`))}`;
}

// "19:00" → "19h"; "19:30" → "19h30"
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(':');
  return `${Number(hours)}h${minutes === '00' ? '' : minutes}`;
}

// "Toda terça às 19h", "Todo domingo às 7h"
export function describeRecurrence(weekday: number, time: string): string {
  const article = weekday === 0 || weekday === 6 ? 'Todo' : 'Toda';
  return `${article} ${WEEKDAY_NAMES[weekday].toLowerCase()} às ${formatTime(time)}`;
}

// Missa de sábado à tarde ou à noite costuma ser a do domingo (RF-71).
export function isVigil(weekday: number, time: string): boolean {
  return weekday === 6 && time >= '12:00';
}
