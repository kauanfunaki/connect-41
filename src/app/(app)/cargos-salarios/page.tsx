import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { IdCard, AlertTriangle } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { Selo } from "@/components/ui/Selo";
// O nível (júnior, pleno, sênior) é categoria do cargo: `Badge`. O "degrau
// invertido" é um alerta sobre o cargo: `Selo` (escolha 2A do Kauan, 08/10/2026).
import { Badge } from "@/components/ui/Badge";
import { formatarReais } from "@/lib/format";
import {
  agruparPorFamilia,
  detectarDivergenciasNome,
  SENIORITY_LABEL,
  type CargoLike,
} from "@/lib/cargoMatriz";

// Bloco 4 do levantamento de RH/DP ("Implantação de Cargos e Salários") —
// setor Gestão (decisão do usuário, 2026-07-10). Cargo já existe como model
// escopado por empresa (src/app/(app)/empresas/[id]/cargos); esta tela é a
// visão cross-empresa pedida no levantamento, sem duplicar o CRUD.
//
// Era uma lista plana paginada; virou matriz agrupada por família + trilha de
// senioridade, que é o que o escopo chama de "organização por família, área ou
// hierarquia" e "matriz simples de cargos e salários". Sem paginação de
// propósito: a matriz só faz sentido inteira (é o retrato da estrutura).
/** O "Filtros" só na família comprida (17/12/2026, MEL-1404): repetido em cada tabela de uma linha, era um botão por família na tela. */
const COMPRIDA = 8;
function TabelaFiltravelSeComprida({ linhas, children }: React.ComponentProps<typeof TabelaFiltravel>) {
  return linhas.length > COMPRIDA ? <TabelaFiltravel linhas={linhas}>{children}</TabelaFiltravel> : <>{children}</>;
}

