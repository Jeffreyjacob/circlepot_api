import { GroupStatus, InstallmentStatus, Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../infra/database/database.service";
import { CreateGroupDto } from "./dto/create-group.dto";
export declare class GroupService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    create(userId: string, dto: CreateGroupDto): Promise<{
        cycleAmountKobo: number;
        installmentsPerCycle: number;
        name: string;
        id: string;
        createdAt: Date;
        _count: {
            members: number;
        };
        potKobo: number;
        seats: number;
        frequency: import("../../generated/prisma/enums").Frequency;
        startDate: Date;
        endDate: Date;
        heldPercent: number;
        hostId: string;
        lateFreeKobo: number;
        status: GroupStatus;
    }>;
    listMine(userId: string, scope: "current" | "ended"): Prisma.PrismaPromise<{
        name: string;
        id: string;
        createdAt: Date;
        _count: {
            members: number;
        };
        potKobo: number;
        seats: number;
        frequency: import("../../generated/prisma/enums").Frequency;
        startDate: Date;
        endDate: Date;
        heldPercent: number;
        hostId: string;
        lateFreeKobo: number;
        status: GroupStatus;
    }[]>;
    getForMember(userId: string, groupId: string): Promise<{
        name: string;
        id: string;
        createdAt: Date;
        _count: {
            members: number;
        };
        potKobo: number;
        seats: number;
        frequency: import("../../generated/prisma/enums").Frequency;
        startDate: Date;
        endDate: Date;
        heldPercent: number;
        hostId: string;
        lateFreeKobo: number;
        status: GroupStatus;
        members: {
            user: {
                name: string;
                id: string;
            };
            id: string;
            payoutOrder: number | null;
        }[];
    }>;
    getMyInstallments(userId: string, groupId: string): Promise<{
        id: string;
        cycleNumber: number;
        sequence: number;
        dueAt: Date;
        status: InstallmentStatus;
        paidAt: Date | null;
        amountKobo: number;
        lateFeeKobo: number;
        amountDueKobo: number;
        payable: boolean;
        latestPayment: {
            createdAt: Date;
            status: import("../../generated/prisma/enums").PaymentStatus;
            reference: string;
        };
    }[]>;
    getBoard(userId: string, groupId: string): Promise<{
        potKobo: number;
        seats: number;
        cycles: {
            number: number;
            startsAt: Date;
            endsAt: Date;
            status: import("../../generated/prisma/enums").CycleStatus;
            recipient: {
                membershipId: string;
                name: string;
            } | null;
            targetKobo: number;
            collectedKobo: number;
            remainingKobo: number;
            members: {
                membershipId: string;
                name: string;
                installmentsPaid: number;
                installmentsTotal: number;
                paidKobo: number;
                owedKobo: number;
                state: string;
            }[];
        }[];
    }>;
}
