import 'server-only';

type Email = { to: string; subject: string; html: string; text: string };

// Envia e-mail pelo Resend (RNF-06). Sem RESEND_API_KEY e EMAIL_FROM configurados, não envia
// e devolve false: a tela mostra o link para copiar e mandar por WhatsApp.
export async function sendEmail(email: Email): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return false;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
    });
    if (!response.ok) {
      console.error('Falha ao enviar e-mail', response.status, await response.text());
    }
    return response.ok;
  } catch (error) {
    console.error('Falha ao enviar e-mail', error);
    return false;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function invitationEmail({
  to,
  inviterName,
  description,
  link,
}: {
  to: string;
  inviterName: string;
  description: string;
  link: string;
}): Email {
  const intro = `${inviterName} convidou você para ${description} no Meu Altar.`;
  return {
    to,
    subject: 'Convite para o Meu Altar',
    text: `${intro}\n\nPara aceitar, abra o link (válido por 7 dias):\n${link}\n\nSe você não esperava este convite, ignore este e-mail.`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1e1a16;max-width:480px">
  <p style="font-size:12px;font-weight:700;letter-spacing:.08em;color:#8a3b12;text-transform:uppercase">Meu Altar</p>
  <p>${escapeHtml(intro)}</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;background:#8a3b12;color:#fff;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:12px">Aceitar convite</a></p>
  <p style="font-size:13px;color:#6b6259">O link vale por 7 dias e só funciona com o e-mail ${escapeHtml(to)}. Se você não esperava este convite, ignore este e-mail.</p>
</div>`,
  };
}
