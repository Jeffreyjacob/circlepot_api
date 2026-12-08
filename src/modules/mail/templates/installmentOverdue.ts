import { formatNaira } from "../../../common/utils/money";
import { escapeHtml } from "./layout";

const GREEN = "#16a34a";
const GREEN_BG = "#f0fdf4";

function wrap(title: string, body: string, url: string, button: string) {
  return `
  <div style="background:${GREEN_BG};padding:24px;font-family:Arial,sans-serif;">
    <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;">
      <h2 style="color:${GREEN};margin:0 0 16px;">${title}</h2>
      ${body}
      <p style="margin:24px 0;">
        <a href="${url}" style="background:${GREEN};color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block;">${button}</a>
      </p>
      <p style="color:#6b7280;font-size:12px;margin:0;">Circlepot: savings circles you can trust.</p>
    </div>
  </div>`;
}

export function installmentOverdue(d: {
  name: string;
  group: string;
  amountKobo: number;
  lateFeeKobo: number;
  url: string;
}) {
  const amount = formatNaira(d.amountKobo);
  const fee = formatNaira(d.lateFeeKobo);

  return {
    subject: `Overdue: your payment to ${d.group}`,
    html: wrap(
      "Your payment is overdue",
      `<p>Hi ${escapeHtml(d.name)},</p>
       <p>Your contribution of <b>${amount}</b> to <b>${escapeHtml(d.group)}</b> is now overdue.</p>
       <p>A late fee of <b>${fee}</b> has been added. It goes to the member waiting for this round's payout.</p>
       <p>Please pay as soon as you can so the circle isn't held up.</p>`,
      d.url,
      "Pay now"
    ),
    text: `Hi ${d.name}, your ${amount} contribution to ${d.group} is overdue. A late fee of ${fee} was added. Pay here: ${d.url}`,
  };
}
