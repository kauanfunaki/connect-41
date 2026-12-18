"use client";

import { useMemo, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Aviso } from "@/components/ui/Aviso";
import { FormFooter } from "@/components/ui/FormFooter";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { useToast } from "@/components/ui/Toast";
import { SearchableSelect, type Opcao } from "@/components/shared/SearchableSelect";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { saoPauloParts } from "@/lib/agenda";
import { aplicarHistorico, centavosDoTexto, reais, totaisDoLote } from "@/lib/contabil/razao/partidas";
import type { Natureza } from "@/lib/contabil/razao/plano";
import type { PartidaDoPadrao } from "@/lib/contabil/razao/esquemas";
import type { ContaNaTela, HistoricoNaTela, PadraoNaTela } from "@/lib/contabil/razao/tipos";
import { salvarLancamentoPadrao, salvarLote, type ResultadoDoRazao } from "@/app/(app)/contabil/lancamentos/actions";

type Linha = {
  chave: number;
  contaId: string;
  natureza: Natureza;
  valor: string;
  historicoCodigo: string;
  historico: string;
  centroCusto: string;
  filial: string;
};

export type InicialDoEditor = {
  id?: string;
  nome?: string;
  data?: string;
  partidas: (Omit<PartidaDoPadrao, "centavos"> & { centavos: number | null })[];
};

let proxima = 1;
const linhaVazia = (natureza: Natureza): Linha => ({ chave: proxima++, contaId: "", natureza, valor: "", historicoCodigo: "", historico: "", centroCusto: "", filial: "" });
const valorEmTexto = (c: number | null) => (c ? reais(c) : "");
const hojeKey = () => saoPauloParts(new Date()).dateKey;

/**
 * O lote do razão próprio (18/12/2026, FUN-893): várias partidas de débito e
 * crédito, com a diferença D×C ao vivo. Em `modo="padrao"` edita o lançamento
 * padrão (o modelo do lote): sem data, com nome, e o valor pode ficar vazio.
 */
