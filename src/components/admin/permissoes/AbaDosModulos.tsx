import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { SectorChip } from "@/components/ui/SectorChip";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { getPrisma } from "@/lib/prisma";
import { getEnabledModuleCodes } from "@/lib/modules";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { configDoHelpdesk } from "@/lib/chamados/contexto";
import { configDoAtendimento } from "@/lib/atendimento/contexto";
import { audienciaDoChat } from "@/lib/ia/chat/agentes";
import { formatarNumero } from "@/lib/format";

const COR_PADRAO = "#586577";

const plural = (n: number, um: string, varios: string) => `${formatarNumero(n, 0)} ${n === 1 ? um : varios}`;

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1.5 py-2 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-center sm:gap-3">
      <span className="text-fs-2 text-fg-secondary">{rotulo}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

function Mudar({ href, onde }: { href: string; onde: string }) {
  return (
    <div className="pt-2">
      <Button href={href} variant="secondary" size="sm">
        Mudar em {onde} <ArrowRight size={14} aria-hidden />
      </Button>
    </div>
  );
}

/**
 * O que é configuração do escritório em cada módulo, só leitura, com o link
 * para a tela que muda (6C-2, 02/12/2026). Embaixo, os registros que restringem
 * quem vê. Só os módulos ligados.
 */
