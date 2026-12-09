/*
  Warnings:

  - The values [MATURED,WIDTHDRAWN] on the enum `SavingsStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `depositKobo` on the `SavingsGoal` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[reference]` on the table `Payment` will be added. If there are existing duplicate values, this will fail.
  - Changed the type of `targetKobo` on the `SavingsGoal` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "SavingsStatus_new" AS ENUM ('ACTIVE', 'TARGET_REACHED', 'COMPLETED', 'CANCELLED');
ALTER TABLE "public"."SavingsGoal" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "SavingsGoal" ALTER COLUMN "status" TYPE "SavingsStatus_new" USING ("status"::text::"SavingsStatus_new");
ALTER TYPE "SavingsStatus" RENAME TO "SavingsStatus_old";
ALTER TYPE "SavingsStatus_new" RENAME TO "SavingsStatus";
DROP TYPE "public"."SavingsStatus_old";
ALTER TABLE "SavingsGoal" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
COMMIT;

-- AlterTable
ALTER TABLE "Payout" ALTER COLUMN "heldKobo" SET DEFAULT 0;

-- AlterTable
ALTER TABLE "SavingsDeposit" ADD COLUMN     "dueSoonReminderSentAt" TIMESTAMP(3),
ADD COLUMN     "overdueNotifceSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SavingsGoal" DROP COLUMN "depositKobo",
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "targetReachedAt" TIMESTAMP(3),
DROP COLUMN "targetKobo",
ADD COLUMN     "targetKobo" INTEGER NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");
