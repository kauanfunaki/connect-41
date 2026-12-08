import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { SectorChip } from "@/components/ui/SectorChip";
import { SetoresDaPessoa } from "@/components/ui/SetoresDaPessoa";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { temSetorDeOrigem } from "@/lib/auth/setorDeOrigem";
import { ROLE_LABELS } from "@/lib/roles";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import type { UserRole } from "@/generated/prisma/enums";

const COR_PADRAO = "#586577";

type Pessoa = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  originSectorCode: string | null;
  sectors: { sectorCode: string }[];
};

/**
 * Quem tem que papel e em que setores (6C-2, 02/12/2026). Só leitura: o
 * "Editar" abre o painel de Configurações › Usuários, dono da edição.
 */
export async function AbaDasPessoas({ ctx }: { ctx: AuthContext }) {
  const [pessoas, { labels, colors }] = await Promise.all([
    // Sem o usuário técnico "Integração" da API (FUN-1217).
    getPrisma().user.findMany({
      where: { tenantId: ctx.tenantId, technical: false },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      select: { id: true, name: true, email: true, role: true, active: true, originSectorCode: true, sectors: { select: { sectorCode: true } } },
    }),
    getSectorMaps(ctx.tenantId),
  ]);

  const chip = (code: string) => <SectorChip key={code} label={sectorLabel(labels, code)} color={colors[code] ?? COR_PADRAO} />;

  // Quem tem acesso a todos vê "Todos os setores", e não os setores marcados no
  // cadastro — pelo `SetoresDaPessoa`, o mesmo chip de Usuários e da Sua conta
  // (02/12/2026, melhoria-974; era um Selo só aqui).
  const setores = (p: Pessoa) => (
    <SetoresDaPessoa
      role={p.role}
      setores={p.sectors.map((s) => ({ code: s.sectorCode, label: sectorLabel(labels, s.sectorCode), color: colors[s.sectorCode] ?? COR_PADRAO }))}
      semCaixa
    />
  );

  const origem = (p: Pessoa) =>
    !temSetorDeOrigem(p.role) ? (
      <span className="text-fg-muted">—</span>
    ) : p.originSectorCode ? (
      chip(p.originSectorCode)
    ) : (
      <Selo tom="atencao">Sem setor de origem</Selo>
    );

  // Super Admin só se edita por outro Super Admin (a regra de Usuários).
  const editavel = (p: Pessoa) => !(p.role === "SUPER_ADMIN" && ctx.role !== "SUPER_ADMIN");
  const editar = (p: Pessoa) =>
    editavel(p) ? (
      <Button href={`/admin/usuarios?editar=${p.id}`} variant="ghost" size="sm" aria-label={`Editar ${p.name}`}>
        <Pencil size={14} aria-hidden /> Editar
      </Button>
    ) : null;

  const nome = (p: Pessoa) => (
    <span className="inline-flex flex-wrap items-center gap-2">
      {p.name}
      {!p.active && <Selo tom="neutro">Desativada</Selo>}
    </span>
  );

  return (
    <>
      <CartoesNoCelular>
        {pessoas.map((p) => (
          <Cartao key={p.id}>
            <TopoDoCartao nome={nome(p)} valor={<span className="text-ui font-medium">{ROLE_LABELS[p.role]}</span>} />
            <InfoDoCartao>{p.email}</InfoDoCartao>
            <div className="mt-2 flex flex-wrap gap-1.5">{setores(p)}</div>
            {temSetorDeOrigem(p.role) && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-ui">
                <span className="text-fg-secondary">Setor de origem</span>
                {origem(p)}
              </div>
            )}
            {editavel(p) && <PeDoCartao>{editar(p)}</PeDoCartao>}
          </Cartao>
        ))}
      </CartoesNoCelular>

      <TabelaNoDesktop padrao>
        <table className="w-full min-w-[820px]">
          <thead>
            <tr className="border-b border-border">
              <th className="px-4 py-3">Pessoa</th>
              <th className="px-4 py-3 text-center">Papel</th>
              <th className="px-4 py-3 text-center">Setores</th>
              <th className="px-4 py-3 text-center">Setor de origem</th>
              <th className="px-4 py-3">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pessoas.map((p) => (
              <tr key={p.id} className="border-b border-border">
                <td className="px-4 py-3">
                  <p className="text-fs-3 font-medium text-fg">{nome(p)}</p>
                  <p className="text-fs-1 text-fg-muted break-all">{p.email}</p>
                </td>
                <td className="px-4 py-3 text-center text-fs-3 text-fg">{ROLE_LABELS[p.role]}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap justify-center gap-1.5">{setores(p)}</div>
                </td>
                <td className="px-4 py-3 text-center">{origem(p)}</td>
                <td className="px-4 py-3 text-right">{editar(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
    </>
  );
}
