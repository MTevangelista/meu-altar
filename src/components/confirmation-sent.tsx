import { ResendConfirmation } from '@/components/resend-confirmation';
import { SuccessAlert } from '@/components/ui';

// Depois de criar a conta: avisa do e-mail de confirmação e deixa pedir outro.
export function ConfirmationSent({ email, next }: { email: string; next: string }) {
  return (
    <div className="flex flex-col gap-3">
      <SuccessAlert>
        <p className="font-semibold">Falta só confirmar o e-mail.</p>
        <p className="mt-1">
          Enviamos um link para <strong className="break-all">{email}</strong>. Abra o link neste mesmo navegador para
          continuar.
        </p>
      </SuccessAlert>
      <p className="text-[13px] leading-relaxed text-muted">
        Não chegou? Veja a caixa de spam. Se você já tinha conta com este e-mail, entre com a sua senha.
      </p>
      <ResendConfirmation email={email} next={next} justSent />
    </div>
  );
}
