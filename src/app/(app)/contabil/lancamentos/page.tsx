import { BookText, Download, FileSpreadsheet, ListTree, Lock, NotebookPen, Rows3 } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { canManageSector, podeExcluir } from "@/lib/auth/papeis";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Button } from "@/components/ui/Button";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { TabelaPadrao, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FiltroDePeriodo } from "@/components/financeiro/FiltroDePeriodo";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { competenciaDoInstante, competenciaValida, rotuloDaCompetencia } from "@/lib/financeiro/periodo";
import { formatInstantDateTime } from "@/lib/format";
import { empresaContabilVisivel } from "@/lib/contabil/servidor";
import { cadastrosDoRazao, exportacaoDoMes, lotesDoMes, planoDaEmpresa, resumoDoReferencial } from "@/lib/contabil/razao/servidor";
import { planoReferencialDaEmpresa } from "@/lib/contabil/razao/referencial";
import { LotesDoMes } from "@/components/contabil/razao/LotesDoMes";
import { PlanoDeContas } from "@/components/contabil/razao/PlanoDeContas";
import { HistoricosPadrao, LancamentosPadrao } from "@/components/contabil/razao/CadastrosDoRazao";
import { contarItens } from "@/components/shared/CascoDaTabela";
import { Encerramento } from "@/components/contabil/razao/Encerramento";
import { fechamentosDoAno, mesesFechados } from "@/lib/contabil/razao/encerramentoServidor";
import { competenciasDoAno } from "@/lib/contabil/lote";

export const dynamic = "force-dynamic";
const CAMINHO = "/contabil/lancamentos";
const MODULO = "contabil_lancamentos";
const ABAS = ["lancamentos", "plano", "historicos", "padroes", "exportar", "encerramento"] as const;
type Aba = (typeof ABAS)[number];

/**
 * Lançamentos contábeis (18/12/2026, onda 3 do Contábil, MEL-894 e FUN-893):
 * o razão próprio do Connect. Receita de abas (docs/DESIGN-SYSTEM-RECEITAS.md,
 * 5), cada aba uma lista (1) e o Exportar em seções (2). A Domínio segue
 * recebendo tudo pela aba Exportar até o fim dos testes dos setores.
 */
export default async function LancamentosContabeisPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO);
  const params = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const mes = competenciaValida(params.mes) ?? competenciaDoInstante(new Date());
  const aba: Aba = (ABAS as readonly string[]).includes(params.aba ?? "") ? (params.aba as Aba) : "lancamentos";
  const empresas = await empresasDoSeletor(ctx.tenantId);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  const doContabil = empresa ? await empresaContabilVisivel(ctx, empresa.id) : null;
  const href = (a: Aba) => CAMINHO + "?" + new URLSearchParams(Object.fromEntries(Object.entries({ empresa: doContabil?.id, mes, aba: a }).filter(([, v]) => v)) as Record<string, string>);
  const daMatriz = doContabil && doContabil.baseId !== doContabil.id ? empresas.find((e) => e.id === doContabil.baseId)?.nome ?? "Matriz" : null;
  const comMes = aba === "lancamentos" || aba === "exportar" || aba === "encerramento";

  return (
    <PageContainer>
      <PageHeader title="Lançamentos contábeis" />
      <FiltroDaEmpresa foco={foco}>
        {doContabil && comMes && <FiltroDePeriodo acao={CAMINHO} mes={mes} extras={{ empresa: doContabil.id, aba }} naFileira />}
      </FiltroDaEmpresa>
      <AbasDeLink
        aria-label="Partes dos lançamentos contábeis"
        ativa={aba}
        abas={[
          { chave: "lancamentos", rotulo: "Lançamentos", href: href("lancamentos"), icone: <NotebookPen size={16} /> },
          { chave: "plano", rotulo: "Plano de contas", href: href("plano"), icone: <ListTree size={16} /> },
          { chave: "historicos", rotulo: "Históricos padrão", href: href("historicos"), icone: <BookText size={16} /> },
          { chave: "padroes", rotulo: "Lançamentos padrão", href: href("padroes"), icone: <Rows3 size={16} /> },
          { chave: "exportar", rotulo: "Exportar para a Domínio", href: href("exportar"), icone: <FileSpreadsheet size={16} /> },
          { chave: "encerramento", rotulo: "Encerramento", href: href("encerramento"), icone: <Lock size={16} /> },
        ]}
      />
      {!doContabil
        ? empresas.length === 0 ? <EmptyState title="Nenhuma empresa ativa" /> : <EscolhaAEmpresa escolha={escolha} porQue="Selecione a empresa para lançar ou consultar." />
        : <Conteudo tenantId={ctx.tenantId} podeAgir={await podeNoModulo(ctx, MODULO, "agir")} permiteExcluir={podeExcluir(ctx)} podeReabrir={canManageSector(ctx, "contabil")} empresa={doContabil} mes={mes} aba={aba} daMatriz={daMatriz} empresas={empresas} />}
    </PageContainer>
  );
}

