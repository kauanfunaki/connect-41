import Link from "next/link";
import { FileSpreadsheet, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { CampoMes } from "@/components/ui/CampoMes";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { Secao, TD, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { getPrisma } from "@/lib/prisma";
import { abrirTelaDeEmpresaDoDp2, brl, mesAtual, nomeDaCompetencia, NOME_DA_SITUACAO, NOME_DO_TIPO_DE_COMPETENCIA, TOM_DA_SITUACAO } from "@/lib/dp2/tela";
import type { TotaisDaCompetencia } from "@/lib/dp2/servidor";
import { abrirCompetenciaAction } from "@/app/(app)/dp2/actions";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";

/**
 * As competências do DP 2 da empresa em foco (11/11/2026): a folha de cada mês
 * e as parcelas do 13º, da mais nova para a mais antiga, e o "Abrir
 * competência". Serve a duas telas: Competência do mês (todas) e 13º salário
 * (só as parcelas), cada uma com o seu módulo.
 */
export async function TelaDeCompetencias({ modulo, empresaPedida, soDecimo }: { modulo: string; empresaPedida?: string; soDecimo: boolean }) {
  const tela = await abrirTelaDeEmpresaDoDp2(modulo, empresaPedida);

  // Os subtítulos fixos (os prazos das parcelas do 13º e os passos da folha)
  // foram para o artigo do DP 2 (17/11/2026, melhoria-707).
  const cabecalho = <PageHeader title={soDecimo ? "13º salário" : "Competência do mês"} />;
  if (!tela.empresa) {
    return (
      <PageContainer>
        {cabecalho}
        <FiltroDaEmpresa foco={tela.foco} />
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} porQue="A folha é calculada por empresa." /> : <EmptyState icon={<FileSpreadsheet />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }

  const competencias = await getPrisma().dp2Competencia.findMany({
    where: { tenantId: tela.tenantId, companyId: tela.empresa.id, ...(soDecimo ? { tipo: { in: ["DECIMO_1", "DECIMO_2"] } } : {}) },
    orderBy: [{ ano: "desc" }, { mes: "desc" }, { tipo: "asc" }],
    take: 36,
  });
  // O líquido da folha mostra o salário: restrito como na competência (regra em
  // src/lib/dp2/salarioRestrito.ts; o "Ver salário" do "Também em…" é desta tela).
  const restrito = await salarioRestrito(tela.ctx, modulo, tela.setores, tela.empresa.id);

  return (
    <PageContainer>
      {cabecalho}
      <FiltroDaEmpresa foco={tela.foco} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Secao titulo={`Competências de ${tela.empresa.nome}`}>
          {competencias.length === 0 ? (
            <VazioDeSecao>Nenhuma competência ainda. Abra a primeira ao lado.</VazioDeSecao>
          ) : (
            <TabelaPadrao>
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr>
                    <th className={TH}>Mês</th>
                    <th className={TH}>Tipo</th>
                    <th className={TH}>Situação</th>
                    <th className={TH_NUM}>Pessoas</th>
                    <th className={TH_NUM}>Líquido</th>
                  </tr>
                </thead>
                <tbody>
                  {competencias.map((c) => {
                    const t = (c.totais ?? null) as TotaisDaCompetencia | null;
                    return (
                      <tr key={c.id} className={TR}>
                        <td className={TD}>
                          <Link href={`/dp2/competencia/${c.id}`} className="text-brand hover:underline font-medium">
                            {nomeDaCompetencia(c.ano, c.mes)}
                          </Link>
                        </td>
                        <td className={TD}>{NOME_DO_TIPO_DE_COMPETENCIA[c.tipo] ?? c.tipo}</td>
                        <td className={TD}>
                          <Selo tom={TOM_DA_SITUACAO[c.situacao] ?? "neutro"}>{NOME_DA_SITUACAO[c.situacao] ?? c.situacao}</Selo>
                        </td>
                        <td className={TD_NUM}>{t?.pessoas ?? "—"}</td>
                        <td className={TD_NUM}>{restrito ? <span className="text-fg-muted">Restrito</span> : t ? brl(t.liquido) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </Secao>

        {tela.podeAgir && (
          <Secao titulo="Abrir competência">
            <FormularioDoDp2 acao={abrirCompetenciaAction} rotulo="Abrir competência" rotuloEnviando="Abrindo…" icone={<Plus size={14} aria-hidden="true" />}>
              <input type="hidden" name="companyId" value={tela.empresa.id} />
              <div className="flex flex-col gap-4">
                <CampoForm label="Mês" htmlFor="competencia">
                  <CampoMes id="competencia" name="competencia" defaultValue={mesAtual()} required />
                </CampoForm>
                <CampoForm label="Tipo" htmlFor="tipo">
                  <Select id="tipo" name="tipo" defaultValue={soDecimo ? "DECIMO_1" : "MENSAL"}>
                    <option value="MENSAL">Folha mensal</option>
                    <option value="DECIMO_1">13º — 1ª parcela</option>
                    <option value="DECIMO_2">13º — 2ª parcela (dezembro)</option>
                  </Select>
                </CampoForm>
              </div>
            </FormularioDoDp2>
          </Secao>
        )}
      </div>
    </PageContainer>
  );
}
