"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { Selo } from "@/components/ui/Selo";
import { SlideOver } from "@/components/ui/SlideOver";
import { Aviso } from "@/components/ui/Aviso";
import { BotaoDaDica } from "@/components/dre/BotaoDaDica";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { ConfiguracaoDoContabil } from "./ConfiguracaoDoContabil";
import { EditorDeRegra, CampoConta } from "./EditorDeRegra";
import { ImportacaoDeRegras } from "./ImportacaoDeRegras";
import { FiltrosContabeis, TabelaContabil } from "./TabelaContabil";
import { moeda } from "@/lib/financeiro/formato";
import { formatCnpj } from "@/lib/format";
import type { PainelDoContabil } from "@/lib/contabil/servidor";
import { TIPOS_DA_ENTRADA, ROTULO_DA_ORIGEM, type Regra } from "@/lib/contabil/lancamentos";
import { filtrarLancamentos, type FiltrosContabeis as Filtros } from "@/lib/contabil/navegacao";
import { sugestaoEmLote } from "@/lib/contabil/sugestoesEmLote";
import { chaveDaPendencia, percentualDaSemelhanca, proximaPendencia } from "@/lib/contabil/pendencias";
import { TirarDaContabilidade, type PendenciaParaTirar } from "./TirarDaContabilidade";
import { HistoricosDaDominio } from "./HistoricosDaDominio";
import { historicoNaDominio } from "@/lib/contabil/historicos";
import { arquivosParaADominio } from "@/lib/contabil/paraADominio";
import type { PendenciaNaTela } from "@/lib/contabil/servidor";
import { removerRegra, deixarDeFora, reativarRegra, salvarCfopConta, confirmarSugestoes, type ResultadoDoContabil } from "@/app/(app)/sped-contabil/actions";

