import Link from "next/link";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Selo } from "@/components/ui/Selo";
import { getPrisma } from "@/lib/prisma";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

/**
 * Os Super Admins e os escritórios a que cada um tem acesso (6C-2,
 * 02/12/2026). Só para o Super Admin. O escritório titular (`User.tenantId`)
 * vem primeiro; os outros são os de `UserTenantAccess`. Quem concede e tira é
 * a tela de cada workspace.
 */
export async function AbaDoSuperAdmin() {
  const superAdmins = await getPrisma().user.findMany({
    where: { role: "SUPER_ADMIN" },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      active: true,
      tenant: { select: { id: true, name: true } },
      tenantAccess: { select: { tenant: { select: { id: true, name: true } } }, orderBy: { tenant: { name: "asc" } } },
    },
  });

  if (superAdmins.length === 0) return <VazioDeSecao>Nenhum Super Admin.</VazioDeSecao>;

  return (
    <div className="space-y-2">
      {superAdmins.map((u) => {
        const escritorios = [
          { ...u.tenant, titular: true },
          ...u.tenantAccess.map((a) => ({ ...a.tenant, titular: false })).filter((t) => t.id !== u.tenant.id),
        ];
        return (
          <BlocoRecolhivel
            key={u.id}
            className="bg-surface"
            titulo={
              <span className="inline-flex flex-wrap items-center gap-2">
                {u.name}
                <span className="font-normal text-fg-muted">{u.email}</span>
                {!u.active && <Selo tom="neutro">Desativada</Selo>}
              </span>
            }
            resumo={`${escritorios.length} ${escritorios.length === 1 ? "escritório" : "escritórios"}`}
          >
            <ul className="divide-y divide-border">
              {escritorios.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/admin/workspaces/${t.id}`} className="text-fs-3 font-medium text-fg hover:text-brand transition-colors">
                    {t.name}
                  </Link>
                  {t.titular && <Selo tom="marca">Titular</Selo>}
                </li>
              ))}
            </ul>
          </BlocoRecolhivel>
        );
      })}
    </div>
  );
}
