'use client';

import { useEffect, useState, useTransition } from 'react';
import { resendConfirmation } from '@/app/sign-up/actions';
import { ErrorAlert, secondaryButtonClassName, SuccessAlert } from '@/components/ui';
import { RESEND_WAIT_SECONDS } from '@/lib/resend-wait';

type Props = {
  email: string;
  next: string;
  // true = o e-mail acabou de sair, então o botão já começa contando
  justSent: boolean;
};

// Botão para pedir outro e-mail de confirmação, com a espera entre um envio e outro.
export function ResendConfirmation({ email, next, justSent }: Props) {
  const [secondsLeft, setSecondsLeft] = useState(justSent ? RESEND_WAIT_SECONDS : 0);
  const [result, setResult] = useState<{ error?: string; sent?: boolean }>({});
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  function resend() {
    setResult({});
    startTransition(async () => {
      const { error, waitSeconds } = await resendConfirmation(email, next);
      setResult(error ? { error } : { sent: true });
      setSecondsLeft(waitSeconds);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {result.error && <ErrorAlert>{result.error}</ErrorAlert>}
      {result.sent && <SuccessAlert>Enviamos outro link para {email}. Use sempre o e-mail mais recente.</SuccessAlert>}
      <button type="button" onClick={resend} disabled={isPending || secondsLeft > 0} className={secondaryButtonClassName}>
        {isPending
          ? 'Enviando…'
          : secondsLeft > 0
            ? `Reenviar e-mail em ${formatCountdown(secondsLeft)}`
            : 'Reenviar e-mail de confirmação'}
      </button>
    </div>
  );
}

// 65 → "1:05"
function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