export default async function CargosSalariosPage() {
  const { ctx } = await abrirTelaDoModulo("gestao_cargos_salarios");
  const prisma = getPrisma();
  const canViewSalary = await canViewSensitiveField(ctx, "SALARIO");

  const cargos = await prisma.cargo.findMany({
    where: { tenantId: ctx.tenantId, active: true },
    orderBy: [{ family: "asc" }, { name: "asc" }],
    include: {
      company: { select: { id: true, name: true } },
      _count: { select: { people: true } },
    },
  });

  const rows: CargoLike[] = cargos.map((c) => ({
    id: c.id,
    name: c.name,
    family: c.family,
    seniority: c.seniority,
    area: c.area,
    companyName: c.company.name,
    peopleCount: c._count.people,
    salaryRangeMin: c.salaryRangeMin != null ? Number(c.salaryRangeMin) : null,
    salaryRangeMid: c.salaryRangeMid != null ? Number(c.salaryRangeMid) : null,
    salaryRangeMax: c.salaryRangeMax != null ? Number(c.salaryRangeMax) : null,
  }));

  const grupos = agruparPorFamilia(rows);
  const divergencias = detectarDivergenciasNome(cargos.map((c) => ({ name: c.name, companyName: c.company.name })));
  const totalDegraus = grupos.reduce((sum, g) => sum + g.degrausInvertidos.length, 0);
  const semClassificacao = rows.filter((r) => !r.family || !r.seniority).length;

  const companyIdByCargo = new Map(cargos.map((c) => [c.id, c.company.id]));

  return (
    <PageContainer>
      <PageHeader
        title="Cargos e salários"
        subtitle={
          <>
            {rows.length} cargo{rows.length !== 1 ? "s" : ""} em {grupos.length} família
            {grupos.length !== 1 ? "s" : ""}
          </>
        }
      />

      {/* Achados estruturais primeiro: é o que a implantação precisa corrigir.
          No `Aviso` de atenção (15/10/2026): era um cartão de borda âmbar
          montado à mão. O texto dos itens fica em `fg-secondary`, como estava —
          o âmbar como cor de texto longo fica abaixo do contraste AA. */}
      {(totalDegraus > 0 || divergencias.length > 0 || semClassificacao > 0) && (
        <Aviso tom="atencao" icone={<AlertTriangle />} className="mb-4">
          <h2 className="font-semibold mb-1.5">Pontos de atenção da estrutura</h2>
          <ul className="space-y-1.5">
            {totalDegraus > 0 && canViewSalary && (
              <li className="text-ui text-fg-secondary">
                <strong className="text-fg">{totalDegraus} degrau(s) invertido(s)</strong> — nível mais alto com faixa
                inicial menor que a do nível anterior na mesma família (detalhado abaixo).
              </li>
            )}
            {divergencias.length > 0 && (
              <li className="text-ui text-fg-secondary">
                <strong className="text-fg">{divergencias.length} nome(s) com grafia divergente</strong> — mesmo cargo
                escrito de formas diferentes:{" "}
                {divergencias
                  .slice(0, 3)
                  .map((d) => d.variantes.map((v) => `"${v.nome}"`).join(" / "))
                  .join("; ")}
                {divergencias.length > 3 && "…"}
              </li>
            )}
            {semClassificacao > 0 && (
              <li className="text-ui text-fg-secondary">
                <strong className="text-fg">{semClassificacao} cargo(s) sem família ou nível</strong> — classifique na
                ficha do cargo para entrarem na trilha.
              </li>
            )}
          </ul>
        </Aviso>
      )}

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IdCard />}
            title="Nenhum cargo cadastrado ainda"
            description="Cadastre cargos na ficha de cada empresa."
          />
        </Card>
      ) : (
        // Cada família é uma tabela no casco padrão, com o seu próprio funil
        // (30/09): era um card com a tabela solta dentro e o nível fixo na
        // rolagem. O funil fica por família — um filtro único para a matriz
        // inteira deixaria famílias vazias na tela, com o cabeçalho de pé.
        <div className="space-y-6">
          {grupos.map((g) => {
            const invertidoIds = new Set(g.degrausInvertidos.map((d) => d.cargo.id));
            return (
              <section key={g.family}>
                <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
                  <h2 className="text-section font-semibold text-fg">{g.label}</h2>
                  <span className="text-fs-2 text-fg-muted">
                    {g.cargos.length} cargo{g.cargos.length !== 1 ? "s" : ""} · {g.totalPessoas} colaborador
                    {g.totalPessoas !== 1 ? "es" : ""}
                  </span>
                </div>

                {/* No celular, um cartão por cargo em vez da tabela de 760px com
                    rolagem lateral (auditoria DRG-31, 07/10/2026). */}
                <CartoesNoCelular>
                  {g.cargos.map((c) => (
                    <Cartao key={c.id}>
                      <TopoDoCartao
                        nome={
                          <Link
                            href={`/empresas/${companyIdByCargo.get(c.id)}/cargos/${c.id}/editar`}
                            className="text-fg hover:text-brand transition-colors"
                          >
                            {c.name}
                          </Link>
                        }
                        valor={`${c.peopleCount} pessoa${c.peopleCount !== 1 ? "s" : ""}`}
                      />
                      <InfoDoCartao>{[c.companyName, c.area].filter(Boolean).join(" · ")}</InfoDoCartao>
                      {canViewSalary && (
                        <InfoDoCartao className="tabular-nums">
                          {formatarReais(c.salaryRangeMin)} – {formatarReais(c.salaryRangeMax)}
                        </InfoDoCartao>
                      )}
                      {(c.seniority || (invertidoIds.has(c.id) && canViewSalary)) && (
                        <PeDoCartao>
                          {c.seniority && (
                            <Badge variant="info">{SENIORITY_LABEL[c.seniority]}</Badge>
                          )}
                          {invertidoIds.has(c.id) && canViewSalary && (
                            <Selo tom="atencao">Degrau invertido</Selo>
                          )}
                        </PeDoCartao>
                      )}
                    </Cartao>
                  ))}
                </CartoesNoCelular>

                <TabelaFiltravelSeComprida
                  linhas={g.cargos.map((c) => ({
                    id: c.id,
                    valores: {
                      nivel: c.seniority ? SENIORITY_LABEL[c.seniority] : "",
                      empresa: c.companyName,
                      area: c.area ?? "",
                    },
                  }))}
                >
                  {/* Largura fixa por coluna, igual em todas as famílias: na
                      largura automática, Nível, Cargo e Empresa mudavam de
                      posição de um bloco para o outro (DRG-32, 07/10/2026).
                      Pente fino de 05/12/2026 (BUG-1077): a Empresa ganhou
                      largura e fica numa linha (com a dica), a Área e a Faixa
                      cederam, e a largura mínima é a soma das colunas — em
                      768px a tabela rola por dentro em vez de cortar Pessoas. */}
                  <TabelaNoDesktop padrao>
                    <table className={`w-full table-fixed ${canViewSalary ? "min-w-224" : "min-w-180"}`}>
                      <colgroup>
                        <col className="w-32" />
                        <col />
                        <col className="w-60" />
                        <col className="w-32" />
                        <col className="w-24" />
                        {canViewSalary && <col className="w-52" />}
                      </colgroup>
                      <thead>
                        <tr>
                          <th scope="col" className="px-4 py-3">
                            <FiltroDaColuna rotulo="Nível" chave="nivel" />
                          </th>
                          <th scope="col" className="px-4 py-3">Cargo</th>
                          <th scope="col" className="px-4 py-3">
                            <FiltroDaColuna rotulo="Empresa" chave="empresa" />
                          </th>
                          <th scope="col" className="px-4 py-3">
                            <FiltroDaColuna rotulo="Área" chave="area" align={canViewSalary ? "left" : "right"} />
                          </th>
                          <th scope="col" className="px-4 py-3">Pessoas</th>
                          {canViewSalary && <th scope="col" className="px-4 py-3">Faixa salarial</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {g.cargos.map((c) => (
                          <LinhaFiltravel key={c.id} id={c.id} className="border-b border-border">
                            <td className="px-4 py-3">
                              {c.seniority ? (
                                <Badge variant="info">{SENIORITY_LABEL[c.seniority]}</Badge>
                              ) : (
                                <span className="text-fs-2 text-fg-muted">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-fg font-semibold">
                              <Link
                                href={`/empresas/${companyIdByCargo.get(c.id)}/cargos/${c.id}/editar`}
                                className="hover:text-brand transition-colors"
                              >
                                {c.name}
                              </Link>
                              {invertidoIds.has(c.id) && canViewSalary && (
                                <span className="ml-2 inline-flex">
                                  <Selo tom="atencao">Degrau invertido</Selo>
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-fg-muted">
                              <TextoDaCelula largura="max-w-full" title={c.companyName}>{c.companyName}</TextoDaCelula>
                            </td>
                            <td className="px-4 py-3 text-fg-muted">
                              <TextoDaCelula largura="max-w-full" title={c.area ?? undefined}>{c.area ?? "—"}</TextoDaCelula>
                            </td>
                            <td className="px-4 py-3 text-fg-muted tnum">{c.peopleCount}</td>
                            {canViewSalary && (
                              <td className="px-4 py-3 text-fg-muted tnum whitespace-nowrap">
                                {formatarReais(c.salaryRangeMin)} – {formatarReais(c.salaryRangeMax)}
                              </td>
                            )}
                          </LinhaFiltravel>
                        ))}
                      </tbody>
                    </table>
                  </TabelaNoDesktop>
                </TabelaFiltravelSeComprida>
              </section>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
