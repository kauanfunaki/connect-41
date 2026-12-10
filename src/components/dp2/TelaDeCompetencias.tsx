import Link from "next/link";
import { CalendarDays, FileSpreadsheet, Gift, Layers, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { CampoMes } from "@/components/ui/CampoMes";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { getPrisma } from "@/lib/prisma";
import { abrirTelaDeEmpresaDoDp2, brl, mesAtual, nomeDaCompetencia, NOME_DA_SITUACAO, NOME_DO_TIPO_DE_COMPETENCIA, TOM_DA_SITUACAO } from "@/lib/dp2/tela";
import type { TotaisDaCompetencia } from "@/lib/dp2/servidor";
import { abrirCompetenciaAction } from "@/app/(app)/dp2/actions";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";
import { JanelaDaFolha } from "@/app/(app)/dp2/competencia/[id]/_pecas/JanelaDaFolha";
import { PilulaDoAno } from "@/app/(app)/dp2/competencia/_pecas/PilulaDoAno";
import { CamposDoDecimo } from "@/app/(app)/dp2/competencia/_pecas/CamposDoDecimo";

type Aba = "mensal" | "decimo" | "todas";
const ehDecimo = (tipo: string) => tipo === "DECIMO_1" || tipo === "DECIMO_2";
const NOME_DA_PARCELA: Record<string, string> = { DECIMO_1: "1ª parcela", DECIMO_2: "2ª parcela" };

/**
 * As competências do DP 2 da empresa em foco (11/11/2026): a folha de cada mês
 * e as parcelas do 13º, da mais nova para a mais antiga, e o "Abrir
 * competência". Serve a duas telas: Competência do mês e 13º salário (só as
 * parcelas), cada uma com o seu módulo.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas CL1, CL2, 13-1, X9 e X10 da página de
 * opções do DP): "+ Abrir competência" no cabeçalho abre uma janela com o
 * rodapé padrão, e a lista ocupa a largura toda, no casco, com a pílula de ano
 * e a contagem. Na Competência do mês, abas "Folha mensal · 13º salário ·
 * Todas" com a contagem de cada uma; no 13º, a janela pede só Parcela e Ano.
 * A linha inteira abre a folha. Era um cartão fixo de 320 px à direita e a
 * lista cortada em 36 meses.
 */
export async function TelaDeCompetencias({
  modulo,
  empresaPedida,
  soDecimo,
  janela,
  aba: abaPedida,
  ano: anoPedido,
}: {
  modulo: string;
  empresaPedida?: string;
  soDecimo: boolean;
  janela?: string;
  aba?: string;
  ano?: string;
}) {
  const tela = await abrirTelaDeEmpresaDoDp2(modulo, empresaPedida);
  const caminho = soDecimo ? "/dp2/decimo-terceiro" : "/dp2/competencia";
  const rotuloDeAbrir = soDecimo ? "Abrir parcela" : "Abrir competência";

  // Os subtítulos fixos (os prazos das parcelas do 13º e os passos da folha)
  // foram para o artigo do DP 2 (17/11/2026, melhoria-707).
  if (!tela.empresa) {
    return (
      <PageContainer>
        <PageHeader title={soDecimo ? "13º salário" : "Competência do mês"} />
        <FiltroDaEmpresa foco={tela.foco} />
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} porQue="A folha é calculada por empresa." /> : <EmptyState icon={<FileSpreadsheet />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }

  const todas = await getPrisma().dp2Competencia.findMany({
    where: { tenantId: tela.tenantId, companyId: tela.empresa.id, ...(soDecimo ? { tipo: { in: ["DECIMO_1", "DECIMO_2"] } } : {}) },
    orderBy: [{ ano: "desc" }, { mes: "desc" }, { tipo: "asc" }],
    select: { id: true, ano: true, mes: true, tipo: true, situacao: true, totais: true },
  });
  // O líquido da folha mostra o salário: restrito como na competência (regra em
  // src/lib/dp2/salarioRestrito.ts; o "Ver salário" do "Também em…" é desta tela).
  const restrito = await salarioRestrito(tela.ctx, modulo, tela.setores, tela.empresa.id);

  // O endereço da tela com o recorte de agora (empresa, aba, ano) e o que muda.
  const atual = { empresa: empresaPedida, aba: abaPedida, ano: anoPedido };
  const href = (mudanca: Record<string, string | null | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...atual, ...mudanca })) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `${caminho}?${s}` : caminho;
  };

  // O ano (pílula): o pedido, ou o mais recente com competência; "todos" mostra tudo.
  const anoAtual = Number(mesAtual().slice(0, 4));
  const anos = [...new Set(todas.map((c) => c.ano))].sort((a, b) => b - a);
  const anoDaLista = anoPedido === "todos" ? null : anoPedido && /^\d{4}$/.test(anoPedido) ? Number(anoPedido) : (anos[0] ?? anoAtual);
  const doAno = anoDaLista === null ? todas : todas.filter((c) => c.ano === anoDaLista);
  const opcoesDoAno = [...new Set([anoAtual, ...anos])]
    .sort((a, b) => b - a)
    .map((a) => ({ rotulo: String(a), href: href({ ano: String(a) }), ativo: a === anoDaLista }))
    .concat([{ rotulo: "Todos os anos", href: href({ ano: "todos" }), ativo: anoDaLista === null }]);

  // As abas (só na Competência do mês): Folha mensal · 13º salário · Todas, com a contagem do ano.
  const aba: Aba = soDecimo ? "decimo" : abaPedida === "decimo" || abaPedida === "todas" ? abaPedida : "mensal";
  const mensais = doAno.filter((c) => c.tipo === "MENSAL");
  const decimos = doAno.filter((c) => ehDecimo(c.tipo));
  const competencias = aba === "mensal" ? mensais : aba === "decimo" ? decimos : doAno;

  const cabecalho = (
    <PageHeader
      title={soDecimo ? "13º salário" : "Competência do mês"}
      action={
        tela.podeAgir ? (
          <Button href={href({ janela: "abrir" })} scroll={false}>
            <Plus size={14} aria-hidden /> {rotuloDeAbrir}
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <PageContainer>
      {cabecalho}
      <FiltroDaEmpresa foco={tela.foco} />
      {!soDecimo && (
        <AbasDeLink
          aria-label="Tipo de competência"
          ativa={aba}
          abas={[
            { chave: "mensal", rotulo: "Folha mensal", href: href({ aba: null }), icone: <CalendarDays size={16} aria-hidden />, contagem: mensais.length },
            { chave: "decimo", rotulo: "13º salário", href: href({ aba: "decimo" }), icone: <Gift size={16} aria-hidden />, contagem: decimos.length },
            { chave: "todas", rotulo: "Todas", href: href({ aba: "todas" }), icone: <Layers size={16} aria-hidden />, contagem: doAno.length },
          ]}
        />
      )}
      <CascoDaTabela
        acoes={<PilulaDoAno rotulo={anoDaLista === null ? "Todos" : String(anoDaLista)} opcoes={opcoesDoAno} />}
        contagem={soDecimo ? contarItens(competencias.length, "parcela", "parcelas") : contarItens(competencias.length, "competência", "competências")}
      >
        {competencias.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet />}
            title={todas.length === 0 ? (soDecimo ? "Nenhuma parcela do 13º ainda" : "Nenhuma competência ainda") : anoDaLista === null ? "Nada nesta aba" : `Nada em ${anoDaLista}`}
            description={todas.length === 0 && tela.podeAgir ? `Abra a primeira pelo “${rotuloDeAbrir}”, no alto.` : undefined}
          />
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-140">
              <thead>
                <tr>
                  {soDecimo ? (
                    <>
                      <th>Parcela</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Mês</th>
                    </>
                  ) : (
                    <>
                      <th>Mês</th>
                      <th>Tipo</th>
                    </>
                  )}
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Pessoas</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Líquido</th>
                </tr>
              </thead>
              <tbody>
                {competencias.map((c) => {
                  const t = (c.totais ?? null) as TotaisDaCompetencia | null;
                  const nome = soDecimo ? (NOME_DA_PARCELA[c.tipo] ?? c.tipo) : nomeDaCompetencia(c.ano, c.mes);
                  return (
                    // A linha inteira abre a folha (X9); o link é o primeiro texto da linha.
                    <tr key={c.id} className="relative">
                      <td>
                        <Link
                          href={`/dp2/competencia/${c.id}`}
                          aria-label={`Abrir ${NOME_DO_TIPO_DE_COMPETENCIA[c.tipo] ?? c.tipo} de ${nomeDaCompetencia(c.ano, c.mes)}`}
                          className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']"
                        >
                          {nome}
                        </Link>
                      </td>
                      <td className={soDecimo ? "whitespace-nowrap" : ""}>{soDecimo ? nomeDaCompetencia(c.ano, c.mes) : (NOME_DO_TIPO_DE_COMPETENCIA[c.tipo] ?? c.tipo)}</td>
                      <td>
                        <Selo tom={TOM_DA_SITUACAO[c.situacao] ?? "neutro"}>{NOME_DA_SITUACAO[c.situacao] ?? c.situacao}</Selo>
                      </td>
                      <td className="tabular-nums">{t?.pessoas ?? "—"}</td>
                      <td className="tabular-nums whitespace-nowrap">{restrito ? <span className="text-fg-muted">Restrito</span> : t ? brl(t.liquido) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>

      {janela === "abrir" && tela.podeAgir && (
        <JanelaDaFolha
          titulo={soDecimo ? "Abrir parcela do 13º" : "Abrir competência"}
          acao={abrirCompetenciaAction}
          rotulo={rotuloDeAbrir}
          rotuloEnviando="Abrindo…"
          fecharHref={href({ janela: null })}
          largura="max-w-md"
        >
          <input type="hidden" name="companyId" value={tela.empresa.id} />
          {soDecimo ? (
            <CamposDoDecimo anos={[anoAtual + 1, anoAtual, anoAtual - 1]} anoInicial={anoAtual} />
          ) : (
            <div className="flex flex-col gap-4">
              <CampoForm label="Mês" htmlFor="competencia">
                <CampoMes id="competencia" name="competencia" defaultValue={mesAtual()} required />
              </CampoForm>
              <CampoForm label="Tipo" htmlFor="tipo" dica="A 2ª parcela do 13º é sempre de dezembro.">
                <Select id="tipo" name="tipo" defaultValue={aba === "decimo" ? "DECIMO_1" : "MENSAL"}>
                  <option value="MENSAL">Folha mensal</option>
                  <option value="DECIMO_1">13º — 1ª parcela</option>
                  <option value="DECIMO_2">13º — 2ª parcela</option>
                </Select>
              </CampoForm>
            </div>
          )}
        </JanelaDaFolha>
      )}
    </PageContainer>
  );
}
