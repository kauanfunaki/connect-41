"use client";
import { useState, type ReactNode } from "react";
import { Building2, FileSignature, FileText, House, Plus, ReceiptText, Truck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Checkbox } from "@/components/ui/Checkbox";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { formatCnpj, formatCpf } from "@/lib/format";
import { CATEGORIAS_DO_APOIO, reaisExatos as reais, type ApoioEscriturado, type CategoriaDoApoio } from "@/lib/fiscal/sped/local/dominio";
import { Tabela } from "./TabelaDoSped";

/**
 * Contratos e recibos no desenho B (04/12/2026, MIG-1056, fase 3): a visão
 * "Documentos sem nota" da Classificação. As categorias são a faixa de totais
 * que filtra, como em Documentos fiscais; embaixo, a busca, a barra de lote
 * "mudar a categoria" e a lista. O PDF fica guardado no próprio documento:
 * sem caminho de pasta, lote de digitalização nem valor lido do nome do arquivo.
 */
type Executar = (acao: string, dados: Record<string, unknown>) => Promise<unknown>;

const ICONES: Record<CategoriaDoApoio, ReactNode> = { rpa: <UserRound />, recibo: <ReceiptText />, recibo_motorista: <Truck />, contrato_motorista: <FileSignature />, contrato_locacao: <Building2 />, contrato_locacao_imovel: <House />, fatura: <FileText /> };
const CATEGORIAS = Object.keys(CATEGORIAS_DO_APOIO) as CategoriaDoApoio[];
export const ehCategoriaDoApoio = (v: string | null | undefined): v is CategoriaDoApoio => !!v && v in CATEGORIAS_DO_APOIO;

const competenciaCurta = (c: string) => c.length === 7 ? `${c.slice(5)}/${c.slice(0, 4)}` : c;
const dataCurta = (iso: string | null) => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—";

/** A busca da lista por empresa e competência: a estação remonta a cada gravação e a busca ficaria para trás. */
const buscas = new Map<string, string>();