async function Conteudo({ tenantId, podeAgir, permiteExcluir, podeReabrir, empresa, mes, aba, daMatriz, empresas }: {
  tenantId: string; podeAgir: boolean; permiteExcluir: boolean; podeReabrir: boolean; empresa: { id: string; baseId: string }; mes: string; aba: Aba; daMatriz: string | null; empresas: { id: string; nome: string }[];
}) {
  if (aba === "exportar") return <Exportar tenantId={tenantId} empresa={empresa} mes={mes} />;
  if (aba === "encerramento") {
    const ano = Number(mes.slice(0, 4));
    const [plano, fechados] = await Promise.all([planoDaEmpresa(tenantId, empresa.baseId), fechamentosDoAno(tenantId, empresa.id, ano)]);
    const meses = competenciasDoAno(ano).map((c) => {
      const f = fechados.get(c);
      return { competencia: c, fechado: !!f, quando: f ? formatInstantDateTime(f.em) : null, por: f?.por ?? null };
    });
    return <Encerramento key={empresa.id + ano} empresaId={empresa.id} ano={ano} meses={meses} contas={plano.contas} podeAgir={podeAgir} podeReabrir={podeReabrir} />;
  }
  const [plano, cadastros, lotes] = await Promise.all([
    planoDaEmpresa(tenantId, empresa.baseId),
    aba === "plano" ? null : cadastrosDoRazao(tenantId, empresa.baseId),
    aba === "lancamentos" ? lotesDoMes(tenantId, empresa.id, mes) : null,
  ]);
  const fechado = aba === "lancamentos" && (await mesesFechados(tenantId, empresa.id, [mes])).has(mes);
  if (aba === "plano") {
    const resumo = await resumoDoReferencial(tenantId, empresa.baseId);
    // Para copiar o mapeamento: as matrizes (ou empresas sem filial) de outro plano.
    const outras = empresas.filter((e) => e.id !== empresa.baseId && e.id !== empresa.id).map((e) => ({ value: e.id, label: e.nome }));
    return (
      <PlanoDeContas
        key={empresa.baseId} empresaId={empresa.id} mascara={plano.mascara} importadoEm={plano.importadoEm ? formatInstantDateTime(plano.importadoEm) : null} contas={plano.contas} podeAgir={podeAgir} daMatriz={daMatriz}
        referencial={{ gravado: plano.planoReferencial, efetivo: planoReferencialDaEmpresa(plano.planoReferencial, resumo.regime), doRegime: planoReferencialDaEmpresa(null, resumo.regime), semReferencialComMovimento: resumo.semReferencialComMovimento, outrasEmpresas: outras }}
      />
    );
  }
  const { historicos, padroes } = cadastros!;
  if (aba === "historicos") return <HistoricosPadrao key={empresa.baseId} empresaId={empresa.id} historicos={historicos} podeAgir={podeAgir} />;
  if (aba === "padroes") return <LancamentosPadrao key={empresa.baseId} empresaId={empresa.id} padroes={padroes} contas={plano.contas} historicos={historicos} podeAgir={podeAgir} />;
  return <LotesDoMes key={empresa.id + mes} empresaId={empresa.id} mes={mes} lotes={lotes!} contas={plano.contas} historicos={historicos} padroes={padroes} podeAgir={podeAgir} permiteExcluir={permiteExcluir} fechado={fechado} />;
}

