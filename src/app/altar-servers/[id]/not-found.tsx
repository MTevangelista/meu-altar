import Link from 'next/link';
import { cardClassName } from '@/components/ui';

export default function AltarServerNotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <section className={`${cardClassName} flex flex-col gap-2 text-sm leading-relaxed`}>
        <h1 className="text-[17px] font-bold">Cadastro não encontrado</h1>
        <p className="text-muted">O endereço está errado ou a sua conta não tem acesso a esse cadastro.</p>
        <Link href="/" className="mt-1 self-start font-semibold text-accent hover:underline">
          Ir para o início →
        </Link>
      </section>
    </main>
  );
}