const TIPOS = TIPOS_DA_ENTRADA.map((t) => [t, t] as const);
const SITUACOES = [["pronta", "Prontas"], ["pendente", "Pendentes"], ["fora", "Fora dos lançamentos"], ["dominio", "Já na Domínio"]] as const;
const NA_DOMINIO = { sped: "No SPED dela", relatorio: "No relatório dela" } as const;
const TOM_DA_SITUACAO = { pronta: "sucesso", pendente: "atencao", fora: "neutro", dominio: "marca" } as const;
type Edicao = Partial<Regra> & { id?: string };
export function DeparaWorkspace({ painel: p, empresaId, mes, secao, filtros: f, podeAgir, permiteExcluir, daMatriz }: { painel: PainelDoContabil; empresaId: string; mes: string; secao: string; filtros: Filtros; podeAgir: boolean; permiteExcluir: boolean; daMatriz: string | null }) {
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  // A pendência aberta no painel (desenho B do MIG-1085): a chave dela, para andar à próxima.
  const [aberta, setAberta] = useState<string | null>(null);
  const [tirando, setTirando] = useState<PendenciaParaTirar | null>(null);
  const [importando, setImportando] = useState(false);
  const [cfops, setCfops] = useState(false);
  const [revisao, setRevisao] = useState(false);
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const { dialog, requestConfirm } = useConfirm();
  const q = (f.q ?? "").trim().toLowerCase();
  const contem = (...valores: string[]) => !q || valores.some((v) => v.toLowerCase().includes(q));
  const resultado = (r: ResultadoDoContabil) => { if (r.ok) { toast.success(r.mensagem); router.refresh(); } else toast.error(r.erro); };
  const agir = (fn: () => Promise<ResultadoDoContabil>) => iniciar(async () => resultado(await fn()));
  const csv = (conteudo: string) => "/api/contabil/regras?" + new URLSearchParams({ empresa: empresaId, mes, conteudo });
  const exportar = (tipo: string, formato: string) => "/api/contabil/lancamentos?" + new URLSearchParams({ empresa: empresaId, mes, tipo, formato, q: f.q ?? "", cfop: f.cfop ?? "", origem: f.origem ?? "", imobilizado: f.imobilizado ?? "" });
  const regras = p.regras.filter((r) => contem(r.nomeFornecedor, r.cnpjFornecedor, r.cfop, r.contaDebito, r.contaCredito, r.historico));
  const entradas = p.entradas.filter((e) => contem(e.nome, e.cnpj, e.numero) && (!f.tipo || e.tipo === f.tipo) && (!f.cfop || e.cfops.includes(f.cfop)) && (!f.situacao || p.situacoes[e.chave] === f.situacao));
  const pendencias = p.pendencias.filter((e) => contem(e.nomeFornecedor, e.cnpjFornecedor, e.cfop) && (!f.tipo || e.tipos.includes(f.tipo as typeof TIPOS_DA_ENTRADA[number])) && (!f.cfop || e.cfop === f.cfop));
  const lancamentos = filtrarLancamentos(p.lancamentos, f);
  const descricoes = new Map(p.historicos.map((h) => [h.codigo, h.descricao]));
  const regraDaPendencia = (e: PendenciaNaTela): Edicao => ({ ...(p.regras.find((r) => r.cnpjFornecedor === e.cnpjFornecedor && r.cfop === e.cfop) ?? {}), cnpjFornecedor: e.cnpjFornecedor, cfop: e.cfop, nomeFornecedor: e.nomeFornecedor, contaDebito: p.regras.find((r) => r.cnpjFornecedor === e.cnpjFornecedor && r.cfop === e.cfop)?.contaDebito || (p.cfopContas.find((c) => c.cfop === e.cfop)?.contaDebito ?? ""), contaCredito: p.regras.find((r) => r.cnpjFornecedor === e.cnpjFornecedor && r.cfop === e.cfop)?.contaCredito || (e.sugestao?.reduzido ?? "") });
  const abrirPendencia = (e: PendenciaNaTela | null) => { if (!e) { setEdicao(null); setAberta(null); return; } setEdicao(regraDaPendencia(e)); setAberta(chaveDaPendencia(e)); };
  const pendenciaAberta = aberta ? pendencias.find((e) => chaveDaPendencia(e) === aberta) ?? null : null;
  const seguinte = aberta ? proximaPendencia(pendencias, aberta) : null;
  const porCfop = [...new Set(p.entradas.flatMap((e) => e.cfops))].sort().map((v) => [v, v] as const);
  const nova = <Button size="sm" onClick={() => setEdicao({})}>Nova regra</Button>;
  const fornecedor = (nome: string, cnpj: string) => <span className="block max-w-64"><span className="block font-medium text-fg">{nome || "Fornecedor sem nome"}</span><span className="block text-helper text-fg-muted">{cnpj.length === 14 ? formatCnpj(cnpj) : cnpj || "Sem CPF/CNPJ"}</span></span>;
  return <div className="space-y-4 min-w-0">
    {daMatriz && <p className="text-helper text-fg-secondary">Regras, plano e contas compartilhados com a matriz: {daMatriz}.</p>}
    {secao === "visao" && <>
      <dl className="grid grid-cols-2 xl:grid-cols-4 gap-4 border-y border-border py-4">{[["Notas de entrada", String(p.conferencia.entradas)], ...(p.conta.incluirOQueADominioTem ? [] : [["Já na Domínio", String(p.conta.naDominioPeloSped + p.conta.naDominioPeloRelatorio)]]), ["Prontas", String(p.conferencia.lancadas)], ["Pendentes", String(p.conferencia.pendentes)], ["Fora dos lançamentos", String(p.conferencia.fora)]].map(([nome, v]) => <div key={nome}><dt className="text-helper text-fg-secondary">{nome}</dt><dd className="mt-1 text-title tabular-nums font-semibold">{v}</dd></div>)}</dl>
      <div className="grid gap-4 sm:grid-cols-2 text-label"><div><p className="text-fg-secondary">Valor das entradas</p><p className="font-semibold tabular-nums mt-1">{moeda(p.conferencia.centavos)}</p></div><div><p className="text-fg-secondary">De-para e plano</p><p className="mt-1">{p.regras.length} regras · {p.configuracao.contasNoPlano} contas</p></div></div>
      {!p.entradas.length && <Aviso tom="info">Este mês ainda não tem notas de entrada. Você pode cadastrar regras e configurar o plano de contas.</Aviso>}
      {!p.configuracao.contasNoPlano && <Aviso tom="info">Carregue o plano em Plano e contas para consultar descrições e receber sugestões.</Aviso>}
      {!!p.conferencia.semCfop && <Aviso tom="atencao">{p.conferencia.semCfop} nota(s) sem CFOP no acervo. Para elas são usadas as regras gerais do fornecedor; a identificação de imobilizado depende do CFOP.</Aviso>}
    </>}
    {secao === "entradas" && <>
      <FiltrosContabeis filtros={[{ chave: "tipo", nome: "Documento", opcoes: TIPOS }, { chave: "cfop", nome: "CFOP", opcoes: porCfop }, { chave: "situacao", nome: "Situação", opcoes: SITUACOES }]} />
      <TabelaContabil colunas={["Documento", "Fornecedor", "CFOP", "Data", "Valor", "Na Domínio", "Situação", ""]} linhas={entradas.map((e) => ({ id: e.chave, celulas: [e.tipo + " " + e.numero, fornecedor(e.nome, e.cnpj), e.cfops.join(", ") || "Sem CFOP", e.data.split("-").reverse().join("/"), moeda(e.centavos), p.dominio.origem[e.chave] ? NA_DOMINIO[p.dominio.origem[e.chave]] : "Não", <Selo key="s" tom={TOM_DA_SITUACAO[p.situacoes[e.chave] ?? "fora"]}>{e.cancelada ? "Cancelada" : e.centavos === 0 ? "Valor zero" : SITUACOES.find(([id]) => id === p.situacoes[e.chave])?.[1]}</Selo>, <Button key="abrir" size="xs" variant="link" href={"/documentos-fiscais/" + e.documentoId}>Abrir nota</Button>] }))} />
    </>}
    {secao === "pendencias" && <>
      <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" href={csv("pendencias")} download>Baixar pendências</Button>{podeAgir && <><Button size="sm" variant="secondary" onClick={() => setImportando(true)}>Importar preenchidas</Button><Button size="sm" variant="secondary" onClick={() => setRevisao(true)}>Revisar sugestões em lote</Button></>}</div>
      <FiltrosContabeis filtros={[{ chave: "tipo", nome: "Documento", opcoes: TIPOS }, { chave: "cfop", nome: "CFOP", opcoes: porCfop }]} />
      <TabelaContabil vazio="Nenhuma pendência neste filtro." colunas={["Fornecedor", "CFOP", "Notas", "Valor", "Situação", "Conta sugerida no plano", ""]} linhas={pendencias.map((e) => ({ id: chaveDaPendencia(e), celulas: [fornecedor(e.nomeFornecedor, e.cnpjFornecedor), e.cfop || "Sem CFOP", String(e.qtd), moeda(e.centavos), <Selo key="s" tom="perigo">{e.cadastradaSemConta ? "Cadastrado sem conta" : "Fora do de-para"}</Selo>, e.sugestao ? <span key="sug" className="flex flex-wrap items-center gap-1"><span title={e.sugestao.classificacao}>{e.sugestao.reduzido} · {e.sugestao.nome}</span><Selo tom="marca" dica="Semelhança do nome do fornecedor com o da conta no plano">{percentualDaSemelhanca(e.sugestao.semelhanca)}</Selo></span> : <span key="sug" className="text-fg-muted">Sem conta parecida</span>, podeAgir && <Button key="editar" size="xs" variant="secondary" onClick={() => abrirPendencia(e)}>Notas e regra</Button>] }))} />
    </>}
    {secao === "regras" && <>
      <div className="flex flex-wrap gap-2">{podeAgir && nova}<Button size="sm" variant="secondary" href={csv("regras")} download>Exportar regras</Button>{podeAgir && <Button size="sm" variant="secondary" onClick={() => setImportando(true)}>Importar regras</Button>}<Button size="sm" variant="secondary" onClick={() => setCfops(true)}>Débito por CFOP</Button></div>
      <FiltrosContabeis />
      <TabelaContabil colunas={["Fornecedor", "CFOP", "Débito / crédito", "Histórico", "Situação", "Por", "Ações"]} linhas={regras.map((r) => ({ id: r.id, celulas: [fornecedor(r.nomeFornecedor, r.cnpjFornecedor), r.cfop || "Todos", <span key="contas" title={r.debitoNome + " / " + r.creditoNome}>{r.contaDebito || "Modelo"} / {r.contaCredito || "—"}</span>, <span key="hist" className="block max-w-60 break-words" title={r.codigoHistorico ? historicoNaDominio(r.codigoHistorico, r.historico, descricoes) : undefined}>{r.codigoHistorico && r.codigoHistorico + " · "}{r.historico || "Padrão"}</span>, <span key="situacao" className="block max-w-56">{r.desconsiderar ? <Selo>Fora</Selo> : r.foraDoPlano ? <Selo tom="atencao">Conta fora do plano</Selo> : <Selo>Ativa</Selo>}{r.desconsiderar && <span className="block text-helper text-fg-muted">{!r.cnpjFornecedor ? "Todo o CFOP" : "Só este fornecedor"}{r.motivoDesconsiderar ? " · " + r.motivoDesconsiderar : ""}</span>}</span>, <span key="por" className="block max-w-40 text-helper text-fg-secondary">{r.atualizadaPor || "—"}<span className="block text-fg-muted">{r.atualizadaEm.slice(0, 10).split("-").reverse().join("/")}</span></span>, podeAgir && <span key="acoes" className="flex flex-wrap gap-1"><Button size="xs" variant="secondary" disabled={pendente} onClick={() => setEdicao(r)}>Editar</Button><Button size="xs" variant="ghost" disabled={pendente} onClick={() => agir(() => r.desconsiderar ? reativarRegra({ empresa: empresaId, id: r.id }) : deixarDeFora({ empresa: empresaId, cnpjFornecedor: r.cnpjFornecedor, cfop: r.cfop, nomeFornecedor: r.nomeFornecedor }))}>{r.desconsiderar ? "Reativar" : "Deixar de fora"}</Button>{permiteExcluir && <Button size="xs" variant="ghost" disabled={pendente} onClick={() => requestConfirm({ title: "Remover regra?", description: "As notas voltam a ser avaliadas sem esta regra.", confirmLabel: "Remover", destructive: true }, async () => { const x = await removerRegra({ empresa: empresaId, id: r.id }); if (!x.ok) throw new Error(x.erro); resultado(x); })}>Remover</Button>}</span>] }))} />
    </>}
    {secao === "lancamentos" && <>
      <FiltrosContabeis filtros={[{ chave: "tipo", nome: "Documento", opcoes: TIPOS }, { chave: "cfop", nome: "CFOP", opcoes: porCfop }, { chave: "origem", nome: "Origem da conta", opcoes: Object.entries(ROTULO_DA_ORIGEM) }, { chave: "imobilizado", nome: "Imobilizado", opcoes: [["1", "Somente imobilizado"]] }]} />
      <ParaADominio painel={p} lancamentos={filtrarLancamentos(p.lancamentos, { ...f, tipo: undefined })} exportar={exportar} />
      <p className="text-label font-medium">{lancamentos.length} lançamento(s) na lista · {moeda(lancamentos.reduce((s, l) => s + l.centavos, 0))}</p>
      <TabelaContabil colunas={["Data", "Nota", "Fornecedor", "Débito", "Crédito", "Valor", "Histórico"]} linhas={lancamentos.map((l) => ({ id: l.chave, celulas: [l.data.split("-").reverse().join("/"), l.tipo + " " + l.numero, fornecedor(l.nomeFornecedor, l.cnpjFornecedor), <span key="d" title={l.debitoNome}>{l.debito}{l.imobilizado && <Selo>Imobilizado</Selo>}</span>, <span key="c" title={l.creditoNome}>{l.credito}{l.origemDoCredito.startsWith("plano") && <Selo tom="atencao">Conferir</Selo>}</span>, moeda(l.centavos), <span key="h" className="block min-w-48 max-w-96 break-words">{l.historico}</span>] }))} />
    </>}
    {secao === "historicos" && <HistoricosDaDominio empresaId={empresaId} historicos={p.historicos} carregadosEm={p.configuracao.historicosCarregadosEm} podeAgir={podeAgir} daMatriz={daMatriz} />}
    {secao === "configuracao" && <>
      <ConfiguracaoDoContabil empresaId={empresaId} configuracao={p.configuracao} podeAgir={podeAgir} daMatriz={null} />
      <h3 className="text-card-title font-semibold">Consultar plano de contas</h3><FiltrosContabeis />
      <TabelaContabil colunas={["Reduzido", "Classificação", "Nome", "Tipo"]} linhas={p.contas.filter((c) => contem(c.reduzido, c.classificacao, c.nome)).map((c) => ({ id: c.reduzido, celulas: [c.reduzido, c.classificacao, c.nome, c.analitica ? "Analítica" : "Sintética"] }))} />
    </>}
    {edicao && <EditorDeRegra key={aberta ?? "regra"} empresaId={empresaId} mes={mes} inicial={edicao} contas={p.contas} notas={p.entradas} historicos={p.historicos} fechar={() => abrirPendencia(null)}
      pendencia={pendenciaAberta ? { sugestao: pendenciaAberta.sugestao, aoGravar: seguinte ? () => abrirPendencia(seguinte) : undefined, proxima: seguinte ? () => abrirPendencia(seguinte) : undefined, naoVai: () => setTirando(pendenciaAberta) } : undefined} />}
    {tirando && <TirarDaContabilidade empresaId={empresaId} pendencia={tirando} fechar={() => setTirando(null)} depois={() => { setTirando(null); abrirPendencia(seguinte); }} />}
    {importando && <ImportacaoDeRegras empresaId={empresaId} fechar={() => setImportando(false)} />}
    {cfops && <CfopContas painel={p} empresaId={empresaId} podeAgir={podeAgir} permiteExcluir={permiteExcluir} fechar={() => setCfops(false)} />}
    {revisao && <RevisaoDeSugestoes painel={p} empresaId={empresaId} mes={mes} fechar={() => setRevisao(false)} />}
    {dialog}
  </div>;
}

