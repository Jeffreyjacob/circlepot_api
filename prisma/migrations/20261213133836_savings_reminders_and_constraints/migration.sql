/*
  Warnings:

  - You are about to drop the column `overdueNotifceSentAt` on the `SavingsDeposit` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "SavingsDeposit" DROP COLUMN "overdueNotifceSentAt",
ADD COLUMN     "overdueNoticeSentAt" TIMESTAMP(3);

-- A payment belongs to exactly one thing: a circle installment or a savings deposit
ALTER TABLE "Payment" ADD CONSTRAINT payment_one_target
  CHECK (num_nonnulls("installmentId", "savingsDepositId") = 1);

-- A ledger entry belongs to exactly one thing: a group or a savings goal
ALTER TABLE "LedgerEntry" ADD CONSTRAINT ledger_one_scope
  CHECK (num_nonnulls("groupId", "savingsGoalId") = 1);

-- A payout is either a circle payout (cycle + member) or a savings payout (goal)
ALTER TABLE "Payout" ADD CONSTRAINT payout_one_kind
  CHECK (
    ("savingsGoalId" IS NULL AND "cycleId" IS NOT NULL AND "membershipId" IS NOT NULL)
    OR
    ("savingsGoalId" IS NOT NULL AND "cycleId" IS NULL AND "membershipId" IS NULL)
  );
