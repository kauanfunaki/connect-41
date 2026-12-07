"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Settings, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { excluirContasEmLoteAction, salvarFaixasAction } from "@/app/(app)/contabil-core/actions";
import { ROTULO_DO_TIPO_DE_CONTA } from "@/lib/contabil-core/tela";
import { FormularioDaConta } from "./Formularios";
import { ExcluirConta } from "./Botoes";
import { ImportarCadastro } from "./ImportarCadastro";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { FormFooter } from "@/components/ui/FormFooter";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { CABECALHO, LINHA, SemLinhas, TH } from "./Tabela";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

// O plano de contas da aba Configurações (01/12/2026), com o que o `PlanoContasTab` do original tem:
// busca, filtro por tipo, marcar várias e excluir em lote (ou o plano inteiro), e as faixas de código
// por tipo que a importação usa quando a planilha não traz a coluna "Tipo".

type Conta = { id: string; contaNumero: number | null; codigo: string; descricao: string; tipo: string; tipoSa: string; paiId: string | null };
type Faixa = { tipo: string; codigoDe: string; codigoAte: string };

const TIPOS = Object.keys(ROTULO_DO_TIPO_DE_CONTA);

function normalizar(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function PlanoDeContas({
  empresaId,
  podeGerir,
  contas,
  todasAsContas,
  faixas,
}: {
  empresaId: string;
  podeGerir: boolean;
  contas: Conta[];
  todasAsContas: Opcao[];
  faixas: Faixa[];
}) {
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<string | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [confirmar, setConfirmar] = useState<"marcadas" | "todas" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const porTipo = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of contas) m.set(c.tipo, (m.get(c.tipo) ?? 0) + 1);
    return m;
  }, [contas]);

  const visiveis = useMemo(() => {
    const termo = normalizar(busca.trim());
    return contas.filter(
      (c) =>
        (!tipo || c.tipo === tipo) &&
        (!termo || c.codigo.includes(termo) || normalizar(c.descricao).includes(termo) || String(c.contaNumero ?? "").includes(termo)),
    );
  }, [contas, busca, tipo]);

  const todasVisiveisMarcadas = visiveis.length > 0 && visiveis.every((c) => marcadas.has(c.id));

  function alternarVisiveis() {
    setMarcadas((atual) => {
      const nova = new Set(atual);
      for (const c of visiveis) {
        if (todasVisiveisMarcadas) nova.delete(c.id);
        else nova.add(c.id);
      }
      return nova;
    });
  }

  function alternar(id: string) {
    setMarcadas((atual) => {
      const nova = new Set(atual);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });
  }

  function excluir() {
    setErro(null);
    const pedido = confirmar === "todas" ? { todas: true } : { ids: [...marcadas] };
    startTransition(async () => {
      const r = await excluirContasEmLoteAction(empresaId, pedido);
      if ("error" in r) return setErro(r.error);
      setConfirmar(null);
      setMarcadas(new Set());
      if (r.bloqueadas.length === 0) toast.success(`${r.removidas} conta(s) excluída(s).`);
      else {
        const exemplos = r.bloqueadas.slice(0, 3).map((b) => b.erro).join(" ");
        toast.error(`${r.removidas} excluída(s); ${r.bloqueadas.length} ficaram por estarem em uso. ${exemplos}`);
      }
      router.refresh();
    });
  }

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section font-semibold">Plano de contas</h2>
        {podeGerir && (
          <div className="flex flex-wrap gap-2">
            <FaixasPorTipo empresaId={empresaId} faixas={faixas} />
            <ImportarCadastro tipo="plano" empresaId={empresaId} />
            <FormularioDaConta empresaId={empresaId} contas={todasAsContas} />
          </div>
        )}
      </div>

      {contas.length === 0 ? (
        <p className="text-ui text-fg-muted">Plano de contas vazio. Ele chega com a carga dos dados, ou cadastre as contas aqui.</p>
      ) : (
        // No casco das listas (02/12/2026, MEL-978): a contagem, o filtro por tipo como recorte (um segmento com
        // a contagem de cada tipo, como nas Transferências), a busca e as exclusões na barra; com conta marcada,
        // a barra vira a do lote.
        <CascoDaTabela
          contagem={contarItens(visiveis.length, "conta", "contas")}
          recortes={
            <SegmentedControl
              label="Filtrar por tipo"
              active={tipo ?? "todos"}
              onChange={(k) => setTipo(k === "todos" ? null : k)}
              items={[
                { key: "todos", label: "Todos", contagem: contas.length },
                ...TIPOS.filter((t) => porTipo.has(t)).map((t) => ({ key: t, label: ROTULO_DO_TIPO_DE_CONTA[t], contagem: porTipo.get(t) })),
              ]}
            />
          }
          busca={<CampoDeBusca compact placeholder="Código, reduzido ou descrição" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar no plano de contas" className="w-72 max-w-full" />}
          acoes={
            podeGerir && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmar("todas")}>
                Excluir todas
              </Button>
            )
          }
          lote={
            podeGerir && marcadas.size > 0 ? (
              <>
                <span className="font-semibold text-fg">
                  {marcadas.size} {marcadas.size === 1 ? "marcada" : "marcadas"}
                </span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setMarcadas(new Set())}>
                  Limpar
                </Button>
                <Button type="button" size="sm" variant="danger" className="ml-auto" onClick={() => setConfirmar("marcadas")}>
                  <Trash2 size={14} aria-hidden /> Excluir marcadas ({marcadas.size})
                </Button>
              </>
            ) : undefined
          }
        >
          {visiveis.length === 0 ? (
            <SemLinhas>Nenhuma conta com esse filtro.</SemLinhas>
          ) : (
            <TabelaPadrao>
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr className={CABECALHO}>
                    {podeGerir && (
                      <th className="w-8 py-2 pr-2">
                        <Checkbox checked={todasVisiveisMarcadas} onChange={alternarVisiveis} aria-label="Marcar todas as contas da lista" />
                      </th>
                    )}
                    <th className={TH}>Código</th>
                    <th className={TH}>Reduzido</th>
                    <th className={TH}>Descrição</th>
                    <th className={TH}>Tipo</th>
                    <th className="py-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((x) => (
                    <tr key={x.id} className={LINHA}>
                      {podeGerir && (
                        <td className="py-2 pr-2">
                          <Checkbox checked={marcadas.has(x.id)} onChange={() => alternar(x.id)} aria-label={`Marcar a conta ${x.codigo}`} />
                        </td>
                      )}
                      <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{x.codigo}</td>
                      <td className="py-2 pr-3 tabular-nums">{x.contaNumero ?? "—"}</td>
                      <td className={`py-2 pr-3 ${x.tipoSa === "S" ? "font-semibold" : ""}`}>{x.descricao}</td>
                      <td className="py-2 pr-3">{ROTULO_DO_TIPO_DE_CONTA[x.tipo] ?? x.tipo}</td>
                      <td className="py-2 whitespace-nowrap">
                        {podeGerir && (
                          <span className="flex items-center gap-1">
                            <FormularioDaConta empresaId={empresaId} contas={todasAsContas} conta={{ ...x }} />
                            <ExcluirConta empresaId={empresaId} contaId={x.id} codigo={x.codigo} />
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      )}

      <ConfirmDialog
        open={confirmar !== null}
        title={confirmar === "todas" ? `Excluir todo o plano de contas (${contas.length} contas)?` : `Excluir ${marcadas.size} conta(s) marcada(s)?`}
        description="Cada conta passa pela mesma conferência da exclusão de uma: a que estiver em uso (regra, contraparte, conta bancária, conta filha, lançamento ou gasto de cartão) fica, e as outras saem."
        confirmLabel="Excluir"
        destructive
        pending={pendente}
        error={erro}
        onConfirm={excluir}
        onCancel={() => {
          setConfirmar(null);
          setErro(null);
        }}
      />
    </section>
  );
}