function CfopContas({ painel, empresaId, podeAgir, permiteExcluir, fechar }: { painel: PainelDoContabil; empresaId: string; podeAgir: boolean; permiteExcluir: boolean; fechar: () => void }) {
  const [cfop, setCfop] = useState("");
  const [contaDebito, setConta] = useState("");
  const [observacao, setObs] = useState("");
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  const router = useRouter();
  const toast = useToast();
  const salvar = (c: { cfop: string; contaDebito: string; observacao: string }, remover = false) => iniciar(async () => {
    const r = await salvarCfopConta({ empresa: empresaId, ...c, remover });
    if (!r.ok) { setErro(r.erro); return; } setErro(""); toast.success(r.mensagem); router.refresh();
  });
  return <SlideOver open onClose={fechar} title="Sugestão de débito por CFOP" width="max-w-2xl"><div className="space-y-4">
    {podeAgir && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); salvar({ cfop, contaDebito, observacao }); }}><label className="grid gap-1 text-label">CFOP<Input value={cfop} maxLength={4} onChange={(e) => setCfop(e.target.value.replace(/\D/g, ""))} /></label><CampoConta nome="Conta de débito" valor={contaDebito} mudar={setConta} contas={painel.contas} /><label className="grid gap-1 text-label">Observação<Input value={observacao} maxLength={500} onChange={(e) => setObs(e.target.value)} /></label><div className="flex items-center gap-1"><Button type="submit" size="sm" loading={pendente}>Salvar CFOP</Button><BotaoDaDica rotulo="a sugestão por CFOP" dica="Preenche o débito ao cadastrar uma regra. O lançamento continua exigindo a confirmação da regra de fornecedor." /></div></form>}
    {erro && <Aviso tom="perigo">{erro}</Aviso>}
    <TabelaContabil local pesquisar colunas={["CFOP", "Débito", "Observação", ""]} linhas={painel.cfopContas.map((c) => ({ id: c.id, celulas: [c.cfop, c.contaDebito, c.observacao, podeAgir && <span key="acoes" className="flex gap-1"><Button size="xs" variant="secondary" onClick={() => { setCfop(c.cfop); setConta(c.contaDebito); setObs(c.observacao); }}>Editar</Button>{permiteExcluir && <Button size="xs" variant="ghost" disabled={pendente} onClick={() => salvar(c, true)}>Remover</Button>}</span>] }))} />
  </div></SlideOver>;
}