export function EditorDeLote({
  empresaId, contas, historicos, padroes, inicial, modo = "lote", mesPadrao, fechar,
}: {
  empresaId: string;
  contas: ContaNaTela[];
  historicos: HistoricoNaTela[];
  padroes: PadraoNaTela[];
  inicial?: InicialDoEditor;
  modo?: "lote" | "padrao";
  /** "AAAA-MM": o lote novo nasce no último dia do mês da tela, ou hoje se for o mês corrente. */
  mesPadrao?: string;
  fechar: () => void;
}) {
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const dataInicial = inicial?.data ?? (mesPadrao && !hojeKey().startsWith(mesPadrao) ? ultimoDia(mesPadrao) : hojeKey());
  const [data, setData] = useState(dataInicial);
  const [nome, setNome] = useState(inicial?.nome ?? "");
  // A versão remonta os campos de conta quando um lançamento padrão troca as linhas.
  const [versao, setVersao] = useState(0);
  const deInicial = (ps: InicialDoEditor["partidas"]): Linha[] => ps.map((p) => ({
    chave: proxima++, contaId: p.contaId, natureza: p.natureza, valor: valorEmTexto(p.centavos), historicoCodigo: p.historicoCodigo ? String(p.historicoCodigo) : "",
    historico: p.historico, centroCusto: p.centroCusto ?? "", filial: p.filial ?? "",
  }));
  const [linhas, setLinhas] = useState<Linha[]>(() => (inicial?.partidas.length ? deInicial(inicial.partidas) : [linhaVazia("D"), linhaVazia("C")]));

  const opcoes: Opcao[] = useMemo(() => contas.filter((c) => c.analitica).map((c) => ({
    value: c.id,
    label: `${c.classificacao} — ${c.descricao}`,
    descricao: [c.reduzido ? `Reduzido ${c.reduzido}` : "Sem código reduzido", c.ativa ? "" : "inativa"].filter(Boolean).join(" · "),
    busca: `${c.reduzido ?? ""} ${c.classificacao.replace(/\./g, "")}`,
  })), [contas]);

  const centavos = linhas.map((l) => centavosDoTexto(l.valor));
  const totais = totaisDoLote(linhas.map((l, i) => ({ natureza: l.natureza, centavos: Number.isNaN(centavos[i]) ? 0 : centavos[i] })));

  const mudar = (chave: number, campo: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...campo } : l)));
  function escolherHistorico(chave: number, codigo: string) {
    const h = historicos.find((x) => String(x.codigo) === codigo);
    mudar(chave, { historicoCodigo: codigo, ...(h ? { historico: aplicarHistorico(h.texto, data, {}, { manter: true }) } : {}) });
  }
  function aplicarPadrao(id: string) {
    const p = padroes.find((x) => x.id === id);
    if (!p) return;
    setLinhas(deInicial(p.partidas.map((x) => ({ ...x, historico: x.historico ? aplicarHistorico(x.historico, data, {}, { manter: true }) : "" }))));
    setVersao((v) => v + 1);
  }
  /** O que falta para fechar: um clique completa a última linha com a diferença. */
  function completarDiferenca() {
    if (!totais.diferenca) return;
    const natureza: Natureza = totais.diferenca > 0 ? "C" : "D";
    setLinhas((ls) => [...ls, { ...linhaVazia(natureza), valor: reais(Math.abs(totais.diferenca)), historico: ls[ls.length - 1]?.historico ?? "" }]);
  }

  function depois(r: ResultadoDoRazao) {
    if (!r.ok) { setErro(r.erro); return; }
    toast.success(r.mensagem);
    fechar();
  }
  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const invalida = linhas.findIndex((l, i) => (modo === "lote" || l.valor.trim()) && Number.isNaN(centavos[i]));
    if (invalida >= 0) { setErro(`Partida ${invalida + 1}: confira o valor.`); return; }
    const partidas = linhas.map((l, i) => ({
      contaId: l.contaId, natureza: l.natureza, centavos: Number.isNaN(centavos[i]) ? null : centavos[i],
      historicoCodigo: l.historicoCodigo ? Number(l.historicoCodigo) : null, historico: l.historico.trim(), centroCusto: l.centroCusto, filial: l.filial,
    }));
    iniciar(async () => {
      if (modo === "padrao") depois(await salvarLancamentoPadrao({ empresa: empresaId, id: inicial?.id, nome, partidas }));
      else depois(await salvarLote({ empresa: empresaId, id: inicial?.id, data, partidas }));
    });
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {modo === "lote" ? (
          <CampoForm label="Data" htmlFor="lote-data" required className="w-44">
            <CampoData id="lote-data" value={data} onChange={setData} required />
          </CampoForm>
        ) : (
          <CampoForm label="Nome" htmlFor="padrao-nome" required className="w-80 max-w-full">
            <Input id="padrao-nome" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Provisão de férias" required />
          </CampoForm>
        )}
        {modo === "lote" && padroes.length > 0 && (
          <CampoForm label="Lançamento padrão" htmlFor="lote-padrao" className="w-72 max-w-full" dica="Troca as partidas pelas do modelo.">
            <Select id="lote-padrao" defaultValue="" onChange={(e) => aplicarPadrao(e.target.value)}>
              <option value="">Escolher…</option>
              {padroes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </Select>
          </CampoForm>
        )}
      </div>

      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Conta</th>
              <th className={COLUNA_PELO_CONTEUDO}>D/C</th>
              <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
              <th className={COLUNA_PELO_CONTEUDO}>Hist. padrão</th>
              <th>Histórico</th>
              <th className={COLUNA_PELO_CONTEUDO}>C. custo</th>
              <th className={COLUNA_PELO_CONTEUDO}>Filial</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={l.chave}>
                <td className="min-w-64">
                  <SearchableSelect key={`${l.chave}-${versao}`} name={`conta-${l.chave}`} aria-label={`Conta da partida ${i + 1}`} compact options={opcoes} defaultValue={l.contaId} placeholder="Conta" onChange={(v) => mudar(l.chave, { contaId: v })} />
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <Select compact aria-label={`Débito ou crédito da partida ${i + 1}`} value={l.natureza} onChange={(e) => mudar(l.chave, { natureza: e.target.value as Natureza })}>
                    <option value="D">D</option>
                    <option value="C">C</option>
                  </Select>
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <Input compact className="w-32" inputMode="decimal" aria-label={`Valor da partida ${i + 1}`} placeholder={modo === "padrao" ? "Ao lançar" : "0,00"} value={l.valor} onChange={(e) => mudar(l.chave, { valor: e.target.value })} />
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <Select compact aria-label={`Histórico padrão da partida ${i + 1}`} value={l.historicoCodigo} onChange={(e) => escolherHistorico(l.chave, e.target.value)}>
                    <option value="">—</option>
                    {historicos.map((h) => <option key={h.id} value={String(h.codigo)}>{h.codigo}</option>)}
                  </Select>
                </td>
                <td className="min-w-64">
                  <Input compact aria-label={`Histórico da partida ${i + 1}`} maxLength={500} value={l.historico} onChange={(e) => mudar(l.chave, { historico: e.target.value })} placeholder="Histórico" />
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <Input compact className="w-24" aria-label={`Centro de custo da partida ${i + 1}`} maxLength={40} value={l.centroCusto} onChange={(e) => mudar(l.chave, { centroCusto: e.target.value })} />
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <Input compact className="w-20" aria-label={`Filial da partida ${i + 1}`} maxLength={10} value={l.filial} onChange={(e) => mudar(l.chave, { filial: e.target.value })} />
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <IconButton aria-label={`Tirar a partida ${i + 1}`} disabled={linhas.length <= 2} onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>
                    <Trash2 size={14} aria-hidden />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="adicionar" size="sm" onClick={() => setLinhas((ls) => [...ls, linhaVazia(totais.diferenca > 0 ? "C" : "D")])}><Plus size={14} aria-hidden /> Adicionar partida</Button>
        {modo === "lote" && totais.diferenca !== 0 && <Button type="button" variant="secondary" size="sm" onClick={completarDiferenca}>Completar a diferença</Button>}
      </div>

      <ParesRotuloValor disposicao="grade" pares={[
        { rotulo: "Débitos", valor: reais(totais.debitos) },
        { rotulo: "Créditos", valor: reais(totais.creditos) },
        { rotulo: "Diferença D×C", valor: <span className={totais.diferenca ? "text-danger-fg font-medium" : "text-success-fg font-medium"}>{reais(Math.abs(totais.diferenca))}{totais.diferenca ? (totais.diferenca > 0 ? " a mais no débito" : " a mais no crédito") : " — fechado"}</span> },
      ]} />
      {modo === "lote" && totais.diferenca !== 0 && <Aviso tom="atencao">O lote só grava com a soma dos débitos igual à dos créditos.</Aviso>}

      <FormFooter pending={pendente} submitLabel={modo === "padrao" ? "Salvar lançamento padrão" : inicial?.id ? "Salvar lote" : "Lançar"} onCancel={fechar} erro={erro} />
    </form>
  );
}

function ultimoDia(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const dia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mes}-${String(dia).padStart(2, "0")}`;
}