// ─── Faixas de código por tipo ────────────────────────────────────────────

type Rascunho = Faixa & { chave: string };

function FaixasPorTipo({ empresaId, faixas }: { empresaId: string; faixas: Faixa[] }) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<Rascunho[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  function abrir() {
    setRascunho(faixas.map((f, i) => ({ ...f, chave: `f${i}` })));
    setErro(null);
    setAberto(true);
  }

  function mudar(chave: string, campo: "codigoDe" | "codigoAte", valor: string) {
    setRascunho((r) => r.map((f) => (f.chave === chave ? { ...f, [campo]: valor } : f)));
  }

  function salvar() {
    setErro(null);
    startTransition(async () => {
      const r = await salvarFaixasAction(
        empresaId,
        rascunho.map(({ tipo, codigoDe, codigoAte }) => ({ tipo, codigoDe, codigoAte })),
      );
      if ("error" in r) return setErro(r.error);
      setAberto(false);
      toast.success("Faixas de classificação salvas.");
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={abrir}>
        <Settings size={14} aria-hidden /> Faixas por tipo{faixas.length > 0 ? ` (${faixas.length})` : ""}
      </Button>
      <Modal open={aberto} onClose={() => setAberto(false)} title="Faixas de código por tipo" maxWidth="max-w-2xl">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            salvar();
          }}
        >
          <p className="text-ui text-fg-muted">
            Quando a planilha do plano não traz a coluna “Tipo”, o tipo da conta vem da faixa em que o código cai. Um código fora de toda faixa vira erro na importação, nunca é adivinhado. Faixas de tipos diferentes não podem se sobrepor.
          </p>
          <div className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto pr-1">
            {TIPOS.map((t) => {
              const doTipo = rascunho.filter((f) => f.tipo === t);
              return (
                <div key={t} className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-label font-medium">{ROTULO_DO_TIPO_DE_CONTA[t]}</span>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => setRascunho((r) => [...r, { tipo: t, codigoDe: "", codigoAte: "", chave: `n${Date.now()}${Math.random()}` }])} // nosemgrep: ajinabraham.njsscan.crypto.crypto_node.node_insecure_random_generator — não é segredo: chave de lista, semente de sorteio ou marca sem acesso (MEL-1032)
                    >
                      <Plus size={14} aria-hidden /> Faixa
                    </Button>
                  </div>
                  {doTipo.length === 0 ? (
                    <VazioDeSecao>Nenhuma faixa.</VazioDeSecao>
                  ) : (
                    doTipo.map((f) => (
                      <div key={f.chave} className="flex items-center gap-2">
                        <Input value={f.codigoDe} onChange={(e) => mudar(f.chave, "codigoDe", e.target.value)} placeholder="De (ex.: 1)" aria-label={`Início da faixa de ${ROTULO_DO_TIPO_DE_CONTA[t]}`} />
                        <span className="text-helper text-fg-muted">até</span>
                        <Input value={f.codigoAte} onChange={(e) => mudar(f.chave, "codigoAte", e.target.value)} placeholder="Até (ex.: 1.999)" aria-label={`Fim da faixa de ${ROTULO_DO_TIPO_DE_CONTA[t]}`} />
                        <Button type="button" size="icon" variant="ghost" aria-label="Remover faixa" onClick={() => setRascunho((r) => r.filter((x) => x.chave !== f.chave))}>
                          <Trash2 size={14} aria-hidden />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
          <FormFooter pending={pendente} submitLabel="Salvar faixas" onCancel={() => setAberto(false)} erro={erro} />
        </form>
      </Modal>
    </>
  );
}
