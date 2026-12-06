import { UserService } from "./user.service";
export declare class UsersController {
    private readonly users;
    constructor(users: UserService);
    me(user: {
        id: string;
    }): Promise<{
        name: string;
        id: string;
        email: string;
        createdAt: Date;
        emailVerifiedAt: Date | null;
    }>;
}
