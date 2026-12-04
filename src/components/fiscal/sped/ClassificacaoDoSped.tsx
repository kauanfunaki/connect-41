"use client";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { SlideOver } from "@/components/ui/SlideOver";
import { Aviso } from "@/components/ui/Aviso";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { formatCnpj } from "@/lib/format";
import { DEFINICOES_DE_CFOP, TIPO_ITEM } from "@/lib/fiscal/sped/arquivoIcms";
import { chaveProduto, reaisExatos as reais, somar, type DocumentoEscriturado, type ProdutoFiscal } from "@/lib/fiscal/sped/local/dominio";
import { proximoADecidir, regraEmVigor } from "@/lib/fiscal/sped/local/telasDoSped";
import { Tabela } from "./TabelaDoSped";

/**
 * A Classificação do SPED local no desenho C (04/12/2026, MIG-1056, fase 2):
 * a lista dos produtos de entrada com a barra de lote no casco e, ao clicar num
 * produto, a decisão e as notas dele num painel à direita, com "Gravar" e
 * "Próximo a decidir". Quem decide é o usuário logado: a ação grava o autor.
 */
type Situacao = "pendentes" | "todos" | "decididos" | "simples";
type Executar = (acao: string, dados: Record<string, unknown>) => Promise<unknown>;

/**
 * O estado da lista por empresa, competência e abrangência. A estação remonta a
 * cada decisão gravada (a revisão muda), e o painel aberto, a busca e o recorte
 * ficam aqui para sobreviver a isso. Só o navegador escreve.
 */
const sessoes = new Map<string, { aberto: string | null; busca: string; situacao: Situacao }>();

const destinacao = (tipo: string) => TIPO_ITEM[tipo] ?? `Código ${tipo}`;
const dataCurta = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
/** As definições de CFOP de entrada, com a decidida se não estiver entre as comuns. */
function opcoesDeCfop(prefixo: string, atual: string | null | undefined): [string, string][] {
  const comuns = DEFINICOES_DE_CFOP.map(d => [d.valor, `${prefixo}${d.valor} · ${d.rotulo}`] as [string, string]);
  return atual && !DEFINICOES_DE_CFOP.some(d => d.valor === atual) ? [[atual, `${prefixo}${atual}`], ...comuns] : comuns;
}

