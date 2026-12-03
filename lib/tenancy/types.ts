export const ROLES = ["OWNER", "ADMIN", "STAFF"] as const;

export type Role = (typeof ROLES)[number];

export type TenantContext = {
  tenantId: string;
  userId: string;
  role: Role;
};

const roleRank: Record<Role, number> = {
  OWNER: 3,
  ADMIN: 2,
  STAFF: 1,
};

export function hasRole(role: Role, minimum: Role): boolean {
  return roleRank[role] >= roleRank[minimum];
}
