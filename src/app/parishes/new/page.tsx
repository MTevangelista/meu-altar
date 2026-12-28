import type { Metadata } from 'next';
import Link from 'next/link';
import { ScreenHeader } from '@/components/ui';
import { ParishForm } from '../parish-form';

export const metadata: Metadata = { title: 'Criar paróquia' };

// Qualquer pessoa com conta cria uma paróquia (RF-40).
export default function NewParishPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <ScreenHeader title="Criar minha paróquia" subtitle="Você fica como Admin e depois convida a equipe." />
      <p className="rounded-[10px] bg-warning-soft px-3 py-2.5 text-[13px] leading-relaxed text-warning">
        <strong>A sua paróquia já usa o Meu Altar?</strong> Peça um convite a quem administra em vez de criar outra: depois
        não dá para juntar as duas.{' '}
        <Link href="/invitations/received" className="font-semibold underline">
          Ver meus convites
        </Link>
      </p>
      <ParishForm mode="create" />
    </main>
  );
}
