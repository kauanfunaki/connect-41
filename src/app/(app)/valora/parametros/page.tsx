import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { Card } from "@/components/ui/Card";
import { Accordion } from "@/components/ui/Accordion";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { FormParametros } from "@/components/valora/FormParametros";
import { acessoAoValora, configDoValora } from "@/lib/valora/servidor";
import { REGIMES, ROTULO_REGIME } from "@/lib/valora/motor";
import { num } from "@/lib/valora/formato";

export const dynamic = "force-dynamic";

const FREQUENCIA = { mensal: "Mensal", trimestral: "Trimestral", anual: "Anual", evento: "Por evento" } as const;

export default async function ParametrosDoValoraPage() {
  const acesso = await acessoAoValora();
  // Custo de equipe é confidencial: quem não administra o setor nem vê a tela.
  if (!acesso || !acesso.podeGerir) notFound();
  const { catalogo, parametros } = await configDoValora(acesso.tenantId);
  const campos = new Map(catalogo.campos.map((c) => [c.chave, c.rotulo]));

  return (
    <PageContainer>
      {/* A trilha "Valora › Parâmetros" no lugar do "← Propostas" (P04,
          15/10/2026): a tela tem pai fixo, e trilha e "Voltar" não vão juntos. */}
      <Breadcrumb items={[{ label: "Valora", href: "/valora" }, { label: "Parâmetros" }]} />
      <PageHeader
        title="Parâmetros do Valora"
      />
      <FormParametros setores={catalogo.setores} parametros={parametros} podeEditar={acesso.podeGerir} />

      <Card className="p-4 mt-6">
        <h2 className="text-card-title font-semibold text-fg mb-3">Catálogo de atividades</h2>
        {catalogo.setores.map((s) => {
          const atividades = catalogo.atividades.filter((a) => a.setor === s.codigo);
          const quandoEntra = (a: (typeof atividades)[number]) => (a.condicao ? (campos.get(a.condicao) ?? "Tem funcionários") : "Sempre");
          return (
            <Accordion
              key={s.codigo}
              className="border-t border-border-soft py-2"
              classeDoCabecalho="w-full text-ui font-medium text-fg"
              titulo={
                <>
                  {s.nome} <span className="text-fg-muted font-normal">· {atividades.length} atividades</span>
                </>
              }
            >
              {/* Casco padrão, com funil em frequência e em "quando entra" — as
                  duas colunas de valor repetido (30/09). A atividade fica
                  alinhada à esquerda: é texto corrido com o código na frente. */}
              <TabelaFiltravel
                linhas={atividades.map((a) => ({
                  id: a.id,
                  valores: { frequencia: FREQUENCIA[a.frequencia], quando: quandoEntra(a) },
                }))}
              >
                <TabelaPadrao className="mt-2">
                  <table className="w-full min-w-[820px]">
                    <thead>
                      <tr>
                        <th>Atividade</th>
                        <th>
                          <FiltroDaColuna rotulo="Frequência" chave="frequencia" />
                        </th>
                        <th>
                          <FiltroDaColuna rotulo="Quando entra" chave="quando" />
                        </th>
                        {REGIMES.map((r) => (
                          <th key={r} className={COLUNA_PELO_CONTEUDO}>
                            {ROTULO_REGIME[r]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {atividades.map((a) => (
                        <LinhaFiltravel key={a.id} id={a.id}>
                          <td>
                            <span className="block text-left">
                              <span className="text-fg-muted tabular-nums mr-2">{a.id}</span>
                              {a.nome}
                              {a.implantacao && <span className="text-fg-muted"> (implantação)</span>}
                              {a.avulso && <span className="text-fg-muted"> (avulso, por execução)</span>}
                            </span>
                          </td>
                          <td className="text-fg-secondary">{FREQUENCIA[a.frequencia]}</td>
                          <td className="text-fg-secondary">
                            {quandoEntra(a)}
                            {a.quantidade.tipo === "volume" && (
                              <span className="block text-micro text-fg-muted">
                                × {campos.get(a.quantidade.campo) ?? a.quantidade.campo}
                                {a.quantidade.fator !== undefined && ` × ${num(a.quantidade.fator, 2)}`}
                              </span>
                            )}
                          </td>
                          {REGIMES.map((r) => (
                            <td key={r} className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                              {a.tempoMin[r] ? `${num(a.tempoMin[r]!)} min` : "—"}
                            </td>
                          ))}
                        </LinhaFiltravel>
                      ))}
                    </tbody>
                  </table>
                </TabelaPadrao>
              </TabelaFiltravel>
            </Accordion>
          );
        })}
      </Card>
    </PageContainer>
  );
}
