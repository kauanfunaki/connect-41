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
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { aplicarMascara, conferirClassificacao, MASCARA_PADRAO, naturezaPadrao, ROTULO_DA_NATUREZA, type Natureza } from "@/lib/contabil/razao/plano";
import type { ContaNaTela } from "@/lib/contabil/razao/tipos";
import { PLANOS_REFERENCIAIS, referencialValido } from "@/lib/contabil/razao/referencial";
import { copiarReferencial, importarPlano, mudarSituacaoDasContas, salvarConta, salvarMascara, salvarPlanoReferencial, salvarReferencialDasContas, type ResultadoDoRazao } from "@/app/(app)/contabil/lancamentos/actions";

/** O plano referencial da Receita na tela do plano (FUN-897). */
export type ReferencialDoPlano = {
  /** O tipo gravado ("1", "2") ou null: sai do regime. */
  gravado: string | null;
  /** O tipo que vale (o gravado ou o do regime); "" é sem plano referencial. */
  efetivo: string;
  /** O tipo que sai do regime da empresa. */
  doRegime: string;
  semReferencialComMovimento: number;
  outrasEmpresas: { value: string; label: string }[];
};

const dataBr = (key: string) => key.split("-").reverse().join("/");

/**
 * O plano de contas único da empresa (18/12/2026, MEL-894): máscara, carga do
 * plano exportado da Domínio, cadastro de conta e a situação em lote. Fica na
 * matriz e vale para as filiais, como o de-para. Desde a ECD (FUN-897), cada
 * analítica leva a conta referencial da Receita, por conta, em lote ou copiada
 * de outra empresa.
 */
export function PlanoDeContas({
  empresaId, mascara, importadoEm, contas, podeAgir, daMatriz, referencial,
}: { empresaId: string; mascara: string | null; importadoEm: string | null; contas: ContaNaTela[]; podeAgir: boolean; daMatriz: string | null; referencial: ReferencialDoPlano }) {
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [busca, setBusca] = useState("");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [desde, setDesde] = useState("");
  const [editando, setEditando] = useState<ContaNaTela | "nova" | null>(null);
  const [novaMascara, setNovaMascara] = useState(mascara ?? MASCARA_PADRAO);
  const [tipoReferencial, setTipoReferencial] = useState(referencial.gravado ?? "");
  const [origemDaCopia, setOrigemDaCopia] = useState("");
  const [codigoEmLote, setCodigoEmLote] = useState("");
  const arquivo = useRef<HTMLInputElement>(null);
  const depois = (r: ResultadoDoRazao) => (r.ok ? toast.success(r.mensagem) : toast.error(r.erro));

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t) return contas;
    return contas.filter((c) => c.classificacao.includes(t) || c.descricao.toLowerCase().includes(t) || (c.reduzido ?? "") === t || (c.referencial ?? "").startsWith(t));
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
  function referencialEmLote() {
    iniciar(async () => {
      const r = await salvarReferencialDasContas({ empresa: empresaId, ids: [...marcadas], referencial: codigoEmLote });
      depois(r);
      if (r.ok) { setMarcadas(new Set()); setCodigoEmLote(""); }
    });
  }
  const loteInvalido = referencialValido(codigoEmLote) === null;
  const doRegime = (tipo: string) => (tipo ? PLANOS_REFERENCIAIS[tipo] : "sem plano referencial");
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

      <SecaoDaTela
        id="plano-referencial"
        titulo="Plano referencial da Receita"
        descricao="Para a ECD: cada conta analítica leva o código da conta referencial do plano da Receita. Informe na conta, em lote (marque as contas na lista) ou copie de outra empresa."
      >
        <ParesRotuloValor disposicao="grade" pares={[
          { rotulo: "Plano referencial", valor: referencial.efetivo ? PLANOS_REFERENCIAIS[referencial.efetivo] : "Nenhum" },
          { rotulo: "De onde vem", valor: referencial.gravado ? "Escolhido aqui" : "Do regime da empresa" },
          { rotulo: "Analíticas com lançamento sem referencial", valor: referencial.semReferencialComMovimento ? <Selo tom="atencao">{referencial.semReferencialComMovimento}</Selo> : "Nenhuma" },
        ]} />
        {podeAgir && (
          <div className="flex flex-wrap items-end gap-3">
            <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); iniciar(async () => depois(await salvarPlanoReferencial({ empresa: empresaId, plano: tipoReferencial }))); }}>
              <CampoForm label="Tipo do plano" htmlFor="plano-referencial-tipo" className="w-72 max-w-full">
                <Select id="plano-referencial-tipo" value={tipoReferencial} onChange={(e) => setTipoReferencial(e.target.value)}>
                  <option value="">Pelo regime da empresa ({doRegime(referencial.doRegime)})</option>
                  {Object.entries(PLANOS_REFERENCIAIS).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
                </Select>
              </CampoForm>
              <Button type="submit" variant="secondary" size="sm" disabled={pendente || tipoReferencial === (referencial.gravado ?? "")}>Salvar tipo</Button>
            </form>
            {referencial.outrasEmpresas.length > 0 && (
              <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); iniciar(async () => depois(await copiarReferencial({ empresa: empresaId, origem: origemDaCopia }))); }}>
                <CampoForm label="Copiar de outra empresa" htmlFor="plano-referencial-origem" className="w-80 max-w-full" dica="Casa as contas pela classificação e só preenche as que estão sem referencial.">
                  <SearchableSelect id="plano-referencial-origem" name="origem" options={referencial.outrasEmpresas} defaultValue="" placeholder="Escolha a empresa" onChange={setOrigemDaCopia} />
                </CampoForm>
                <Button type="submit" variant="secondary" size="sm" disabled={pendente || !origemDaCopia}>Copiar referencial</Button>
              </form>
            )}
          </div>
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
                  <th className={COLUNA_PELO_CONTEUDO}>Referencial</th>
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
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c.analitica ? c.referencial ?? <span className="text-fg-muted">—</span> : <span className="text-fg-muted">—</span>}</td>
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
        <Input compact aria-label="Conta referencial" placeholder="Conta referencial" className="w-44" value={codigoEmLote} onChange={(e) => setCodigoEmLote(e.target.value)} />
        <Button size="sm" variant="secondary" disabled={pendente || loteInvalido} onClick={referencialEmLote}>{codigoEmLote.trim() ? "Aplicar referencial" : "Limpar referencial"}</Button>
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
    referencial: conta?.referencial ?? "",
  });
  const referencialInvalido = referencialValido(v.referencial) === null;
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
        {v.analitica && (
          <CampoForm label="Conta referencial" htmlFor="conta-referencial" className="sm:col-span-2" error={referencialInvalido ? "Só números e pontos, como 1.01.01.01.01." : undefined} dica="O código da conta no plano referencial da Receita, para a ECD. O PVA confere se ele existe.">
            <Input id="conta-referencial" maxLength={60} value={v.referencial} onChange={(e) => setV({ ...v, referencial: e.target.value })} />
          </CampoForm>
        )}
      </div>
      <FormFooter pending={pendente} submitLabel={conta ? "Salvar conta" : "Criar conta"} onCancel={fechar} erro={erro} />
    </form>
  );
}
