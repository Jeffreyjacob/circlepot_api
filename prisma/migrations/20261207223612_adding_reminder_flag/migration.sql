-- AlterTable
ALTER TABLE "Installment" ADD COLUMN     "dueSoonReminderSentAt" TIMESTAMP(3),
ADD COLUMN     "overdueNoticeSentAt" TIMESTAMP(3);