export function ContratosERecibos({ apoios, empresaId, pode, categoria, hrefDaCategoria, chaveDaSessao, executar, onNovo, onEditar }: {
  apoios: ApoioEscriturado[];
  /** A empresa em foco: no consolidado, os documentos das filiais aparecem, mas só os dela se editam. */
  empresaId: string;
  pode: boolean;
  categoria: CategoriaDoApoio | null;
  hrefDaCategoria: (categoria: CategoriaDoApoio | null) => string;
  chaveDaSessao: string;
  executar: Executar;
  onNovo: () => void;
  onEditar: (apoio: ApoioEscriturado) => void;
}) {
  const toast = useToast();
  const [busca, setBuscaNaTela] = useState(() => buscas.get(chaveDaSessao) ?? "");
  const setBusca = (v: string) => { buscas.set(chaveDaSessao, v); setBuscaNaTela(v); };
  const [marcados, setMarcados] = useState<string[]>([]), [novaCategoria, setNovaCategoria] = useState<CategoriaDoApoio | "">(""), [ocupado, setOcupado] = useState(false);
  const porCategoria = new Map(CATEGORIAS.map(c => [c, apoios.filter(a => a.categoria === c).length]));
  // Só as categorias que têm documento no período (e a escolhida, mesmo vazia): as sete sempre à vista seriam zeros.
  const naFaixa = CATEGORIAS.filter(c => porCategoria.get(c)! > 0 || c === categoria);
  const termo = busca.trim().toLowerCase();
  const visiveis = apoios
    .filter(a => (!categoria || a.categoria === categoria) && (!termo || `${a.nome} ${a.identidade} ${a.documento}`.toLowerCase().includes(termo)))
    .sort((a, b) => b.competencia.localeCompare(a.competencia) || (b.dataPagamento ?? "").localeCompare(a.dataPagamento ?? "") || a.identidade.localeCompare(b.identidade));
  const editavel = (a: ApoioEscriturado) => pode && a.companyId === empresaId;
  const marcaveis = visiveis.filter(editavel);
  const todosMarcados = marcaveis.length > 0 && marcaveis.every(a => marcados.includes(a.id));

  async function aplicar() {
    if (!novaCategoria) return;
    setOcupado(true);
    try {
      await executar("categoria_apoio", { ids: marcados, categoria: novaCategoria });
      toast.success(`Categoria mudada em ${contarItens(marcados.length, "documento", "documentos")}.`);
      setMarcados([]); setNovaCategoria("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível mudar a categoria."); } finally { setOcupado(false); }
  }

  return <div className="space-y-5">
    {naFaixa.length > 0 && <FaixaDeTotais className="" itens={naFaixa.map(c => ({
      rotulo: CATEGORIAS_DO_APOIO[c],
      valor: String(porCategoria.get(c)),
      icone: ICONES[c],
      detalhe: categoria === c ? "mostrando agora" : undefined,
      ativo: categoria === c,
      // O cartão escolhido volta para todas, como em Documentos fiscais.
      href: hrefDaCategoria(categoria === c ? null : c),
    }))} />}
    <CascoDaTabela
      contagem={contarItens(visiveis.length, "documento", "documentos")}
      busca={<CampoDeBusca compact aria-label="Buscar documentos sem nota" placeholder="Pessoa, documento ou CPF/CNPJ…" className="w-80 max-w-full" value={busca} onChange={e => setBusca(e.target.value)} />}
      acoes={pode ? <Button size="sm" onClick={onNovo}><Plus size={14} /> Novo documento</Button> : undefined}
      lote={pode && marcados.length > 0 ? <>
        <span className="font-semibold text-fg">{contarItens(marcados.length, "marcado", "marcados")}</span>
        <Button size="sm" variant="ghost" onClick={() => setMarcados([])}>Limpar</Button>
        <Select compact aria-label="Nova categoria dos marcados" className="w-56" value={novaCategoria} onChange={e => setNovaCategoria(e.target.value as CategoriaDoApoio | "")}><option value="">Mudar a categoria para…</option>{CATEGORIAS.map(c => <option key={c} value={c}>{CATEGORIAS_DO_APOIO[c]}</option>)}</Select>
        <Button size="sm" className="ml-auto" disabled={!novaCategoria || ocupado} loading={ocupado} loadingLabel="Aplicando…" onClick={() => void aplicar()}>Aplicar</Button>
      </> : undefined}
    >
      <Tabela chave={`${busca}:${categoria ?? ""}`}
        colunas={[pode ? <Checkbox key="todos" aria-label="Marcar os documentos da lista" checked={todosMarcados} disabled={marcaveis.length === 0} onChange={e => setMarcados(e.target.checked ? marcaveis.map(a => a.id) : [])} /> : "", "Comp.", "Categoria", "Documento", "Pessoa", "Valor", "Data", ""]}
        linhas={visiveis.map(a => [
          <Checkbox key="m" aria-label={`Marcar ${a.identidade}`} disabled={!editavel(a)} checked={marcados.includes(a.id)} onChange={e => setMarcados(s => e.target.checked ? [...s, a.id] : s.filter(id => id !== a.id))} />,
          competenciaCurta(a.competencia),
          CATEGORIAS_DO_APOIO[a.categoria],
          a.identidade,
          <span key="p" className="block">{a.nome}<span className="block text-helper text-fg-muted">{a.documento.length === 11 ? formatCpf(a.documento) : formatCnpj(a.documento)}</span></span>,
          reais(a.bruto),
          dataCurta(a.dataPagamento),
          <div key="a" className="flex justify-end gap-1">
            {a.anexoId ? <Button size="xs" variant="ghost" href={`/api/fiscal/sped/local/anexos/${a.anexoId}?empresa=${a.companyId}`} nativo target="_blank">Abrir PDF</Button> : <span className="text-helper text-fg-muted">Sem PDF</span>}
            {editavel(a) && <Button size="xs" variant="secondary" onClick={() => onEditar(a)}>Conferir / editar</Button>}
          </div>,
        ])} />
    </CascoDaTabela>
  </div>;
}