function RevisaoDeSugestoes({ painel: p, empresaId, mes, fechar }: { painel: PainelDoContabil; empresaId: string; mes: string; fechar: () => void }) {
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  const router = useRouter(); const toast = useToast();
  const candidatas = p.pendencias.filter((x) => sugestaoEmLote(x, p.cfopContas, p.configuracao.modelos) !== null);
  return <SlideOver open onClose={fechar} title="Revisar sugestões" width="max-w-3xl"><div className="space-y-4"><Aviso tom="info">Confira fornecedor, débito e crédito antes de selecionar. Nomes semelhantes podem pertencer a fornecedores diferentes.</Aviso>
    <TabelaContabil local pesquisar colunas={["Selecionar", "Fornecedor / CFOP", "Débito", "Crédito sugerido", "Semelhança"]} linhas={candidatas.map((x) => { const chave = x.cnpjFornecedor + "|" + x.cfop; return { id: chave, celulas: [<Checkbox key="s" aria-label={"Confirmar sugestão de " + x.nomeFornecedor + " CFOP " + x.cfop} checked={selecionadas.includes(chave)} onChange={(e) => setSelecionadas((s) => e.target.checked ? [...s, chave] : s.filter((k) => k !== chave))} />, x.nomeFornecedor + " / " + (x.cfop || "Sem CFOP"), sugestaoEmLote(x, p.cfopContas, p.configuracao.modelos)!.rotuloDebito, x.sugestao!.reduzido + " · " + x.sugestao!.nome, Math.round(x.sugestao!.semelhanca * 100) + "%"] }; })} />
    {erro && <Aviso tom="perigo">{erro}</Aviso>}
    <Button disabled={!selecionadas.length || selecionadas.length > 500} loading={pendente} onClick={() => iniciar(async () => { const r = await confirmarSugestoes({ empresa: empresaId, mes, selecionadas: selecionadas.map((s) => { const [cnpj, cfop] = s.split("|"); const pendencia = candidatas.find((p) => p.cnpjFornecedor === cnpj && p.cfop === cfop)!; const atual = sugestaoEmLote(pendencia, p.cfopContas, p.configuracao.modelos)!; return { cnpj, cfop, credito: atual.credito, referenciaDebito: atual.referenciaDebito }; }) }); if (!r.ok) { setErro(r.erro); return; } toast.success(r.mensagem); router.refresh(); fechar(); })}>Confirmar {selecionadas.length} sugestão(ões)</Button>
  </div></SlideOver>;
}

