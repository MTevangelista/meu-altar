import Link from 'next/link';
import type { ReactNode } from 'react';

// Estilos repetidos nos formulários (paleta em globals.css).
export const inputClassName =
  'h-11 w-full rounded-[10px] border border-field bg-white px-3 text-[15px] text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:bg-line-soft disabled:text-muted';
export const primaryButtonClassName =
  'flex h-12 w-full items-center justify-center rounded-xl bg-accent text-[15px] font-bold text-white hover:bg-accent-dark disabled:opacity-60 disabled:hover:bg-accent';
export const secondaryButtonClassName =
  'flex h-12 w-full items-center justify-center rounded-xl border border-field bg-white text-[15px] font-semibold text-ink hover:bg-line-soft disabled:opacity-60 disabled:hover:bg-white';
export const smallButtonClassName =
  'h-9 rounded-lg border border-field bg-white px-3 text-[13px] font-semibold text-ink hover:bg-line-soft disabled:opacity-60 disabled:hover:bg-white';
export const cardClassName = 'rounded-[14px] border border-line bg-white p-4';
export const sectionTitleClassName = 'text-[13px] font-bold tracking-[0.04em] text-muted';

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold">{label}</span>
      {children}
      {hint && <span className="text-xs leading-relaxed text-muted">{hint}</span>}
    </label>
  );
}

export function ErrorAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm text-danger">
      {children}
    </p>
  );
}

export function SuccessAlert({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="rounded-[10px] bg-success-soft px-3 py-2.5 text-sm text-success">
      {children}
    </div>
  );
}

// Cabeçalho das telas internas, com "voltar" para o início.
export function ScreenHeader({ title, subtitle, backHref = '/' }: { title: string; subtitle?: string; backHref?: string }) {
  return (
    <header className="flex flex-col gap-1">
      <Link href={backHref} className="self-start text-sm font-semibold text-accent hover:underline">
        ← Voltar
      </Link>
      <h1 className="text-[22px] font-bold">{title}</h1>
      {subtitle && <p className="text-[13px] text-muted">{subtitle}</p>}
    </header>
  );
}

export function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
