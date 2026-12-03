"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, FileSpreadsheet, Upload } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { MetricCard } from "@/components/ui/MetricCard";
import { Modal } from "@/components/ui/Modal";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FilterButton, FilterButtonSection } from "@/components/ui/FilterButton";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { BotaoDaDica } from "@/components/ui/BotaoDaDica";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { SemLinhas } from "./Tabela";
import { formatCalendarDate, formatInstantDateTime } from "@/lib/format";
import { moeda } from "@/lib/contabil-core/tela";

// O ConcilPro, a conciliação do Razão de fornecedores (Bloco D, Fase D3b, 30/11/2026): porte de
// `pages/ConcilPro.tsx` do Contábil Core (a aba "Razão de Fornecedores"). Enviar o Razão (planilha ou PDF),
// acompanhar o processamento, escolher o arquivo, o resumo, os fornecedores (busca e status), o detalhe de cada
// um (compras pendentes, todos os lançamentos e a conciliação FIFO), as divergências e as exportações. A mais:
// o que a leitura do PDF diz de si (os blocos que ficaram de fora, a IA desligada, os avisos) e a frase do ERRO.

const BASE = "/api/contabil-core/concilpro";

type Arquivo = {
  id: string;
  nomeArquivo: string;
  status: string;
  totalFornecedores: number | null;
  totalLancamentos: number | null;
  periodoInicio: string | null;
  periodoFim: string | null;
  createdAt: string;
};
type Diagnostico = { blocos: number; deterministicos: number; porTexto: number; porImagem: number; descartados: number; iaIndisponivel: string | null; avisos?: string[]; semIaPorOrcamento?: number };
type Status = { id: string; status: string; totalFornecedores: number; totalLancamentos: number; mensagemErro: string | null; diagnostico: Diagnostico | null };
type Resumo = {
  arquivo: { id: string; nome: string; periodoInicio: string | null; periodoFim: string | null };
  estatisticas: {
    totalFornecedores: number;
    totalLancamentos: number | null;
    fornecedoresQuitados: number;
    fornecedoresEmAberto: number;
    fornecedoresAdiantados: number;
    fornecedoresSemMovimento: number;
    fornecedoresComDivergencia: number;
    valorTotalAPagar: string;
  };
};
type Fornecedor = {
  id: string;
  codigoConta: string;
  contaContabil: string;
  nomeFornecedor: string;
  totalCredito: string;
  totalDebito: string;
  saldoFinal: string;
  valorAPagar: string;
  statusPagamento: string | null;
  qtdNfsPendentes: number | null;
  qtdNfsParciais: number | null;
  divergenciaCalculo: boolean | null;
};
type Detalhe = {
  fornecedor: Fornecedor & { cnpj: string | null; saldoAnterior: string; divergenciaMotivo: string | null };
  comprasPendentes: { id: string; dataLancamento: string; numeroNf: string | null; historico: string; valorTotal: string; valorPagoParcial: string; valorSaldo: string; statusPagamento: string | null }[];
  todosLancamentos: { id: string; data: string; lote: string | null; historico: string; tipoOperacao: string | null; valorDebito: string; valorCredito: string; saldoApos: string }[];
};
type ItemFifo = {
  numeroNf: string;
  dataLancamento: string;
  historico: string;
  valorTotal: string;
  valorPago: string;
  dataPagamento: string | null;
  valorSaldo: string;
  status: string;
  pagamentos: { dataPagamento: string | null; historico: string; valorPago: string; saldoRestante: string }[];
};
type Divergencia = { id: string; fornecedorId: string; tipo: string; severidade: string | null; descricao: string; diferenca: string; createdAt: string };

type Resultado<T> = { ok: true; valor: T } | { ok: false; erro: string };

async function pedir<T>(url: string, chave: string, init?: RequestInit): Promise<Resultado<T>> {
  const resp = await fetch(url, { cache: "no-store", ...init }).catch(() => null);
  const corpo = (await resp?.json().catch(() => null)) as Record<string, unknown> | null;
  if (!resp?.ok || !corpo || corpo[chave] === undefined) {
    return { ok: false, erro: typeof corpo?.error === "string" ? corpo.error : "Não deu para falar com o servidor. Tente de novo." };
  }
  return { ok: true, valor: corpo[chave] as T };
}