const CODIGO_DO_TIPO = { "NF-e": "nfe", "CT-e": "cte", "NFS-e": "nfse" } as const;

/**
 * A faixa "Para a Domínio" (18/12/2026, MIG-1085, desenho B do Relatório de
 * lançamentos): um arquivo por tipo, com o que vai e se a Domínio aceita, antes
 * de baixar. Os números seguem os filtros da lista (menos o tipo), como o arquivo.
 */
function ParaADominio({ painel: p, lancamentos, exportar }: { painel: PainelDoContabil; lancamentos: PainelDoContabil["lancamentos"]; exportar: (tipo: string, formato: string) => string }) {
  const plano = p.contas.length ? new Set(p.contas.map((c) => c.reduzido)) : null;
  const historicos = p.historicos.length ? new Set(p.historicos.map((h) => h.codigo)) : null;
  const arquivos = arquivosParaADominio(lancamentos, p.pendencias, plano, historicos);
  return <Card as="section" aria-label="Para a Domínio" className="p-4 space-y-3">
    <h3 className="text-card-title font-semibold">Para a Domínio</h3>
    {!p.configuracao.modelos.codigoFilial && <Aviso tom="atencao">A empresa não tem o código da filial na Domínio (cadastro da empresa, aba SPED): a coluna Matriz/Filial vai em branco.</Aviso>}
    <ul className="divide-y divide-border">
      {arquivos.map((a) => <li key={a.tipo} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
        <span className="min-w-0 flex-1 text-label"><strong className="text-fg">{a.tipo}</strong> <span className="text-fg-secondary tabular-nums">· {a.qtd} lançamento(s) · {moeda(a.centavos)}</span> <Selo tom={a.tom}>{a.frase}</Selo></span>
        {a.pronto ? <span className="flex gap-1">
          <Button size="xs" variant="secondary" href={exportar(CODIGO_DO_TIPO[a.tipo], "txt")} download>TXT</Button>
          <Button size="xs" variant={a.tom === "sucesso" ? "primary" : "secondary"} href={exportar(CODIGO_DO_TIPO[a.tipo], "xlsx")} download>Planilha</Button>
        </span> : <span className="flex gap-1">
          <Button size="xs" variant="secondary" disabled>TXT</Button>
          <Button size="xs" variant="secondary" disabled>Planilha</Button>
        </span>}
      </li>)}
    </ul>
  </Card>;
}
