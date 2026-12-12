export type MailJob =
  | { template: "verify-email"; to: string; name: string; url: string }
  | { template: "reset-password"; to: string; name: string; url: string }
  | { template: "password-changed"; to: string; name: string }
  | {
      template: "group-invite";
      to: string;
      inviterName: string;
      groupName: string;
      potKobo: number;
      seats: number;
      frequency: string;
      url: string;
    }
  | {
      template: "installment-dueSoon";
      to: string;
      name: string;
      group: string;
      amountKobo: number;
      dueAt: string;
      url: string;
    }
  | {
      template: "installment-overdue";
      to: string;
      name: string;
      group: string;
      amountKobo: number;
      lateFeeKobo: number;
      url: string;
    }
  | {
      template: "saving-deposit-dueSoon";
      to: string;
      name: string;
      goal: string;
      amountKobo: number;
      dueAt: string;
      url: string;
    }
  | {
      template: "saving-deposit-overdue";
      to: string;
      name: string;
      goal: string;
      amountKobo: number;
      url: string;
    };
