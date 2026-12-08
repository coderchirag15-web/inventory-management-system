export async function sendArrivalAlerts(payload: {
  title: string;
  message: string;
}) {
  const resendKey = process.env.RESEND_API_KEY;
  const ownerEmail = process.env.OWNER_ALERT_EMAIL;
  const fromEmail = process.env.ALERT_FROM_EMAIL || 'alerts@amrinkhanpret.com';

  if (resendKey && ownerEmail) {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [ownerEmail],
        subject: payload.title,
        text: payload.message,
      }),
    }).catch(() => {
      // Non-blocking alert delivery
    });
  }

  const webhookUrl = process.env.WHATSAPP_ALERT_WEBHOOK_URL;
  if (webhookUrl) {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {
      // Non-blocking webhook delivery
    });
  }
}