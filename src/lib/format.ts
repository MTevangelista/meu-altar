// Datas sempre no fuso da paróquia (Brasil).
const TIME_ZONE = 'America/Sao_Paulo';

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TIME_ZONE });
const dayMonthName = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: TIME_ZONE });

// "12/12"
export function formatDayMonth(value: string | Date): string {
  return dayMonth.format(new Date(value));
}

// "2 de dez."
export function formatDayMonthName(value: string | Date): string {
  return dayMonthName.format(new Date(value));
}

// "2014-03-10" → "10/03/2014". Sem passar por Date: data sem hora não pode mudar com o fuso.
export function formatDate(value: string): string {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

// Dias inteiros até a data (arredonda para cima; 0 = hoje).
export function daysUntil(value: string | Date, now = new Date()): number {
  return Math.ceil((new Date(value).getTime() - now.getTime()) / 86_400_000);
}

// Idade em anos completos numa data "AAAA-MM-DD".
export function ageOn(birthDate: string, today = new Date()): number {
  const [year, month, day] = birthDate.split('-').map(Number);
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age -= 1;
  return age;
}

// "Lucas Silva Pereira" → "LS"
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return (words[0][0] + (words.length > 1 ? words[1][0] : '')).toUpperCase();
}

// "21973852432" → "(21) 97385-2432". Aceita número incompleto (formata enquanto digita) e tira o +55.
export function formatPhone(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.length > 11 && digits.startsWith('55')) digits = digits.slice(2);
  digits = digits.slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;

  const area = digits.slice(0, 2);
  const number = digits.slice(2);
  if (number.length <= 4) return `(${area}) ${number}`;
  // Celular tem 9 números depois do DDD; fixo tem 8.
  const split = number.length === 9 ? 5 : 4;
  return `(${area}) ${number.slice(0, split)}-${number.slice(split)}`;
}