export async function AbaDosModulos({ tenantId }: { tenantId: string }) {
  const prisma = getPrisma();
  const [ligados, maps] = await Promise.all([getEnabledModuleCodes(tenantId), getSectorMaps(tenantId)]);
  const chip = (code: string) => <SectorChip key={code} label={sectorLabel(maps.labels, code)} color={maps.colors[code] ?? COR_PADRAO} />;

  const [chamados, atendimento, audiencia] = await Promise.all([
    ligados.has("helpdesk") ? configDoHelpdesk(tenantId) : null,
    ligados.has("atendimento") ? configDoAtendimento(tenantId) : null,
    audienciaDoChat(tenantId),
  ]);

  // Quem vê tudo no Atendimento: pessoas pelo nome, setores pelo chip.
  const veemTudo = atendimento?.enabled ? (atendimento.veemTudo ?? []) : [];
  const idsDePessoas = veemTudo.filter((q) => q.tipo === "PESSOA").map((q) => q.id);
  const nomes = idsDePessoas.length
    ? new Map(
        (await prisma.user.findMany({ where: { tenantId, id: { in: idsDePessoas } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]),
      )
    : new Map<string, string>();

  // Onde há restrição em registro. Cada contagem só com o módulo ligado.
  const [vagas, senhas, espacos, pastas] = await Promise.all([
    ligados.has("recrutamento_vagas") ? prisma.vaga.count({ where: { tenantId, restrictedToRecruiters: true } }) : null,
    ligados.has("bpo_senhas")
      ? prisma.bpoCredentialRestriction.groupBy({ by: ["credentialId"], where: { tenantId } }).then((g) => g.length)
      : null,
    prisma.space.groupBy({ by: ["defaultPermission"], where: { tenantId, defaultPermission: { not: "TOTAL" } }, _count: { _all: true } }),
    ligados.has("arquivos") ? prisma.driveFolder.count({ where: { tenantId, sectorCode: { not: null }, deletedAt: null } }) : null,
  ]);
  const totalDeEspacos = espacos.reduce((n, g) => n + g._count._all, 0);
  const ROTULO_DA_PERMISSAO: Record<string, string> = { EDITAR: "Editar", COMENTAR: "Comentário", EXIBIR: "Apenas exibição" };
  const detalheDosEspacos = espacos
    .map((g) => `${formatarNumero(g._count._all, 0)} ${ROTULO_DA_PERMISSAO[g.defaultPermission] ?? g.defaultPermission}`)
    .join(" · ");

  const restricoes: { chave: string; rotulo: string; contagem: string; detalhe?: string; href: string }[] = [
    ...(vagas !== null ? [{ chave: "vagas", rotulo: "Vagas restritas a recrutadores", contagem: plural(vagas, "vaga", "vagas"), href: "/vagas" }] : []),
    ...(senhas !== null ? [{ chave: "senhas", rotulo: "Senhas com restrição", contagem: plural(senhas, "senha", "senhas"), href: "/senhas" }] : []),
    {
      chave: "espacos",
      rotulo: "Espaços abaixo de Edição total",
      contagem: plural(totalDeEspacos, "espaço", "espaços"),
      detalhe: detalheDosEspacos || undefined,
      href: "/kanban",
    },
    ...(pastas !== null
      ? [{ chave: "pastas", rotulo: "Pastas do Drive restritas a um setor", contagem: plural(pastas, "pasta", "pastas"), href: "/arquivos" }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <section aria-labelledby="config-dos-modulos" className="space-y-2">
        <h2 id="config-dos-modulos" className="text-section font-semibold text-fg">
          Configuração dos módulos
        </h2>

        {chamados && (
          <BlocoRecolhivel
            titulo="Chamados"
            className="bg-surface"
            resumo={chamados.enabled ? plural(chamados.sectorCodes.length, "setor administra", "setores administram") : "Indisponível"}
          >
            <Linha rotulo="Setores que administram">
              {chamados.sectorCodes.length ? chamados.sectorCodes.map(chip) : <span className="text-fg-muted">—</span>}
            </Linha>
            <Mudar href="/chamados/configuracoes?aba=setores" onde="Chamados" />
          </BlocoRecolhivel>
        )}

        {atendimento && (
          <BlocoRecolhivel
            titulo="Atendimento"
            className="bg-surface"
            resumo={
              atendimento.enabled
                ? `Triagem: ${sectorLabel(maps.labels, atendimento.triagem)} · ${plural(veemTudo.length, "vê tudo", "veem tudo")}`
                : "Indisponível"
            }
          >
            <Linha rotulo="Setor da triagem">{atendimento.triagem ? chip(atendimento.triagem) : <span className="text-fg-muted">—</span>}</Linha>
            <Linha rotulo="Quem vê tudo">
              {veemTudo.length === 0 ? (
                <span className="text-fg-muted">—</span>
              ) : (
                veemTudo.map((q) =>
                  q.tipo === "SETOR" ? (
                    chip(q.id)
                  ) : (
                    <Selo key={`p:${q.id}`} tom="neutro">
                      {nomes.get(q.id) ?? "Pessoa removida"}
                    </Selo>
                  ),
                )
              )}
            </Linha>
            <Mudar href="/atendimento/configuracoes?aba=equipe" onde="Atendimento" />
          </BlocoRecolhivel>
        )}

        <BlocoRecolhivel
          titulo="Inteligência artificial"
          className="bg-surface"
          resumo={audiencia === "TODOS" ? "Chat para todos" : audiencia ? "Chat no piloto" : "Indisponível"}
        >
          <Linha rotulo="Quem usa o chat">
            <span className="text-fs-3 text-fg">
              {audiencia === "TODOS"
                ? "Todos os usuários"
                : audiencia
                  ? "Coordenadores, administradores e a Diretoria"
                  : "—"}
            </span>
          </Linha>
          <Mudar href="/admin/ia?aba=publico" onde="Inteligência artificial" />
        </BlocoRecolhivel>
      </section>

      <section aria-labelledby="restricoes-em-registros" className="space-y-2">
        <h2 id="restricoes-em-registros" className="text-section font-semibold text-fg">
          Restrições em registros
        </h2>
        <Card className="divide-y divide-border">
          {restricoes.map((r) => (
            <div key={r.chave} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
              <div className="min-w-0">
                <p className="text-fs-3 font-medium text-fg">{r.rotulo}</p>
                {r.detalhe && <p className="text-fs-1 text-fg-muted tabular-nums">{r.detalhe}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="text-fs-3 tabular-nums text-fg-secondary">{r.contagem}</span>
                <Button href={r.href} variant="ghost" size="sm">
                  Abrir <ArrowRight size={14} aria-hidden />
                </Button>
              </div>
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}
