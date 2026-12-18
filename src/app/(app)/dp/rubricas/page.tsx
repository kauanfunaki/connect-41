import Link from "next/link";
import { BookOpen, FileCheck2, Landmark, ListOrdered, Plus, Search, Sigma } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { FocoNoCampo } from "@/components/shared/FocoNoCampo";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { CabecalhoDeAcoes, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { MaisAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MaisAcoesDaLinha";
import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { canManageSector } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { listarRubricas } from "@/lib/dp2/servidor";
import { paginaDaUrl } from "@/lib/dp2/colaboradoresDaLista";
import { Pagination } from "@/components/shared/Pagination";

/** Linhas por página na lista de rubricas (18/12/2026, MEL-1480). */
const RUBRICAS_POR_PAGINA = 50;
import { NOME_DO_LANCAMENTO, NOME_DO_TIPO, type LancamentoDaRubrica, type TipoDaRubrica } from "@/lib/dp2/rubricas";
import { contasDaFolha } from "@/lib/dp2/saidas";
import { CAMPOS_DAS_CONTAS } from "@/lib/dp2/contabilizacao";
import { BasesDeCalculo } from "@/components/dp2/BasesDeCalculo";
import { NaturezasDasRubricas } from "@/components/dp2/NaturezasDasRubricas";
import { LeitorDeRubricas } from "@/components/dp2/LeitorDeRubricas";
import { rubricaEsocial } from "@/lib/dp2/esocial/servidor";
import { incidencias } from "@/lib/dp2/esocial/eventos";
import { conferirRubrica, NATUREZA_DO_PAPEL } from "@/lib/dp2/esocial/leitorDeRubricas";
import { SITUACAO_INATIVOS, SITUACAO_TODOS, situacaoDaPessoa } from "@/lib/personActiveFilter";
import { salvarContasDaFolhaAction, salvarRubricaAction, unificarRubricasAction } from "../actions";
import { buscarContasDoPlanoAction } from "../acoes/planoDeContas";
import { desativarRubricaAction, excluirRubricaAction } from "../acoes/rubricas";
import { decidirExclusao, type UsoDaRubrica } from "@/lib/dp2/exclusaoDeRubrica";
import { usoDasRubricas } from "@/lib/dp2/usoDaRubrica";
import { CampoDeCodigo } from "./CampoDeCodigo";
import { FormularioDeConfiguracao } from "./FormularioDeConfiguracao";
import { INCIDENCIAS_CP, INCIDENCIAS_FGTS, INCIDENCIAS_IRRF, NATUREZAS, nomeDoCodigo, opcoesDoCodigo } from "./codigosDoEsocial";

type Aba = "rubricas" | "bases" | "contas" | "conferencia";
const ABAS: Aba[] = ["rubricas", "bases", "contas", "conferencia"];

type Params = {
  aba?: string;
  rubrica?: string;
  /** A rubrica pelo código, com `campo` o campo a focar: o "Corrigir" do eSocial (15/12/2026, MEL-1349). */
  codigo?: string;
  campo?: string;
  nova?: string;
  unificar?: string;
  search?: string;
  /** A página da lista de rubricas (18/12/2026, MEL-1480). */
  pagina?: string;
  situacao?: string;
  tipo?: string;
  origem?: string;
  lancamento?: string;
  base?: string;
  ligar?: string;
};

const simOuNao = (v: boolean) => (v ? "Sim" : <span className="text-fg-muted">Não</span>);
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

/** Em quais médias a rubrica entra (17/11/2026, melhoria-742): "Férias, 13º" ou "—". */
const mediasDaRubrica = (r: { mediaFerias: boolean; mediaDecimo: boolean; mediaRescisao: boolean }) =>
  [r.mediaFerias && "Férias", r.mediaDecimo && "13º", r.mediaRescisao && "Rescisão"].filter(Boolean).join(", ") || "—";

/** Os códigos que as rubricas já usam, com os nomes delas: entram na lista do seletor. */
function usados<T extends { codigo: string; nome: string }>(rubricas: readonly T[], campo: (r: T) => string | null): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  for (const r of rubricas) {
    const c = campo(r)?.trim();
    if (c) mapa.set(c, [...(mapa.get(c) ?? []), `${r.codigo} ${r.nome}`]);
  }
  return mapa;
}

/**
 * As rubricas do DP (11/11/2026). As do motor nascem da lista padrão e só
 * mudam no nome, na natureza do eSocial e nas contas contábeis — tipo e
 * incidências são da lei. As livres o escritório cria à vontade.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas RUB1 a RUB4, X6, X8, X9, X10 e X12 da
 * página de opções do DP) os seis assuntos que estavam empilhados viraram
 * abas por endereço: Rubricas · Bases de cálculo · Contas da folha ·
 * Conferência com o eSocial. A lista ganhou o casco (busca, Filtros, "+ Nova
 * rubrica", contagem); o "Unificar" virou "Unificar com…" no "⋯" da rubrica
 * livre; na janela da rubrica, a natureza e as incidências são seletores num
 * bloco "eSocial" fechado com o resumo, e as contas contábeis um seletor do
 * plano de contas no bloco "Contabilização".
 */
export default async function RubricasDoDp2({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp2_rubricas");
  const aba: Aba = ABAS.includes(params.aba as Aba) ? (params.aba as Aba) : "rubricas";
  const [rubricas, contas, comPlano] = await Promise.all([
    listarRubricas(ctx.tenantId),
    contasDaFolha(ctx.tenantId),
    getPrisma().contabilConta.findFirst({ where: { tenantId: ctx.tenantId }, select: { id: true } }),
  ]);
  const podeGerir = canManageSector(ctx, setor);
  const ativas = rubricas.filter((r) => r.ativa);
  const divergencias = ativas.flatMap((r) => conferirRubrica({ ...rubricaEsocial(r) })).length;

  const daAba = (a: Aba) => (a === "rubricas" ? "/dp/rubricas" : `/dp/rubricas?aba=${a}`);
  // Fechar a janela volta para a lista com os filtros de antes.
  const daLista = new URLSearchParams();
  for (const k of ["search", "situacao", "tipo", "origem", "lancamento", "pagina"] as const) if (params[k]) daLista.set(k, params[k]!);
  const fecharHref = daLista.toString() ? `/dp/rubricas?${daLista.toString()}` : "/dp/rubricas";
  const comParam = (k: string, v: string) => `${fecharHref}${fecharHref.includes("?") ? "&" : "?"}${k}=${v}`;

  const abas = [
    { chave: "rubricas", rotulo: "Rubricas", href: daAba("rubricas"), icone: <ListOrdered />, contagem: ativas.length },
    { chave: "bases", rotulo: "Bases de cálculo", href: daAba("bases"), icone: <Sigma /> },
    { chave: "contas", rotulo: "Contas da folha", href: daAba("contas"), icone: <BookOpen /> },
    { chave: "conferencia", rotulo: "Conferência com o eSocial", href: daAba("conferencia"), icone: <FileCheck2 />, contagem: divergencias, dica: "O que o S-1010 de cada rubrica levaria de errado, e a comparação com os XML do eSocial." },
  ];

  const contaDoPlano = (id: string, name: string, rotulo: string, valor: string, dica?: string) =>
    comPlano ? (
      <CampoDeCodigo key={id} id={id} name={name} rotulo={rotulo} dica={dica} valor={valor} buscar={buscarContasDoPlanoAction} maxLength={40} />
    ) : (
      <CampoForm key={id} label={rotulo} htmlFor={id} dica={dica ? `${dica} Carregue o plano de contas no Contábil para escolher da lista.` : "Carregue o plano de contas no Contábil para escolher da lista."}>
        <Input id={id} name={name} maxLength={40} defaultValue={valor} />
      </CampoForm>
    );

  let conteudo: React.ReactNode;
  if (aba === "bases") {
    conteudo = <BasesDeCalculo tenantId={ctx.tenantId} podeGerir={podeGerir} endereco={daAba("bases")} aberta={params.base} nova={params.nova === "1"} ligar={params.ligar === "1"} />;
  } else if (aba === "contas") {
    conteudo = (
      <Secao titulo="Contas da folha" apoio="As contas do líquido, dos encargos e das provisões nos lançamentos contábeis da folha. As de cada provento e desconto ficam na rubrica.">
        {podeGerir ? (
          <FormularioDeConfiguracao acao={salvarContasDaFolhaAction} rotulo="Salvar contas">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{CAMPOS_DAS_CONTAS.map((c) => contaDoPlano(c.chave, c.chave, c.rotulo, contas[c.chave], c.ajuda))}</div>
          </FormularioDeConfiguracao>
        ) : (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CAMPOS_DAS_CONTAS.map((c) => (
              <div key={c.chave}>
                <dt className="text-label font-medium">{c.rotulo}</dt>
                <dd className="text-ui text-fg-muted">{contas[c.chave] || "—"}</dd>
              </div>
            ))}
          </dl>
        )}
      </Secao>
    );
  } else if (aba === "conferencia") {
    conteudo = <LeitorDeRubricas rubricas={ativas.map((r) => ({ id: r.id, ...rubricaEsocial(r) }))} />;
  } else {
    const situacao = params.situacao === SITUACAO_INATIVOS || params.situacao === SITUACAO_TODOS ? params.situacao : "";
    const termo = params.search?.trim() ? semAcento(params.search.trim()) : "";
    const linhas = rubricas.filter(
      (r) =>
        (situacao === SITUACAO_TODOS ? true : situacao === SITUACAO_INATIVOS ? !r.ativa : r.ativa) &&
        (!params.tipo || r.tipo === params.tipo) &&
        (!params.origem || (params.origem === "motor" ? r.papel !== null : r.papel === null)) &&
        (!params.lancamento || r.lancamento === params.lancamento) &&
        (!termo || semAcento(`${r.codigo} ${r.nome}`).includes(termo)),
    );
    // A tabela mostra 50 de cada vez (18/12/2026, MEL-1480); a busca e os filtros valem para o catálogo inteiro.
    const paginas = Math.max(1, Math.ceil(linhas.length / RUBRICAS_POR_PAGINA));
    const pagina = Math.min(paginaDaUrl(params.pagina), paginas);
    const naPagina = linhas.slice((pagina - 1) * RUBRICAS_POR_PAGINA, pagina * RUBRICAS_POR_PAGINA);
    const semPagina = new URLSearchParams(daLista);
    semPagina.delete("pagina");
    const hrefDaPagina = (n: number) => {
      const q = new URLSearchParams(semPagina);
      if (n > 1) q.set("pagina", String(n));
      return q.toString() ? `/dp/rubricas?${q.toString()}` : "/dp/rubricas";
    };
    // O "⋯" da rubrica livre (15/12/2026, MEL-1349): "Excluir" pergunta antes;
    // a que já foi usada não se apaga, e a pergunta explica e oferece desativar.
    // O uso é lido só para as linhas da página.
    const uso = podeGerir ? await usoDasRubricas(ctx.tenantId, naPagina.filter((r) => r.papel === null)) : new Map<string, UsoDaRubrica>();
    const acoesDaLinha = (r: (typeof linhas)[number]): ItemDaLinha[] => {
      if (r.papel !== null) return [];
      const itens: ItemDaLinha[] = rubricas.length > 1 ? [{ rotulo: "Unificar com…", href: comParam("unificar", r.id), icone: "unificar" }] : [];
      const usoDela = uso.get(r.id);
      if (!usoDela) return itens;
      const decisao = decidirExclusao(r, usoDela);
      if (decisao.pode) {
        itens.push({
          rotulo: "Excluir",
          acao: excluirRubricaAction,
          campos: { id: r.id },
          icone: "excluir",
          perigo: true,
          confirmar: { titulo: `Excluir a rubrica ${r.codigo}?`, texto: `${r.codigo} · ${r.nome} sai das rubricas. Ela nunca foi lançada nem calculada. Não dá para desfazer.`, rotulo: "Excluir rubrica" },
        });
      } else if (decisao.desativar) {
        itens.push({
          rotulo: "Excluir",
          acao: desativarRubricaAction,
          campos: { id: r.id },
          icone: "excluir",
          perigo: true,
          confirmar: { titulo: `A ${r.codigo} não pode ser excluída`, texto: decisao.motivo, rotulo: "Desativar rubrica" },
        });
      }
      return itens;
    };
    conteudo = (
      <>
        <NaturezasDasRubricas rubricas={rubricas} podeGerir={podeGerir} />
        <CascoDaTabela
          contagem={contarItens(linhas.length, "rubrica", "rubricas")}
          busca={<DebouncedSearchInput placeholder="Buscar rubrica ou código…" className="w-72 max-w-full" />}
          filtros={
            <FiltrosDaTela
              naBarra
              situacao={situacaoDaPessoa({ ativos: ativas.length, inativos: rubricas.length - ativas.length }, { feminino: true })}
              campos={[
                { chave: "tipo", rotulo: "Tipo", vazioLabel: "Todos", opcoes: (Object.keys(NOME_DO_TIPO) as TipoDaRubrica[]).map((t) => ({ value: t, label: NOME_DO_TIPO[t] })) },
                {
                  chave: "origem",
                  rotulo: "Origem",
                  vazioLabel: "Todas",
                  opcoes: [
                    { value: "motor", label: "Do motor" },
                    { value: "livre", label: "Livre" },
                  ],
                },
                { chave: "lancamento", rotulo: "Lança em", vazioLabel: "Todos", opcoes: (Object.keys(NOME_DO_LANCAMENTO) as LancamentoDaRubrica[]).map((l) => ({ value: l, label: NOME_DO_LANCAMENTO[l] })) },
              ]}
            />
          }
        >
          {linhas.length === 0 ? (
            <EmptyState icon={<Search />} title="Nenhuma rubrica encontrada" description="Tente outra busca ou tire um filtro." />
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={TH}>Cód.</th>
                    <th className={TH}>Nome</th>
                    <th className={TH}>Tipo</th>
                    <th className={TH}>Lança em</th>
                    <th className={TH}>INSS</th>
                    <th className={TH}>FGTS</th>
                    <th className={TH}>IRRF</th>
                    <th className={TH}>Média</th>
                    <th className={TH}>Na hora</th>
                    <th className={TH}>Origem</th>
                    {podeGerir && <CabecalhoDeAcoes />}
                  </tr>
                </thead>
                <tbody>
                  {naPagina.map((r) => (
                    <tr key={r.id} className={`${TR} relative`}>
                      <td className={`${TD} tabular-nums text-fg-muted`}>{r.codigo}</td>
                      <td className={TD}>
                        {podeGerir ? (
                          <Link href={comParam("rubrica", r.id)} scroll={false} aria-label={`Abrir a rubrica ${r.codigo} ${r.nome}`} className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']">
                            {r.nome}
                          </Link>
                        ) : (
                          r.nome
                        )}
                        {!r.ativa && (
                          <Selo tom="neutro" className="ml-2">
                            Inativa
                          </Selo>
                        )}
                      </td>
                      <td className={TD}>{NOME_DO_TIPO[r.tipo as TipoDaRubrica] ?? r.tipo}</td>
                      <td className={TD}>{NOME_DO_LANCAMENTO[r.lancamento as LancamentoDaRubrica] ?? r.lancamento}</td>
                      <td className={TD}>{simOuNao(r.incideInss)}</td>
                      <td className={TD}>{simOuNao(r.incideFgts)}</td>
                      <td className={TD}>{simOuNao(r.incideIrrf)}</td>
                      <td className={TD}>{mediasDaRubrica(r)}</td>
                      <td className={TD}>{r.papel ? <span className="text-fg-muted">—</span> : simOuNao(r.integraHora)}</td>
                      <td className={TD}>{r.papel ? <span className="text-fg-muted">do motor</span> : <Selo tom="marca">livre</Selo>}</td>
                      {podeGerir && (
                        <td className={TD}>
                          <MaisAcoesDaLinha rotulo={`Mais ações da rubrica ${r.codigo}`} itens={acoesDaLinha(r)} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
        <Pagination page={pagina} totalPages={paginas} total={linhas.length} rotulo="rubricas" buildHref={hrefDaPagina} />
      </>
    );
  }

  // ─── A janela da rubrica ─────────────────────────────────────────────────
  const pedida = params.rubrica
    ? rubricas.find((r) => r.id === params.rubrica)
    : params.codigo
      ? (rubricas.find((r) => r.codigo === params.codigo && r.ativa) ?? rubricas.find((r) => r.codigo === params.codigo))
      : undefined;
  const aberta = aba === "rubricas" ? pedida : undefined;
  // Os campos do bloco eSocial: com o foco pedido num deles, o bloco já vem aberto.
  const campoDoEsocial = ["naturezaEsocial", "codIncCP", "codIncIRRF", "codIncFGTS"].includes(params.campo ?? "");
  const nova = aba === "rubricas" && params.nova === "1" && !aberta;
  const livre = nova || aberta?.papel === null;
  let janela: React.ReactNode = null;
  if (podeGerir && (aberta || nova)) {
    // O que o Connect sugere com o campo vazio: a natureza pelo papel, as incidências pelo papel e pelo que a rubrica incide.
    const daRubrica = aberta
      ? rubricaEsocial({ ...aberta, codIncCP: null, codIncIRRF: null, codIncFGTS: null })
      : rubricaEsocial({ codigo: "", nome: "", tipo: "PROVENTO", papel: null, incideInss: true, incideFgts: true, incideIrrf: true, naturezaEsocial: null, codIncCP: null, codIncIRRF: null, codIncFGTS: null });
    const sugeridas = incidencias(daRubrica);
    const naturezaSugerida = aberta?.papel ? NATUREZA_DO_PAPEL[aberta.papel] : undefined;
    const valer = (gravado: string | null | undefined, sugerido: string | undefined) => gravado?.trim() || sugerido || "—";
    const resumoDoEsocial = `Natureza ${valer(aberta?.naturezaEsocial, naturezaSugerida)} · INSS ${valer(aberta?.codIncCP, sugeridas.cp)} · IRRF ${valer(aberta?.codIncIRRF, sugeridas.irrf)} · FGTS ${valer(aberta?.codIncFGTS, sugeridas.fgts)}`;
    const sugere = (tabela: Readonly<Record<string, string>>, codigo: string | undefined) => (codigo ? nomeDoCodigo(tabela, codigo) : undefined);
    const contasDaRubrica = [aberta?.contaDebito, aberta?.contaCredito].filter((c) => c?.trim()).join(" · ");
    janela = (
      <ModalDoDp2
        key={aberta?.id ?? "nova"}
        titulo={nova ? "Nova rubrica" : `${aberta!.codigo} · ${aberta!.nome}`}
        apoio={livre ? "Rubrica livre: o DP informa o valor no mês." : "Do motor: tipo e incidências seguem a lei e não mudam aqui."}
        acao={salvarRubricaAction}
        rotulo={nova ? "Criar rubrica" : "Salvar rubrica"}
        fecharHref={fecharHref}
      >
        <>
          {aberta && <input type="hidden" name="id" value={aberta.id} />}
          <div className="grid gap-4 sm:grid-cols-4">
            <CampoForm label="Código" htmlFor="codigo">
              <Input id="codigo" name="codigo" maxLength={10} defaultValue={aberta?.codigo ?? ""} disabled={!nova} required={nova} />
            </CampoForm>
            <CampoForm label="Nome" htmlFor="nome" required className="sm:col-span-3">
              <Input id="nome" name="nome" maxLength={120} defaultValue={aberta?.nome ?? ""} required />
            </CampoForm>
          </div>
          {livre && (
            <>
              <CampoForm label="Tipo" htmlFor="tipo" className="mt-4">
                <Select id="tipo" name="tipo" defaultValue={aberta?.tipo ?? "PROVENTO"}>
                  <option value="PROVENTO">Provento</option>
                  <option value="DESCONTO">Desconto</option>
                </Select>
              </CampoForm>
              <div className="flex flex-col gap-2 mt-4">
                <Checkbox id="incideInss" name="incideInss" label="Incide INSS" defaultChecked={aberta?.incideInss ?? true} />
                <Checkbox id="incideFgts" name="incideFgts" label="Incide FGTS" defaultChecked={aberta?.incideFgts ?? true} />
                <Checkbox id="incideIrrf" name="incideIrrf" label="Incide IRRF" defaultChecked={aberta?.incideIrrf ?? true} />
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-label font-medium text-fg">Entra na média de</legend>
                  <Checkbox id="mediaFerias" name="mediaFerias" label="Férias" defaultChecked={aberta?.mediaFerias ?? false} />
                  <Checkbox id="mediaDecimo" name="mediaDecimo" label="13º salário" defaultChecked={aberta?.mediaDecimo ?? false} />
                  <Checkbox id="mediaRescisao" name="mediaRescisao" label="Rescisão (aviso prévio e verbas)" defaultChecked={aberta?.mediaRescisao ?? false} />
                </fieldset>
                {/* Súmula 264 do TST (17/12/2026): a parcela salarial habitual entra na hora da hora extra. */}
                <Checkbox
                  id="integraHora"
                  name="integraHora"
                  label="Integra a base da hora (hora extra e adicional noturno)"
                  helper="Para o provento salarial habitual: gratificação de função, adicional por tempo de serviço, gratificação ajustada. Prêmios, a gratificação semestral e as eventuais ficam de fora."
                  defaultChecked={aberta?.integraHora ?? false}
                />
                {aberta && <Checkbox id="ativa" name="ativa" label="Ativa (aparece para lançar)" defaultChecked={aberta.ativa} />}
              </div>
            </>
          )}
          {aberta && params.campo && <FocoNoCampo id={params.campo} />}
          <BlocoRecolhivel className="mt-4" titulo="eSocial" resumo={resumoDoEsocial} abertoInicial={campoDoEsocial}>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoDeCodigo
                id="naturezaEsocial"
                name="naturezaEsocial"
                rotulo="Natureza (Tabela 3)"
                dica="A natureza da rubrica no S-1010. Sem ela, o evento fica com pendência."
                valor={aberta?.naturezaEsocial ?? ""}
                opcoes={opcoesDoCodigo(NATUREZAS, usados(rubricas, (r) => r.naturezaEsocial))}
                sugestao={sugere(NATUREZAS, naturezaSugerida)}
                maxLength={4}
                inputMode="numeric"
              />
              <CampoDeCodigo
                id="codIncCP"
                name="codIncCP"
                rotulo="Incidência INSS (Tabela 21)"
                valor={aberta?.codIncCP ?? ""}
                opcoes={opcoesDoCodigo(INCIDENCIAS_CP, usados(rubricas, (r) => r.codIncCP))}
                sugestao={sugere(INCIDENCIAS_CP, sugeridas.cp)}
                maxLength={2}
                inputMode="numeric"
              />
              <CampoDeCodigo
                id="codIncIRRF"
                name="codIncIRRF"
                rotulo="Incidência IRRF (Tabela 22)"
                valor={aberta?.codIncIRRF ?? ""}
                opcoes={opcoesDoCodigo(INCIDENCIAS_IRRF, usados(rubricas, (r) => r.codIncIRRF))}
                sugestao={sugere(INCIDENCIAS_IRRF, sugeridas.irrf)}
                maxLength={2}
                inputMode="numeric"
              />
              <CampoDeCodigo
                id="codIncFGTS"
                name="codIncFGTS"
                rotulo="Incidência FGTS (Tabela 23)"
                valor={aberta?.codIncFGTS ?? ""}
                opcoes={opcoesDoCodigo(INCIDENCIAS_FGTS, usados(rubricas, (r) => r.codIncFGTS))}
                sugestao={sugere(INCIDENCIAS_FGTS, sugeridas.fgts)}
                maxLength={2}
                inputMode="numeric"
              />
            </div>
          </BlocoRecolhivel>
          <BlocoRecolhivel className="mt-3" titulo="Contabilização" resumo={contasDaRubrica || "sem contas"}>
            <div className="grid gap-4 sm:grid-cols-2">
              {contaDoPlano("contaDebito", "contaDebito", "Conta débito", aberta?.contaDebito ?? "")}
              {contaDoPlano("contaCredito", "contaCredito", "Conta crédito", aberta?.contaCredito ?? "")}
            </div>
          </BlocoRecolhivel>
        </>
      </ModalDoDp2>
    );
  }

  // ─── Unificar com… (a rubrica livre que sai) ─────────────────────────────
  const sai = aba === "rubricas" && podeGerir && params.unificar ? rubricas.find((r) => r.id === params.unificar && r.papel === null) : undefined;
  const unificar = sai && (
    <ModalDoDp2 titulo={`Unificar ${sai.codigo} · ${sai.nome} com…`} acao={unificarRubricasAction} rotulo="Unificar" fecharHref={fecharHref}>
      <input type="hidden" name="saiId" value={sai.id} />
      <Aviso tom="atencao" className="mb-4">
        Os lançamentos do mês, as rubricas fixas dos contratos e o saldo inicial das médias da {sai.codigo} passam para a rubrica que fica, e a {sai.codigo} é apagada. Os cálculos já gravados guardam o
        código antigo. Não dá para desfazer.
      </Aviso>
      <CampoForm label="A rubrica que fica" htmlFor="uni-rub-fica" required>
        <EscolhaComBusca
          id="uni-rub-fica"
          name="ficaId"
          required
          placeholder="Digite o nome ou o código…"
          opcoes={rubricas.filter((r) => r.id !== sai.id).map((r) => ({ value: r.id, label: `${r.codigo} · ${r.nome}`, descricao: NOME_DO_TIPO[r.tipo as TipoDaRubrica] ?? r.tipo, busca: r.codigo }))}
        />
      </CampoForm>
    </ModalDoDp2>
  );

  return (
    <PageContainer>
      {/* O "+ Novo" é o da aba aberta (17/12/2026, MEL-1416): nas outras duas não há o que criar. */}
      <PageHeader
        title="Rubricas"
        action={
          podeGerir && (aba === "bases" || aba === "rubricas") ? (
            <Button href={aba === "bases" ? `${daAba("bases")}&nova=1` : comParam("nova", "1")} scroll={false}>
              <Plus size={14} aria-hidden="true" />
              {aba === "bases" ? "Nova base" : "Nova rubrica"}
            </Button>
          ) : undefined
        }
      />
      <AbasDeLink abas={abas} ativa={aba} aria-label="Assuntos das rubricas" />
      {rubricas.length === 0 ? <EmptyState icon={<Landmark />} title="Nenhuma rubrica" description="As rubricas do motor aparecem aqui na primeira vez que a tela abre." /> : conteudo}
      {janela}
      {unificar}
    </PageContainer>
  );
}