/** O arquivo do mês para a Domínio, com o aviso das contas sem código reduzido antes de baixar. */
async function Exportar({ tenantId, empresa, mes }: { tenantId: string; empresa: { id: string; baseId: string }; mes: string }) {
  const e = await exportacaoDoMes(tenantId, empresa.id, empresa.baseId, mes);
  const link = (formato: "xlsx" | "txt") => "/api/contabil/razao/exportar?" + new URLSearchParams({ empresa: empresa.id, mes, formato });
  const total = e.lotesExportados + e.lotesFora.length;
  return (
    <div className="space-y-4">
      <SecaoDaTela
        id="exportar-dominio"
        titulo={`Arquivo de ${rotuloDaCompetencia(mes)} para a Domínio`}
        descricao="Até o fim dos testes dos setores, tudo o que é lançado aqui também vai para a Domínio por este arquivo, no mesmo leiaute de importação das outras telas do Contábil."
        acao={e.linhas.length ? (
          <span className="inline-flex flex-wrap gap-2">
            <Button href={link("xlsx")} download size="sm"><Download size={14} aria-hidden /> Baixar planilha (.xlsx)</Button>
            <Button href={link("txt")} download size="sm" variant="secondary"><Download size={14} aria-hidden /> Baixar texto (.txt)</Button>
          </span>
        ) : undefined}
      >
        <ParesRotuloValor disposicao="grade" pares={[
          { rotulo: "Lotes no mês", valor: contarItens(total, "lote", "lotes") },
          { rotulo: "No arquivo", valor: `${contarItens(e.lotesExportados, "lote", "lotes")} em ${contarItens(e.linhas.length, "linha", "linhas")}` },
          { rotulo: "Fora do arquivo", valor: e.lotesFora.length ? contarItens(e.lotesFora.length, "lote", "lotes") : "Nenhum" },
        ]} />
        {total === 0 && <Aviso tom="info">Nenhum lote lançado neste mês.</Aviso>}
        {e.zeramentosFora > 0 && <Aviso tom="info">O zeramento do resultado ({contarItens(e.zeramentosFora, "lote", "lotes")}) não vai no arquivo: na Domínio, o zeramento segue pelo utilitário dela.</Aviso>}
        {e.cmvFora > 0 && <Aviso tom="info">A apuração do CMV/CPV ({contarItens(e.cmvFora, "lote", "lotes")}) não vai no arquivo: na Domínio, ela segue pelo utilitário dela.</Aviso>}
      </SecaoDaTela>
      {e.semReduzido.length > 0 && (
        <SecaoDaTela id="exportar-sem-reduzido" titulo="Contas sem código reduzido" descricao="Os lotes com estas contas ficam fora do arquivo inteiros, para a Domínio não receber lote pela metade. Informe o código reduzido na aba Plano de contas e baixe de novo.">
          <Aviso tom="atencao">{contarItens(e.lotesFora.length, "lote fica", "lotes ficam")} fora do arquivo: {e.lotesFora.join(", ")}.</Aviso>
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Classificação</th>
                  <th>Descrição</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Lotes</th>
                </tr>
              </thead>
              <tbody>
                {e.semReduzido.map((c) => (
                  <tr key={c.classificacao}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c.classificacao}</td>
                    <td><TextoDaCelula linhas={2}>{c.descricao}</TextoDaCelula></td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c.lotes.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        </SecaoDaTela>
      )}
    </div>
  );
}