/** Uma consulta pela API, com recarga. */
function useCarga<T>(url: string | null, chave: string) {
  const [estado, setEstado] = useState<{ url: string | null; recarga: number; erro: string | null; dados: T | null }>({ url: null, recarga: -1, erro: null, dados: null });
  const [recarga, setRecarga] = useState(0);
  const recarregar = useCallback(() => setRecarga((n) => n + 1), []);
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    void pedir<T>(url, chave).then((r) => {
      if (vivo) setEstado(r.ok ? { url, recarga, erro: null, dados: r.valor } : { url, recarga, erro: r.erro, dados: null });
    });
    return () => {
      vivo = false;
    };
  }, [url, chave, recarga]);
  const carregando = estado.url !== url || estado.recarga !== recarga;
  return { dados: estado.url === url ? estado.dados : null, erro: estado.url === url ? estado.erro : null, carregando, recarregar };
}

const NOME_DO_STATUS: Record<string, string> = {
  QUITADO: "Quitado",
  EM_ABERTO: "Em aberto",
  ADIANTADO: "Adiantado",
  SEM_MOVIMENTO: "Sem movimento",
  PAGO: "Pago",
  PARCIAL: "Parcial",
  PENDENTE: "Pendente",
  PROCESSANDO: "Processando",
  CONCLUIDO: "Concluído",
  ERRO: "Erro",
};
const TOM_DO_STATUS: Record<string, TomDoSelo> = {
  QUITADO: "sucesso",
  EM_ABERTO: "atencao",
  ADIANTADO: "marca",
  // Sem movimento não é bom nem ruim: é ausência de fato. Fica neutro para não competir com o que exige ação.
  SEM_MOVIMENTO: "neutro",
  PAGO: "sucesso",
  PARCIAL: "atencao",
  PENDENTE: "perigo",
  PROCESSANDO: "atencao",
  CONCLUIDO: "sucesso",
  ERRO: "perigo",
};
const TOM_DA_SEVERIDADE: Record<string, TomDoSelo> = { CRITICA: "perigo", ALTA: "perigo", MEDIA: "atencao", BAIXA: "neutro" };

function SeloDoStatus({ status }: { status: string | null }) {
  if (!status) return <span className="text-fg-muted">—</span>;
  const chave = status.toUpperCase();
  return <Selo tom={TOM_DO_STATUS[chave] ?? "neutro"}>{NOME_DO_STATUS[chave] ?? status}</Selo>;
}

/** O dia ("AAAA-MM-DD") como está gravado. */
const dia = (iso: string | null) => (iso ? formatCalendarDate(new Date(`${iso.slice(0, 10)}T00:00:00.000Z`), { timeZone: "UTC" }) : "—");
/** O instante do envio (gravado em UTC, sem o fuso) no relógio de quem vê. */
const quando = (iso: string) => formatInstantDateTime(new Date(`${iso}Z`));
const positivo = (v: string) => Number(v) > 0;

const CABECALHO = "border-b border-border text-left text-micro uppercase tracking-wide text-fg-muted";
const TH = "py-2 pr-3 font-medium";
const TD = "py-2 pr-3";

type Props = { empresaId: string; podeAgir: boolean };

