import { GroupService } from "./group.service";
import { CreateGroupDto } from "./dto/create-group.dto";
import { ListGroupsQueryDto } from "./dto/list-group.query.dto";
import { InviteMemberDto } from "./dto/invite-member.dto";
import { InviteService } from "./invite.service";
import { SetOrderDto } from "./dto/set-order.dto";
import { GroupLifeCycleService } from "./group-lifecycle.service";
export declare class GroupController {
    private readonly groupService;
    private readonly inviteService;
    private readonly lifeCycleService;
    constructor(groupService: GroupService, inviteService: InviteService, lifeCycleService: GroupLifeCycleService);
    create(user: {
        id: string;
    }, dto: CreateGroupDto): Promise<{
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
        status: import("../../generated/prisma/enums").GroupStatus;
    }>;
    listMine(user: {
        id: string;
    }, query: ListGroupsQueryDto): import("../../generated/prisma/internal/prismaNamespace").PrismaPromise<{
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
        status: import("../../generated/prisma/enums").GroupStatus;
    }[]>;
    getForMember(user: {
        id: string;
    }, id: string): Promise<{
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
        status: import("../../generated/prisma/enums").GroupStatus;
        members: {
            user: {
                name: string;
                id: string;
            };
            id: string;
            payoutOrder: number | null;
        }[];
    }>;
    createInvite(user: {
        id: string;
    }, id: string, dto: InviteMemberDto): Promise<{
        id: string;
        email: string;
        expiresAt: Date;
    }>;
    listForHost(user: {
        id: string;
    }, id: string): Promise<{
        id: string;
        email: string;
        expiresAt: Date;
        createdAt: Date;
        acceptedAt: Date | null;
        declinedAt: Date | null;
    }[]>;
    board(user: {
        id: string;
    }, id: string): Promise<{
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
    myInstallments(user: {
        id: string;
    }, id: string): Promise<{
        id: string;
        cycleNumber: number;
        sequence: number;
        dueAt: Date;
        status: import("../../generated/prisma/enums").InstallmentStatus;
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
    setOrder(user: {
        id: string;
    }, id: string, dto: SetOrderDto): Promise<{
        lockedPositions: number;
        order: string[];
    } | undefined>;
    start(user: {
        id: string;
    }, id: string): Promise<{
        status: "ACTIVE";
        cycle: number;
        installments: number;
    }>;
    cancel(user: {
        id: string;
    }, id: string): Promise<{
        status: "CANCELLED";
    }>;
}
