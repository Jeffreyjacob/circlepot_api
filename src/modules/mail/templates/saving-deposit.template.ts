// savings-deposit.templates.ts
import { formatNaira } from "../../../common/utils/money";
import { wrap } from "./installment-dueSoon";
import { escapeHtml } from "./layout";

export function depositDueSoon(d: {
  name: string;
  goal: string;
  amountKobo: number;
  dueAt: string;
  url: string;
}) {
  const due = new Date(d.dueAt).toLocaleDateString("en-NG", {
    dateStyle: "full",
    timeZone: "Africa/Lagos",
  });
  const amount = formatNaira(d.amountKobo);

  return {
    subject: `Reminder: ${amount} savings deposit due ${due}`,
    html: wrap(
      "Your savings deposit is due soon",
      `<p>Hi ${escapeHtml(d.name)},</p>
       <p>Your deposit of <b>${amount}</b> towards <b>${escapeHtml(d.goal)}</b> is due on <b>${due}</b>.</p>
       <p>Staying on schedule keeps you on track to reach your target.</p>`,
      d.url,
      "Make deposit"
    ),
    text: `Hi ${d.name}, your deposit of ${amount} towards ${d.goal} is due on ${due}. Deposit here: ${d.url}`,
  };
}

export function depositOverdue(d: {
  name: string;
  goal: string;
  amountKobo: number;
  url: string;
}) {
  const amount = formatNaira(d.amountKobo);

  return {
    subject: `Your savings deposit for ${d.goal} is waiting`,
    html: wrap(
      "Your savings deposit is overdue",
      `<p>Hi ${escapeHtml(d.name)},</p>
       <p>Your deposit of <b>${amount}</b> towards <b>${escapeHtml(d.goal)}</b> has passed its due date.</p>
       <p>There is no penalty. You can deposit whenever you're ready, and your goal will pick up where you left off.</p>`,
      d.url,
      "Make deposit"
    ),
    text: `Hi ${d.name}, your deposit of ${amount} towards ${d.goal} is past its due date. No penalty. Deposit here: ${d.url}`,
  };
}