export function ConcilPro({ empresaId, podeAgir }: Props) {
  const base = useId();
  const toast = useToast();
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useCarga<Arquivo[]>(`${BASE}/arquivos?empresa=${empresaId}`, "arquivos");
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erroDoEnvio, setErroDoEnvio] = useState<string | null>(null);
  const arquivos = lista.dados ?? [];
  const arquivoId = escolhido ?? arquivos[0]?.id ?? null;
  const status = useCarga<Status>(arquivoId ? `${BASE}/arquivos/${arquivoId}/status?empresa=${empresaId}` : null, "arquivo");
  const processando = status.dados?.status === "PROCESSANDO";

  // Enquanto processa, a tela consulta o status a cada 4 s (o original consultava a lista); ao terminar, recarrega a lista.
  const { recarregar: recarregarStatus } = status;
  const { recarregar: recarregarLista } = lista;
  const estavaProcessando = useRef(false);
  useEffect(() => {
    if (processando) {
      estavaProcessando.current = true;
      const t = setInterval(recarregarStatus, 4000);
      return () => clearInterval(t);
    }
    if (estavaProcessando.current && status.dados) {
      estavaProcessando.current = false;
      recarregarLista();
    }
  }, [processando, status.dados, recarregarStatus, recarregarLista]);

  async function enviar(arquivo: File) {
    setEnviando(true);
    setErroDoEnvio(null);
    const form = new FormData();
    form.set("empresa", empresaId);
    form.set("arquivo", arquivo);
    const r = await pedir<{ arquivoId: string; status: string; message: string }>(`${BASE}/upload`, "envio", { method: "POST", body: form });
    setEnviando(false);
    if (!r.ok) {
      setErroDoEnvio(r.erro);
      return;
    }
    toast.success("Arquivo enviado. Processamento iniciado.");
    setEscolhido(r.valor.arquivoId);
    lista.recarregar();
    status.recarregar();
  }

  const concluido = status.dados?.status === "CONCLUIDO";
  const consulta = (caminho: string, extra: Record<string, string> = {}) => `${BASE}/${caminho}?${new URLSearchParams({ empresa: empresaId, ...extra })}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            {/* Os formatos aceitos, que eram um parágrafo embaixo do botão, viraram a dica do "?" (Menos texto, MEL-978). */}
            <span className="flex items-center gap-1 text-label font-medium">
              Importar Razão
              <BotaoDaDica
                rotulo="o envio do Razão"
                dica="Aceita Excel (.xlsx ou .xls) ou PDF do Razão de fornecedores. Prefira o Excel quando o sistema contábil permitir: a leitura é exata e não usa IA."
              />
            </span>
            {podeAgir ? (
              <Button type="button" onClick={() => entrada.current?.click()} loading={enviando} disabled={processando}>
                <Upload size={14} aria-hidden /> {processando ? "Processando…" : "Enviar Razão de fornecedores"}
              </Button>
            ) : (
              <p className="text-ui text-fg-muted">Enviar o Razão é de quem opera o Contábil Core.</p>
            )}
            <input
              id={`${base}-arquivo`}
              ref={entrada}
              type="file"
              accept=".xlsx,.XLSX,.xls,.XLS,.pdf,.PDF,.zip,.ZIP"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void enviar(f);
                e.target.value = "";
              }}
            />
          </div>
          {arquivos.length > 0 && (
            <div className="flex min-w-0 flex-col gap-1">
              <label className="text-label font-medium" htmlFor={`${base}-escolhido`}>
                Arquivo analisado
              </label>
              <Select id={`${base}-escolhido`} value={arquivoId ?? ""} onChange={(e) => setEscolhido(e.target.value)}>
                {arquivos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {`${a.nomeArquivo} · ${quando(a.createdAt)}${a.status === "CONCLUIDO" ? "" : ` · ${NOME_DO_STATUS[a.status] ?? a.status}`}`}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
        {erroDoEnvio && <Aviso>{erroDoEnvio}</Aviso>}
        {arquivoId && concluido && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-micro text-fg-muted">Exportar:</span>
            {(
              [
                ["completo", "Completo"],
                ["em_aberto", "Em aberto"],
                ["divergencias", "Divergências"],
              ] as const
            ).map(([tipo, rotulo]) => (
              <Button key={tipo} size="sm" variant="secondary" href={consulta(`export/excel/${arquivoId}`, { tipo })} download>
                <FileSpreadsheet size={14} aria-hidden /> {rotulo}
              </Button>
            ))}
            <span className="text-micro text-fg-muted">Layout de importação contábil:</span>
            {(["xlsx", "csv", "txt"] as const).map((formato) => (
              <Button key={formato} size="sm" variant="secondary" href={consulta(`export/lancamentos/${arquivoId}`, { formato })} download>
                {formato === "xlsx" ? "Excel" : formato.toUpperCase()}
              </Button>
            ))}
          </div>
        )}
      </div>

      {lista.erro && <Aviso>{lista.erro}</Aviso>}
      {lista.carregando && !lista.dados ? (
        <p className="text-ui text-fg-muted">Carregando os arquivos…</p>
      ) : !arquivos.length ? (
        <p className="text-ui text-fg-muted">Nenhum Razão de fornecedores enviado nesta empresa.</p>
      ) : (
        arquivoId && <DoArquivo key={arquivoId} empresaId={empresaId} arquivoId={arquivoId} status={status.dados} erro={status.erro} />
      )}
    </div>
  );
}

function Diagnosticos({ s }: { s: Status }) {
  const d = s.diagnostico;
  if (!d) return null;
  const avisos = d.avisos ?? [];
  const foraDaLeitura = d.descartados > 0;
  if (!foraDaLeitura && !avisos.length && !d.iaIndisponivel) return null;
  return (
    <Aviso tom="atencao">
      <p>
        Leitura do PDF: {d.blocos} bloco(s) de fornecedor; {d.deterministicos} lido(s) pelas colunas, {d.porTexto} pela IA de texto e {d.porImagem} pela IA de imagem.
        {foraDaLeitura && ` ${d.descartados} ficaram de fora.`}
      </p>
      {d.iaIndisponivel && <p className="mt-1">{d.iaIndisponivel}</p>}
      {avisos.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {avisos.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}
    </Aviso>
  );
}

function DoArquivo({ empresaId, arquivoId, status, erro }: { empresaId: string; arquivoId: string; status: Status | null; erro: string | null }) {
  const base = useId();
  const concluido = status?.status === "CONCLUIDO";
  const [aba, setAba] = useState<"fornecedores" | "divergencias">("fornecedores");
  const [filtro, setFiltro] = useState("todos");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<Fornecedor | null>(null);
  const q = (caminho: string, extra: Record<string, string> = {}) => `${BASE}/${caminho}?${new URLSearchParams({ empresa: empresaId, ...extra })}`;
  const resumo = useCarga<Resumo>(concluido ? q(`resumo/${arquivoId}`) : null, "resumo");
  const fornecedores = useCarga<Fornecedor[]>(
    concluido ? q("fornecedores", { arquivo: arquivoId, limit: "500", ...(filtro === "todos" ? {} : { status: filtro }) }) : null,
    "fornecedores",
  );
  const divergencias = useCarga<Divergencia[]>(concluido ? q("divergencias", { arquivo: arquivoId }) : null, "divergencias");

  if (erro) return <Aviso>{erro}</Aviso>;
  if (!status) return <p className="text-ui text-fg-muted">Carregando…</p>;
  if (status.status === "PROCESSANDO") {
    return (
      <Aviso tom="atencao">
        <p className="font-medium">Processando o arquivo…</p>
        <p>Isso pode levar alguns minutos, dependendo do tamanho do arquivo.</p>
      </Aviso>
    );
  }
  if (status.status === "ERRO") return <Aviso>{status.mensagemErro ?? "Não foi possível processar o arquivo. Tente novamente."}</Aviso>;

  const est = resumo.dados?.estatisticas;
  const termo = busca.toLowerCase();
  const lista = (fornecedores.dados ?? []).filter((f) => f.nomeFornecedor.toLowerCase().includes(termo) || f.contaContabil.includes(busca) || f.codigoConta.includes(busca));
  const divs = divergencias.dados ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Diagnosticos s={status} />
      {resumo.erro && <Aviso>{resumo.erro}</Aviso>}
      {est && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <MetricCard label="Total de fornecedores" value={est.totalFornecedores} />
          <MetricCard label="Quitados" value={est.fornecedoresQuitados} tom="ok" />
          <MetricCard label="Em aberto" value={est.fornecedoresEmAberto} tom={est.fornecedoresEmAberto ? "atencao" : "neutro"} />
          {/* Contas sem lançamento no período: cartão próprio, porque não são quitadas. */}
          <MetricCard label="Sem movimento" value={est.fornecedoresSemMovimento} tom="neutro" />
          <MetricCard label="Valor a pagar" value={moeda(est.valorTotalAPagar)} tom="critico" />
        </div>
      )}

      <SegmentedControl
        label="O que ver do arquivo"
        tocavel
        active={aba}
        onChange={(k) => setAba(k)}
        items={[
          { key: "fornecedores", label: "Fornecedores", contagem: fornecedores.dados?.length },
          { key: "divergencias", label: "Divergências", contagem: divs.length, tone: divs.length ? "danger" : undefined },
        ]}
      />

      {aba === "fornecedores" ? (
        <div className="flex flex-col gap-3">
          {fornecedores.erro && <Aviso>{fornecedores.erro}</Aviso>}
          {/* No casco das listas (MEL-978): a busca compacta e a situação no painel do Filtros, na barra. */}
          <CascoDaTabela
            contagem={fornecedores.dados ? contarItens(lista.length, "fornecedor", "fornecedores") : undefined}
            busca={<CampoDeBusca compact id={`${base}-busca`} aria-label="Buscar fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou conta" className="w-64 max-w-full" />}
            filtros={
              <FilterButton activeCount={filtro === "todos" ? 0 : 1}>
                <FilterButtonSection label="Situação">
                  <Select id={`${base}-status`} compact aria-label="Situação" value={filtro} onChange={(e) => setFiltro(e.target.value)} className="w-full">
                    <option value="todos">Todos</option>
                    <option value="EM_ABERTO">Em aberto</option>
                    <option value="QUITADO">Quitado</option>
                    <option value="ADIANTADO">Adiantado</option>
                    <option value="SEM_MOVIMENTO">Sem movimento</option>
                  </Select>
                </FilterButtonSection>
              </FilterButton>
            }
          >
          {fornecedores.carregando && !fornecedores.dados ? (
            <SemLinhas>Carregando os fornecedores…</SemLinhas>
          ) : !lista.length ? (
            <SemLinhas>Nenhum fornecedor encontrado.</SemLinhas>
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr className={CABECALHO}>
                    <th className={TH}>Fornecedor</th>
                    <th className={TH}>Conta</th>
                    <th className={`${TH} text-right`}>Total compras</th>
                    <th className={`${TH} text-right`}>Total pago</th>
                    <th className={`${TH} text-right`}>A pagar</th>
                    <th className={`${TH} text-center`}>NFs pend.</th>
                    <th className={TH}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((f) => (
                    <tr key={f.id} className="cursor-pointer border-b border-border hover:bg-surface-hover" onClick={() => setAberto(f)}>
                      <td className={TD}>
                        <button type="button" className="flex items-center gap-2 text-left font-medium" onClick={() => setAberto(f)}>
                          {f.divergenciaCalculo && <AlertTriangle size={14} className="shrink-0 text-danger" aria-label="Divergência entre o total declarado e os lançamentos" />}
                          <span className="max-w-[260px] truncate">{f.nomeFornecedor}</span>
                        </button>
                      </td>
                      {/* O código reduzido, não a classificação completa: é por ele que a conta é procurada no dia a dia. */}
                      <td className={`${TD} font-mono text-micro text-fg-muted`}>{f.codigoConta}</td>
                      <td className={`${TD} text-right font-mono`}>{moeda(f.totalCredito)}</td>
                      <td className={`${TD} text-right font-mono text-success-fg`}>{moeda(f.totalDebito)}</td>
                      <td className={`${TD} text-right font-mono font-semibold text-danger`}>{positivo(f.valorAPagar) ? moeda(f.valorAPagar) : "—"}</td>
                      <td className={`${TD} text-center`}>{f.qtdNfsPendentes ? <span className="font-medium text-warning-fg">{f.qtdNfsPendentes}</span> : "—"}</td>
                      <td className={TD}>
                        <SeloDoStatus status={f.statusPagamento} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          </CascoDaTabela>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-ui text-fg-muted">As inconsistências registradas nos fornecedores deste arquivo e ainda não resolvidas.</p>
          {divergencias.erro && <Aviso>{divergencias.erro}</Aviso>}
          {!divs.length ? (
            <p className="text-ui text-fg-muted">Nenhuma divergência registrada.</p>
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr className={CABECALHO}>
                    <th className={TH}>Tipo</th>
                    <th className={TH}>Descrição</th>
                    <th className={`${TH} text-right`}>Diferença</th>
                    <th className={TH}>Severidade</th>
                  </tr>
                </thead>
                <tbody>
                  {divs.map((d) => (
                    <tr key={d.id} className="border-b border-border">
                      <td className={`${TD} font-mono text-micro`}>{d.tipo}</td>
                      <td className={TD}>{d.descricao}</td>
                      <td className={`${TD} text-right font-mono text-danger`}>{moeda(d.diferenca)}</td>
                      <td className={TD}>{d.severidade ? <Selo tom={TOM_DA_SEVERIDADE[d.severidade] ?? "neutro"}>{d.severidade}</Selo> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </div>
      )}

      {aberto && <DoFornecedor empresaId={empresaId} fornecedor={aberto} fechar={() => setAberto(null)} />}
    </div>
  );
}

function DoFornecedor({ empresaId, fornecedor, fechar }: { empresaId: string; fornecedor: Fornecedor; fechar: () => void }) {
  const [aba, setAba] = useState<"pendentes" | "lancamentos">("pendentes");
  const [fifo, setFifo] = useState(false);
  const detalhe = useCarga<Detalhe>(`${BASE}/fornecedores/${fornecedor.id}?empresa=${empresaId}`, "detalhe");
  const d = detalhe.dados;
  return (
    <>
      <Modal
        open
        onClose={fechar}
        title={fornecedor.nomeFornecedor}
        aoLadoDoTitulo={fornecedor.divergenciaCalculo ? <Selo tom="perigo">Divergência</Selo> : undefined}
        maxWidth="max-w-4xl"
      >
        <div className="flex flex-col gap-4">
          <p className="text-micro text-fg-muted">
            Conta <span className="font-mono">{fornecedor.codigoConta}</span> · <span className="font-mono">{fornecedor.contaContabil}</span>
          </p>
          {detalhe.erro && <Aviso>{detalhe.erro}</Aviso>}
          {!d ? (
            <p className="text-ui text-fg-muted">Carregando…</p>
          ) : (
            <>
              {d.fornecedor.divergenciaMotivo && <Aviso tom="atencao">{d.fornecedor.divergenciaMotivo}</Aviso>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <MetricCard label="Total compras (C)" value={moeda(d.fornecedor.totalCredito)} />
                <MetricCard label="Total pagamentos (D)" value={moeda(d.fornecedor.totalDebito)} tom="ok" />
                <MetricCard label="Valor a pagar" value={moeda(d.fornecedor.valorAPagar)} tom="critico" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedControl
                  label="O que ver do fornecedor"
                  active={aba}
                  onChange={(k) => setAba(k)}
                  items={[
                    { key: "pendentes", label: "Compras pendentes", contagem: d.comprasPendentes.length },
                    { key: "lancamentos", label: "Todos os lançamentos", contagem: d.todosLancamentos.length },
                  ]}
                />
                <Button type="button" size="sm" variant="secondary" onClick={() => setFifo(true)}>
                  Ver FIFO
                </Button>
              </div>
              {aba === "pendentes" ? (
                !d.comprasPendentes.length ? (
                  <p className="text-ui text-fg-muted">Nenhuma compra pendente.</p>
                ) : (
                  <TabelaPadrao>
                    <table className="w-full">
                      <thead>
                        <tr className={CABECALHO}>
                          <th className={TH}>Data</th>
                          <th className={TH}>NF</th>
                          <th className={TH}>Histórico</th>
                          <th className={`${TH} text-right`}>Total</th>
                          <th className={`${TH} text-right`}>Pago</th>
                          <th className={`${TH} text-right`}>Saldo</th>
                          <th className={TH}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {d.comprasPendentes.map((c) => (
                          <tr key={c.id} className="border-b border-border">
                            <td className={`${TD} whitespace-nowrap`}>{dia(c.dataLancamento)}</td>
                            <td className={TD}>{c.numeroNf ?? "—"}</td>
                            <td className={`${TD} max-w-[240px] truncate`} title={c.historico}>
                              {c.historico}
                            </td>
                            <td className={`${TD} text-right font-mono`}>{moeda(c.valorTotal)}</td>
                            <td className={`${TD} text-right font-mono text-success-fg`}>{moeda(c.valorPagoParcial)}</td>
                            <td className={`${TD} text-right font-mono text-danger`}>{moeda(c.valorSaldo)}</td>
                            <td className={TD}>
                              <SeloDoStatus status={c.statusPagamento} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TabelaPadrao>
                )
              ) : (
                <TabelaPadrao>
                  <table className="w-full">
                    <thead>
                      <tr className={CABECALHO}>
                        <th className={TH}>Data</th>
                        <th className={TH}>Histórico</th>
                        <th className={TH}>Tipo</th>
                        <th className={`${TH} text-right`}>Débito</th>
                        <th className={`${TH} text-right`}>Crédito</th>
                        <th className={`${TH} text-right`}>Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.todosLancamentos.map((l) => (
                        <tr key={l.id} className="border-b border-border">
                          <td className={`${TD} whitespace-nowrap`}>{dia(l.data)}</td>
                          <td className={`${TD} max-w-[260px] truncate`} title={l.historico}>
                            {l.historico}
                          </td>
                          <td className={TD}>{l.tipoOperacao ? <Selo tom="neutro">{l.tipoOperacao}</Selo> : "—"}</td>
                          <td className={`${TD} text-right font-mono text-danger`}>{positivo(l.valorDebito) ? moeda(l.valorDebito) : "—"}</td>
                          <td className={`${TD} text-right font-mono text-success-fg`}>{positivo(l.valorCredito) ? moeda(l.valorCredito) : "—"}</td>
                          <td className={`${TD} text-right font-mono`}>{moeda(l.saldoApos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabelaPadrao>
              )}
            </>
          )}
        </div>
      </Modal>
      {fifo && <DaFifo empresaId={empresaId} fornecedorId={fornecedor.id} fechar={() => setFifo(false)} />}
    </>
  );
}

function DaFifo({ empresaId, fornecedorId, fechar }: { empresaId: string; fornecedorId: string; fechar: () => void }) {
  const carga = useCarga<{ conciliacao: ItemFifo[] }>(`${BASE}/fornecedores/${fornecedorId}/conciliacao-fifo?empresa=${empresaId}`, "fifo");
  const [expandido, setExpandido] = useState<number | null>(null);
  const itens = carga.dados?.conciliacao ?? [];
  return (
    <Modal open onClose={fechar} title="Conciliação FIFO — detalhe" maxWidth="max-w-3xl">
      {carga.erro && <Aviso>{carga.erro}</Aviso>}
      {carga.carregando && !carga.dados ? (
        <p className="text-ui text-fg-muted">Carregando…</p>
      ) : !itens.length ? (
        <p className="py-6 text-center text-ui text-fg-muted">Sem compras para conciliar.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {itens.map((item, i) => (
            <li key={i} className="overflow-hidden rounded-lg border border-border">
              <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-hover" onClick={() => setExpandido(expandido === i ? null : i)} aria-expanded={expandido === i}>
                <span className="flex items-center gap-2">
                  {expandido === i ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                  <span>
                    <span className="block text-ui font-medium">{item.historico}</span>
                    <span className="block text-micro text-fg-muted">
                      {item.numeroNf !== "—" && `NF ${item.numeroNf} · `}
                      {dia(item.dataLancamento)}
                    </span>
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-ui">{moeda(item.valorTotal)}</span>
                  <SeloDoStatus status={item.status} />
                </span>
              </button>
              {expandido === i && (
                <div className="border-t border-border bg-surface-2 px-4 py-3">
                  {!item.pagamentos.length ? (
                    <p className="text-micro text-fg-muted">Nenhum pagamento aplicado a esta compra.</p>
                  ) : (
                    <>
                      <p className="mb-2 text-micro font-medium text-fg-muted">Pagamentos aplicados:</p>
                      {item.pagamentos.map((p, j) => (
                        <div key={j} className="flex items-center justify-between gap-3 border-b border-border py-1 text-micro last:border-0">
                          <span>
                            <span className="mr-2 text-fg-muted">{dia(p.dataPagamento)}</span>
                            {p.historico}
                          </span>
                          <span className="shrink-0">
                            <span className="font-mono text-success-fg">{moeda(p.valorPago)}</span>
                            <span className="ml-2 text-fg-muted">saldo: {moeda(p.saldoRestante)}</span>
                          </span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
