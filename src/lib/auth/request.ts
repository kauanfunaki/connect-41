import { NextRequest } from "next/server";
import type { UserRole } from "@/generated/prisma/enums";
import type { AccessTokenPayload } from "./types";
import { comOsSetoresQueIncorporam } from "@/lib/setores/setorIncorporado";

export function getRequestUser(req: NextRequest): AccessTokenPayload {
  return {
    sub: req.headers.get("x-user-id")!,
    tenantId: req.headers.get("x-tenant-id")!,
    role: req.headers.get("x-user-role") as UserRole,
    // Quem é do DP 2 é também do DP (07/12/2026, MIG-1173), como em `getAuthContext`.
    sectors: comOsSetoresQueIncorporam(req.headers.get("x-user-sectors")?.split(",").filter(Boolean) ?? []),
  };
}

export function requireRole(user: AccessTokenPayload, ...roles: UserRole[]): boolean {
  return roles.includes(user.role);
}

export function requireSector(user: AccessTokenPayload, sectorCode: string): boolean {
  if (user.role === "SUPER_ADMIN" || user.role === "ADMIN" || user.role === "READONLY") {
    return true;
  }
  return user.sectors.includes(sectorCode);
}