export function ProdutosDeEntrada({ produtos, documentos, pode, competencia, chaveDaSessao, executar, onAbrirDocumento }: { produtos: ProdutoFiscal[]; documentos: DocumentoEscriturado[]; pode: boolean; competencia: string; chaveDaSessao: string; executar: Executar; onAbrirDocumento: (id: string) => void }) {
  const toast = useToast();
  const inicial = sessoes.get(chaveDaSessao) ?? { aberto: null, busca: "", situacao: produtos.some(p => !p.decidido) ? "pendentes" as const : "todos" as const };
  const [estado, setEstado] = useState(inicial);
  const mudar = (mudanca: Partial<typeof inicial>) => setEstado(e => { const novo = { ...e, ...mudanca }; sessoes.set(chaveDaSessao, novo); return novo; });
  const [marcados, setMarcados] = useState<string[]>([]), [ocupado, setOcupado] = useState(false);
  const [lote, setLote] = useState({ tipoItem: "", definicao: "", creditoPisCofins: "__manter__" });
  const fornecedores = useMemo(() => new Map(documentos.map(d => [d.emitente, d.nomeEmitente])), [documentos]);
  const contagem = { pendentes: produtos.filter(p => !p.decidido).length, decididos: produtos.filter(p => p.decidido).length, simples: produtos.filter(p => p.simples).length };
  const termo = estado.busca.trim().toLowerCase();
  const visiveis = produtos.filter(p => (estado.situacao === "todos" || estado.situacao === "pendentes" && !p.decidido || estado.situacao === "decididos" && p.decidido || estado.situacao === "simples" && p.simples)
    && (!termo || `${p.descricao} ${p.codigo} ${p.fornecedor} ${fornecedores.get(p.fornecedor) ?? ""} ${p.ncm} ${p.cfop ?? ""}`.toLowerCase().includes(termo)));
  const aberto = produtos.find(p => p.chave === estado.aberto) ?? null;
  // O próximo da lista à vista; sem nenhum nela (o recorte "Decididos"), o próximo de todos.
  const proximo = proximoADecidir(visiveis, visiveis.some(p => p.chave === estado.aberto) ? estado.aberto : null) ?? proximoADecidir(produtos, estado.aberto);
  const todosMarcados = visiveis.length > 0 && visiveis.every(p => marcados.includes(p.chave));
  const loteVazio = !lote.tipoItem && !lote.definicao && lote.creditoPisCofins === "__manter__";

  async function aplicarLote() {
    setOcupado(true);
    try {
      await executar("classificar", { chaves: marcados, classificacao: { ...(lote.tipoItem ? { tipoItem: lote.tipoItem } : {}), ...(lote.definicao ? { definicao: lote.definicao } : {}), ...(lote.creditoPisCofins !== "__manter__" ? { creditoPisCofins: lote.creditoPisCofins } : {}) }, credito: null });
      toast.success(`Decisão aplicada a ${contarItens(marcados.length, "produto", "produtos")}.`);
      setMarcados([]); setLote({ tipoItem: "", definicao: "", creditoPisCofins: "__manter__" });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível aplicar."); } finally { setOcupado(false); }
  }

  return <>
    <CascoDaTabela
      contagem={contarItens(visiveis.length, "produto", "produtos")}
      recortes={<SegmentedControl label="Situação dos produtos" active={estado.situacao} onChange={k => { mudar({ situacao: k }); setMarcados([]); }} items={[
        { key: "pendentes", label: "A decidir", contagem: contagem.pendentes },
        { key: "decididos", label: "Decididos", contagem: contagem.decididos },
        { key: "todos", label: "Todos", contagem: produtos.length },
        ...(contagem.simples ? [{ key: "simples" as const, label: "Simples Nacional", contagem: contagem.simples }] : []),
      ]} />}
      busca={<CampoDeBusca compact aria-label="Buscar produtos" placeholder="Descrição, NCM, CFOP ou fornecedor…" className="w-80 max-w-full" value={estado.busca} onChange={e => mudar({ busca: e.target.value })} />}
      lote={pode && marcados.length > 0 ? <>
        <span className="font-semibold text-fg">{contarItens(marcados.length, "marcado", "marcados")}</span>
        <Button size="sm" variant="ghost" onClick={() => setMarcados([])}>Limpar</Button>
        <Select compact aria-label="Destinação dos marcados" className="w-56" value={lote.tipoItem} onChange={e => setLote(l => ({ ...l, tipoItem: e.target.value }))}><option value="">Destinação: manter</option>{Object.entries(TIPO_ITEM).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</Select>
        <Select compact aria-label="CFOP de entrada dos marcados" className="w-56" value={lote.definicao} onChange={e => setLote(l => ({ ...l, definicao: e.target.value }))}><option value="">CFOP de entrada: manter</option>{opcoesDeCfop("x", null).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</Select>
        <Select compact aria-label="Crédito de PIS/COFINS dos marcados" className="w-56" value={lote.creditoPisCofins} onChange={e => setLote(l => ({ ...l, creditoPisCofins: e.target.value }))}><option value="__manter__">Crédito PIS/COFINS: manter</option><option value="S">Gera crédito</option><option value="N">Não gera crédito</option><option value="">Não decidido</option></Select>
        <Button size="sm" className="ml-auto" disabled={loteVazio || ocupado} loading={ocupado} loadingLabel="Aplicando…" onClick={() => void aplicarLote()}>Aplicar</Button>
      </> : undefined}
    >
      <Tabela chave={estado.busca + estado.situacao} marcada={aberto ? visiveis.indexOf(aberto) : undefined}
        colunas={[pode ? <Checkbox key="todos" aria-label="Marcar os produtos da lista" checked={todosMarcados} onChange={e => setMarcados(e.target.checked ? visiveis.map(p => p.chave) : [])} /> : "", "Produto", "NCM", "CFOP", "Ocorr.", "Destinação", "Valor", "ICMS", "Situação"]}
        linhas={visiveis.map(p => [
          <Checkbox key="s" aria-label={`Marcar ${p.descricao}`} disabled={!pode} checked={marcados.includes(p.chave)} onChange={e => setMarcados(s => e.target.checked ? [...s, p.chave] : s.filter(k => k !== p.chave))} />,
          <span key="p" className="block"><Button variant="link" onClick={() => mudar({ aberto: p.chave })} aria-haspopup="dialog">{p.descricao}</Button><span className="block text-helper text-fg-muted">{fornecedores.get(p.fornecedor) || formatCnpj(p.fornecedor)} · {p.codigo}</span></span>,
          p.ncm || "—", p.cfop ?? "A decidir", String(p.ocorrencias),
          p.decidido ? destinacao(p.tipoItem) : <span key="d" className="text-fg-muted">{destinacao(p.tipoItem)} (sugerida)</span>,
          reais(p.valor), reais(p.icms),
          <Selo key="situacao" tom={p.decidido ? "sucesso" : "atencao"}>{p.decidido ? "Decidido" : "A decidir"}</Selo>,
        ])} />
    </CascoDaTabela>
    {aberto && <DecisaoDoProduto key={aberto.chave} produto={aberto} nomeDoFornecedor={fornecedores.get(aberto.fornecedor)} documentos={documentos} pode={pode} competencia={competencia} proximo={proximo}
      onProximo={() => mudar({ aberto: proximo })} onFechar={() => mudar({ aberto: null })}
      onAbrirDocumento={id => { mudar({ aberto: null }); onAbrirDocumento(id); }}
      gravar={async dados => { await executar("classificar", { chaves: [aberto.chave], ...dados }); toast.success("Decisão gravada."); }} />}
  </>;
}

/** O painel da decisão de um produto: os campos, as notas dele e os dois botões. */
function DecisaoDoProduto({ produto: p, nomeDoFornecedor, documentos, pode, competencia, proximo, onProximo, onFechar, onAbrirDocumento, gravar }: { produto: ProdutoFiscal; nomeDoFornecedor?: string; documentos: DocumentoEscriturado[]; pode: boolean; competencia: string; proximo: string | null; onProximo: () => void; onFechar: () => void; onAbrirDocumento: (id: string) => void; gravar: (dados: Record<string, unknown>) => Promise<void> }) {
  const [erro, setErro] = useState<string | null>(null), [pendente, setPendente] = useState(false);
  const c = p.classificacao;
  const prefixo = p.cfop?.[0] ?? "x";
  const notas = p.documentos.flatMap(id => {
    const doc = documentos.find(d => d.id === id);
    const itens = doc?.itens.filter(i => chaveProduto(doc.emitente, i.codigo) === p.chave) ?? [];
    return doc && itens.length ? [{ doc, quantidade: itens.length === 1 ? itens[0].quantidade : `${itens.length} itens`, valor: itens.map(i => i.valor), icms: itens.map(i => i.icms.valor ?? "0") }] : [];
  });
  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), texto = (k: string) => String(f.get(k) ?? "").trim();
    const credito = texto("credito"), restaurar = f.has("restaurarCredito");
    setPendente(true); setErro(null);
    try {
      await gravar({ classificacao: { tipoItem: texto("tipoItem"), definicao: texto("definicao") || null, creditoPisCofins: texto("creditoPisCofins"), observacao: texto("observacao") }, credito: restaurar || !credito || credito === (p.creditoDecidido ?? "") ? null : credito.includes(",") ? credito.replace(/\./g, "").replace(",", ".") : credito, restaurarCredito: restaurar });
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível gravar."); } finally { setPendente(false); }
  }
  return <SlideOver open title={p.descricao} onClose={() => { if (!pendente) onFechar(); }} width="max-w-lg" fundo="leve">
    <div className="space-y-5 p-5">
      <p className="text-ui text-fg-secondary">{nomeDoFornecedor ? `${nomeDoFornecedor} · ` : ""}{formatCnpj(p.fornecedor)} · {p.codigo} · NCM {p.ncm || "não informado"}</p>
      <form onSubmit={salvar} className="space-y-4">
        <fieldset disabled={!pode || pendente} className="grid gap-4 sm:grid-cols-2">
          <CampoForm label="Destinação" htmlFor="decisao-destinacao"><Select id="decisao-destinacao" name="tipoItem" defaultValue={c?.tipoItem ?? p.tipoItem}>{Object.entries(TIPO_ITEM).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</Select></CampoForm>
          <CampoForm label="CFOP de entrada" htmlFor="decisao-cfop"><Select id="decisao-cfop" name="definicao" defaultValue={c?.definicao ?? ""}><option value="">Pelo de-para{p.cfop && !c?.definicao ? ` (${p.cfop})` : ""}</option>{opcoesDeCfop(prefixo, c?.definicao).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</Select></CampoForm>
          <CampoForm label="Crédito PIS/COFINS" htmlFor="decisao-pis-cofins"><Select id="decisao-pis-cofins" name="creditoPisCofins" defaultValue={c?.creditoPisCofins ?? ""}><option value="">Não decidido</option><option value="S">Gera crédito</option><option value="N">Não gera crédito</option></Select></CampoForm>
          <CampoForm label={competencia.length === 4 ? "Crédito de ICMS do ano" : "Crédito de ICMS"} htmlFor="decisao-icms" helper={`Nos documentos: ${reais(p.icms)}`}><Input id="decisao-icms" name="credito" inputMode="decimal" placeholder={p.creditoDecidido === null ? "Vazio: o dos documentos" : undefined} defaultValue={p.creditoDecidido ?? ""} /></CampoForm>
          {p.creditoDecidido !== null && <div className="sm:col-span-2"><Checkbox name="restaurarCredito" label="Voltar ao ICMS dos documentos" /></div>}
          <CampoForm label="Observação" htmlFor="decisao-observacao" className="sm:col-span-2"><Input id="decisao-observacao" name="observacao" defaultValue={c?.observacao ?? ""} /></CampoForm>
        </fieldset>
        {erro && <Aviso tom="perigo">{erro}</Aviso>}
        <div className="flex flex-wrap gap-2">
          {pode && <Button type="submit" size="sm" loading={pendente} loadingLabel="Gravando…">Gravar</Button>}
          <Button type="button" size="sm" variant="secondary" disabled={!proximo || pendente} title={proximo ? undefined : "Nenhum outro produto a decidir"} onClick={onProximo}>Próximo a decidir</Button>
        </div>
      </form>
      <section aria-labelledby="notas-do-produto" className="space-y-2">
        <h2 id="notas-do-produto" className="text-label font-semibold text-fg">Notas do produto</h2>
        <Tabela colunas={["Nota", "Emissão", "Qtd", "Valor do item", "ICMS", ""]} linhas={notas.map(n => [n.doc.numero, dataCurta(n.doc.emitidoEm), n.quantidade, reais(somar(n.valor)), reais(somar(n.icms)), <Button key="abrir" size="xs" variant="ghost" onClick={() => onAbrirDocumento(n.doc.id)}>Abrir</Button>])} />
      </section>
    </div>
  </SlideOver>;
}

/** "A regra em vigor": por CFOP de entrada, a destinação atribuída e o que ela cobre. */
export function RegraEmVigor({ produtos }: { produtos: ProdutoFiscal[] }) {
  const regra = regraEmVigor(produtos);
  return <Tabela colunas={["CFOP", "Destinação atribuída", "Itens", "Ocorr.", "Valor", "ICMS"]} linhas={regra.map(r => [r.cfop ?? "A decidir", destinacao(r.tipoItem), String(r.itens), String(r.ocorrencias), reais(r.valor), reais(r.icms)])} />;
}
