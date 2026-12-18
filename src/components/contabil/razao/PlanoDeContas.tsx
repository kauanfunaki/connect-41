"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Pencil, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Modal } from "@/components/ui/Modal";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormFooter } from "@/components/ui/FormFooter";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { useToast } from "@/components/ui/Toast";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { aplicarMascara, conferirClassificacao, MASCARA_PADRAO, naturezaPadrao, ROTULO_DA_NATUREZA, type Natureza } from "@/lib/contabil/razao/plano";
import type { ContaNaTela } from "@/lib/contabil/razao/tipos";
import { importarPlano, mudarSituacaoDasContas, salvarConta, salvarMascara, type ResultadoDoRazao } from "@/app/(app)/contabil/lancamentos/actions";

const dataBr = (key: string) => key.split("-").reverse().join("/");

/**
 * O plano de contas único da empresa (18/12/2026, MEL-894): máscara, carga do
 * plano exportado da Domínio, cadastro de conta e a situação em lote. Fica na
 * matriz e vale para as filiais, como o de-para.
 */
export function PlanoDeContas({
  empresaId, mascara, importadoEm, contas, podeAgir, daMatriz,
}: { empresaId: string; mascara: string | null; importadoEm: string | null; contas: ContaNaTela[]; podeAgir: boolean; daMatriz: string | null }) {
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [busca, setBusca] = useState("");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [desde, setDesde] = useState("");
  const [editando, setEditando] = useState<ContaNaTela | "nova" | null>(null);
  const [novaMascara, setNovaMascara] = useState(mascara ?? MASCARA_PADRAO);
  const arquivo = useRef<HTMLInputElement>(null);
  const depois = (r: ResultadoDoRazao) => (r.ok ? toast.success(r.mensagem) : toast.error(r.erro));

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t) return contas;
    return contas.filter((c) => c.classificacao.includes(t) || c.descricao.toLowerCase().includes(t) || (c.reduzido ?? "") === t);
  }, [busca, contas]);
  const semReduzido = contas.filter((c) => c.analitica && !c.reduzido).length;

  function enviarPlano(lista: FileList | null) {
    const f = lista?.[0];
    if (!f) return;
    const dados = new FormData();
    dados.set("empresa", empresaId);
    dados.set("arquivo", f);
    iniciar(async () => { depois(await importarPlano(dados)); if (arquivo.current) arquivo.current.value = ""; });
  }
  function situacao(ativa: boolean) {
    iniciar(async () => {
      const r = await mudarSituacaoDasContas({ empresa: empresaId, ids: [...marcadas], ativa, desde: desde || null });
      depois(r);
      if (r.ok) setMarcadas(new Set());
    });
  }
  const marcar = (id: string, sim: boolean) => setMarcadas((m) => { const n = new Set(m); if (sim) n.add(id); else n.delete(id); return n; });
  const todasMarcadas = visiveis.length > 0 && visiveis.every((c) => marcadas.has(c.id));

  return (
    <div className="space-y-4">
      <SecaoDaTela
        id="plano-unico"
        titulo="Plano de contas da empresa"
        descricao={daMatriz ? `O plano é da matriz, ${daMatriz}, e vale para as filiais.` : "A base do razão próprio. A mesma carga alimenta o de-para do SPED."}
        acao={podeAgir ? (
          <>
            <input ref={arquivo} type="file" accept=".xlsx,.csv,.txt" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => enviarPlano(e.target.files)} />
            <Button variant="secondary" size="sm" disabled={pendente} onClick={() => arquivo.current?.click()}><Upload size={14} aria-hidden /> {contas.length ? "Enviar plano atualizado" : "Enviar plano da Domínio"}</Button>
          </>
        ) : undefined}
      >
        <ParesRotuloValor disposicao="grade" pares={[
          { rotulo: "Contas", valor: contarItens(contas.length, "conta", "contas") },
          { rotulo: "Máscara", valor: mascara ?? "Ainda não definida" },
          { rotulo: "Carregado da Domínio", valor: importadoEm ?? "Ainda não carregado" },
          { rotulo: "Analíticas sem código reduzido", valor: semReduzido ? <Selo tom="atencao">{semReduzido}</Selo> : "Nenhuma" },
        ]} />
        {podeAgir && (
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); iniciar(async () => depois(await salvarMascara({ empresa: empresaId, mascara: novaMascara }))); }}>
            <CampoForm label="Máscara" htmlFor="plano-mascara" className="w-56" dica="Grupos de 9 separados por ponto. Toda conta do plano precisa caber nela.">
              <Input id="plano-mascara" compact value={novaMascara} onChange={(e) => setNovaMascara(e.target.value)} />
            </CampoForm>
            <Button type="submit" variant="secondary" size="sm" disabled={pendente || novaMascara === (mascara ?? "")}>Salvar máscara</Button>
          </form>
        )}
      </SecaoDaTela>

      <CascoDaTabela
        contagem={contarItens(visiveis.length, "conta", "contas")}
        busca={<CampoDeBusca value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar conta" placeholder="Classificação, descrição ou reduzido" className="w-72 max-w-full" />}
        acoes={podeAgir ? <Button size="sm" onClick={() => setEditando("nova")}><Plus size={14} aria-hidden /> Nova conta</Button> : undefined}
      >
        {visiveis.length === 0 ? (
          <EmptyState title={contas.length ? "Nenhuma conta encontrada" : "Plano ainda vazio"} description={contas.length ? "Tente outra busca." : "Envie o plano exportado da Domínio (.xlsx ou .csv) ou cadastre as contas."} />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  {podeAgir && <th className={COLUNA_PELO_CONTEUDO}><Checkbox aria-label="Marcar todas" checked={todasMarcadas} onChange={(e) => setMarcadas(e.target.checked ? new Set(visiveis.map((c) => c.id)) : new Set())} /></th>}
                  <th className={COLUNA_PELO_CONTEUDO}>Classificação</th>
                  <th>Descrição</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Reduzido</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Natureza</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  {podeAgir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {visiveis.map((c) => (
                  <tr key={c.id}>
                    {podeAgir && <td className={COLUNA_PELO_CONTEUDO}><Checkbox aria-label={`Marcar ${c.classificacao}`} checked={marcadas.has(c.id)} onChange={(e) => marcar(c.id, e.target.checked)} /></td>}
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c.classificacao}</td>
                    <td><TextoDaCelula linhas={2} largura="max-w-96" className={c.analitica ? "" : "font-semibold"}>{c.descricao}</TextoDaCelula></td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c.reduzido ?? <span className="text-fg-muted">—</span>}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{c.analitica ? "Analítica" : "Sintética"}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{ROTULO_DA_NATUREZA[c.natureza]}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      {c.ativa ? <Selo tom="sucesso">Ativa{c.situacaoDesde ? ` desde ${dataBr(c.situacaoDesde)}` : ""}</Selo> : <Selo tom="neutro">Inativa{c.situacaoDesde ? ` desde ${dataBr(c.situacaoDesde)}` : ""}</Selo>}
                    </td>
                    {podeAgir && <td className={COLUNA_PELO_CONTEUDO}><Button variant="secondary" size="xs" onClick={() => setEditando(c)}><Pencil size={11} aria-hidden /> Editar</Button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>

      <BulkActionBar count={marcadas.size} onClear={() => setMarcadas(new Set())}>
        <CampoData aria-label="A partir de" value={desde} onChange={setDesde} />
        <Button size="sm" variant="secondary" disabled={pendente} onClick={() => situacao(false)}>Inativar</Button>
        <Button size="sm" variant="secondary" disabled={pendente} onClick={() => situacao(true)}>Ativar</Button>
      </BulkActionBar>

      <Modal open={!!editando} onClose={() => setEditando(null)} title={editando === "nova" ? "Nova conta" : "Editar conta"} maxWidth="max-w-xl">
        {editando && <EditorDeConta empresaId={empresaId} mascara={mascara ?? MASCARA_PADRAO} conta={editando === "nova" ? null : editando} fechar={() => setEditando(null)} />}
      </Modal>
    </div>
  );
}

function EditorDeConta({ empresaId, mascara, conta, fechar }: { empresaId: string; mascara: string; conta: ContaNaTela | null; fechar: () => void }) {
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [v, setV] = useState({
    classificacao: conta?.classificacao ?? "", reduzido: conta?.reduzido ?? "", descricao: conta?.descricao ?? "",
    analitica: conta?.analitica ?? true, natureza: (conta?.natureza ?? "") as Natureza | "", ativa: conta?.ativa ?? true, situacaoDesde: conta?.situacaoDesde ?? "",
  });
  const classificacao = aplicarMascara(v.classificacao, mascara);
  const conferida = classificacao ? conferirClassificacao(classificacao, mascara) : null;
  const natureza: Natureza = v.natureza || naturezaPadrao(classificacao, v.descricao);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r = await salvarConta({ empresa: empresaId, id: conta?.id, ...v, classificacao, natureza, situacaoDesde: v.situacaoDesde || null });
      if (!r.ok) { setErro(r.erro); return; }
      toast.success(r.mensagem);
      fechar();
    });
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoForm label="Classificação" htmlFor="conta-classificacao" required error={conferida && !conferida.ok ? conferida.erro : undefined} helper={`Máscara ${mascara}`}>
          <Input id="conta-classificacao" value={v.classificacao} onChange={(e) => setV({ ...v, classificacao: e.target.value })} onBlur={() => setV((x) => ({ ...x, classificacao }))} required />
        </CampoForm>
        <CampoForm label="Código reduzido" htmlFor="conta-reduzido" dica="O código da conta na Domínio. Sem ele, a conta não sai no arquivo de importação.">
          <Input id="conta-reduzido" inputMode="numeric" value={v.reduzido} onChange={(e) => setV({ ...v, reduzido: e.target.value.replace(/\D/g, "") })} />
        </CampoForm>
        <CampoForm label="Descrição" htmlFor="conta-descricao" required className="sm:col-span-2">
          <Input id="conta-descricao" maxLength={200} value={v.descricao} onChange={(e) => setV({ ...v, descricao: e.target.value })} required />
        </CampoForm>
        <CampoForm label="Tipo" htmlFor="conta-tipo">
          <Select id="conta-tipo" value={v.analitica ? "A" : "S"} onChange={(e) => setV({ ...v, analitica: e.target.value === "A" })}>
            <option value="A">Analítica (aceita lançamento)</option>
            <option value="S">Sintética (soma as de baixo)</option>
          </Select>
        </CampoForm>
        <CampoForm label="Natureza" htmlFor="conta-natureza">
          <Select id="conta-natureza" value={natureza} onChange={(e) => setV({ ...v, natureza: e.target.value as Natureza })}>
            <option value="D">Devedora</option>
            <option value="C">Credora</option>
          </Select>
        </CampoForm>
        <CampoForm label="Situação" htmlFor="conta-situacao">
          <Select id="conta-situacao" value={v.ativa ? "1" : "0"} onChange={(e) => setV({ ...v, ativa: e.target.value === "1" })}>
            <option value="1">Ativa</option>
            <option value="0">Inativa</option>
          </Select>
        </CampoForm>
        <CampoForm label="A partir de" htmlFor="conta-desde" dica="Desde quando vale a situação. Vazio: desde sempre.">
          <CampoData id="conta-desde" value={v.situacaoDesde} onChange={(d) => setV({ ...v, situacaoDesde: d })} />
        </CampoForm>
      </div>
      <FormFooter pending={pendente} submitLabel={conta ? "Salvar conta" : "Criar conta"} onCancel={fechar} erro={erro} />
    </form>
  );
}
