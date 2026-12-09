"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { Aviso } from "@/components/ui/Aviso";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToast } from "@/components/ui/Toast";
import { SearchableSelect, type Opcao } from "@/components/shared/SearchableSelect";
import { alterarComposicaoAction, obterComposicaoAction, reclassificarAction } from "@/app/(app)/contabil-core/actions";
import { valorDoComponente } from "@/lib/contabil-core/motor/fila";
import { dec, igual, somaTodos, texto as textoDec, type Dec } from "@/lib/contabil-core/motor/decimal";
import { moeda } from "@/lib/contabil-core/tela";

// Trocar a classificação de uma transação já lançada (Fase 3, 09/11/2026): reclassificar (uma conta
// nova, sem desfazer e refazer à mão) e compor em vários pares (ADR-017: juros, multa e principal da
// mesma linha do banco). As duas pedem motivo, que vai para as partidas canceladas e para a auditoria.

/** O que a transação tem hoje, para o Reclassificar abrir preenchido (09/12/2026). */
type Atual = { contaId: string; historico: string; partes: number };

export function Reclassificar({ empresaId, transacaoId, contas }: { empresaId: string; transacaoId: string; contas: Opcao[] }) {
  const base = useId();
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [atual, setAtual] = useState<Atual | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // O aviso que pede confirmação (09/12/2026): com ele na tela, o próximo envio confirma.
  const [aviso, setAviso] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  function fechar() {
    setAberto(false);
    setAviso(null);
  }

  // Abre com a conta e o histórico de hoje (09/12/2026): antes o formulário vinha vazio e o contador
  // redigitava o histórico para trocar só a conta. Se a leitura falhar, abre vazio, como antes.
  async function abrir() {
    setAberto(true);
    setErro(null);
    setAviso(null);
    setAtual(null);
    setCarregando(true);
    const r = await obterComposicaoAction(empresaId, transacaoId);
    setCarregando(false);
    if ("error" in r) return setAtual({ contaId: "", historico: "", partes: 0 });
    const cs = r.composicao.componentes;
    setAtual({ contaId: cs.length === 1 ? cs[0].contaId : "", historico: cs[0]?.historico ?? "", partes: cs.length });
  }

  function enviar(form: FormData) {
    setErro(null);
    const dados = Object.fromEntries(["contaId", "descricao", "motivo"].map((k) => [k, String(form.get(k) ?? "")]));
    startTransition(async () => {
      const r = await reclassificarAction(empresaId, { ...dados, transacaoId, confirmarAviso: aviso !== null });
      if ("aviso" in r) return setAviso(r.aviso);
      if ("error" in r) return setErro(r.error);
      fechar();
      toast.success("Transação reclassificada.");
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" size="xs" variant="ghost" onClick={abrir}>
        Reclassificar
      </Button>
      <Modal open={aberto} onClose={fechar} title="Reclassificar a transação" maxWidth="max-w-lg">
        {carregando || !atual ? (
          <p className="text-ui text-fg-muted">Carregando…</p>
        ) : (
          <form action={enviar} className="flex flex-col gap-4">
            {atual.partes > 1 && (
              <Aviso tom="info">
                Hoje a transação está composta em {atual.partes} lançamentos. Reclassificar junta tudo numa conta só; para mexer nas partes, use Compor.
              </Aviso>
            )}
            <CampoForm label="Conta contábil" htmlFor={`${base}-conta`} required>
              <SearchableSelect id={`${base}-conta`} name="contaId" options={contas} defaultValue={atual.contaId} placeholder="Escolha a conta" onChange={() => setAviso(null)} />
            </CampoForm>
            <CampoForm label="Histórico do lançamento" htmlFor={`${base}-hist`} required>
              <Input id={`${base}-hist`} name="descricao" defaultValue={atual.historico} maxLength={500} autoComplete="off" required />
            </CampoForm>
            <CampoForm label="Motivo" htmlFor={`${base}-mot`} required dica="Fica nas partidas canceladas e na auditoria.">
              <Input id={`${base}-mot`} name="motivo" maxLength={300} autoComplete="off" required />
            </CampoForm>
            {aviso && <Aviso tom="atencao">{aviso}</Aviso>}
            <FormFooter pending={pendente} submitLabel={aviso ? "Reclassificar mesmo assim" : "Reclassificar"} onCancel={fechar} erro={erro} />
          </form>
        )}
      </Modal>
    </>
  );
}

type Linha = { contaId: string; historico: string; valor: string };

export function Compor({ empresaId, transacaoId, contas }: { empresaId: string; transacaoId: string; contas: Opcao[] }) {
  const base = useId();
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [cabecalho, setCabecalho] = useState<{ historico: string; valor: string; vigente: string } | null>(null);
  const [pendente, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  async function abrir() {
    setAberto(true);
    setErro(null);
    setAviso(null);
    setCarregando(true);
    const r = await obterComposicaoAction(empresaId, transacaoId);
    setCarregando(false);
    if ("error" in r) return setErro(r.error);
    const c = r.composicao;
    setCabecalho({ historico: c.historico, valor: c.valor, vigente: c.lancamentoVigenteId });
    setLinhas(c.componentes.map((x) => ({ contaId: x.contaId, historico: x.historico, valor: x.valor.replace(".", ",") })));
  }

  const valores = linhas.map((l) => valorDoComponente(l.valor));
  const total: Dec | null = valores.every((v): v is Dec => v !== null) ? somaTodos(valores as Dec[]) : null;
  const fecha = !!cabecalho && total !== null && igual(total, dec(cabecalho.valor));
  const muda = (i: number, campo: keyof Linha, v: string) => {
    if (campo === "contaId") setAviso(null);
    setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: v } : l)));
  };

  function salvar() {
    if (!cabecalho) return;
    setErro(null);
    startTransition(async () => {
      const r = await alterarComposicaoAction(empresaId, { transacaoId, lancamentoVigenteId: cabecalho.vigente, motivo, componentes: linhas, confirmarAviso: aviso !== null });
      if ("aviso" in r) return setAviso(r.aviso);
      if ("error" in r) return setErro(r.error);
      setAberto(false);
      toast.success("Composição salva.");
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" size="xs" variant="ghost" onClick={abrir}>
        Compor
      </Button>
      <Modal open={aberto} onClose={() => setAberto(false)} title="Compor a transação em vários lançamentos" maxWidth="max-w-3xl">
        {carregando ? (
          <p className="text-ui text-fg-muted">Carregando…</p>
        ) : cabecalho ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (fecha && motivo.trim().length >= 3) salvar();
            }}
          >
            <p className="text-ui">
              {cabecalho.historico} · <strong>{moeda(cabecalho.valor)}</strong>
            </p>
            {linhas.map((l, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[1.4fr_1.4fr_0.8fr_auto] sm:items-end">
                <CampoForm label={i === 0 ? "Conta" : ""} htmlFor={`${base}-c${i}`}>
                  <SearchableSelect id={`${base}-c${i}`} name={`conta${i}`} options={contas} defaultValue={l.contaId} onChange={(v) => muda(i, "contaId", v)} placeholder="Conta" aria-label={i === 0 ? undefined : `Conta do componente ${i + 1}`} />
                </CampoForm>
                <CampoForm label={i === 0 ? "Histórico" : ""} htmlFor={`${base}-h${i}`}>
                  <Input id={`${base}-h${i}`} aria-label={i === 0 ? undefined : `Histórico do componente ${i + 1}`} value={l.historico} onChange={(e) => muda(i, "historico", e.target.value)} maxLength={500} autoComplete="off" />
                </CampoForm>
                <CampoForm label={i === 0 ? "Valor" : ""} htmlFor={`${base}-v${i}`}>
                  <Input id={`${base}-v${i}`} aria-label={i === 0 ? undefined : `Valor do componente ${i + 1}`} value={l.valor} onChange={(e) => muda(i, "valor", e.target.value)} inputMode="decimal" autoComplete="off" />
                </CampoForm>
                <Button type="button" size="icon" variant="ghost" aria-label={`Tirar o componente ${i + 1}`} disabled={linhas.length === 1} onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>
                  <Trash2 size={14} aria-hidden />
                </Button>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setLinhas((ls) => [...ls, { contaId: "", historico: "", valor: "" }])}>
                <Plus size={14} aria-hidden /> Componente
              </Button>
              <span className={`text-ui tabular-nums ${fecha ? "text-success-fg" : "text-danger"}`}>
                Soma: {total ? moeda(textoDec(total)) : "—"} {fecha ? "(fecha)" : "(precisa fechar o valor da transação)"}
              </span>
            </div>
            <CampoForm label="Motivo" htmlFor={`${base}-mot`} required>
              <Input id={`${base}-mot`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} autoComplete="off" />
            </CampoForm>
            {aviso && <Aviso tom="atencao">{aviso}</Aviso>}
            <FormFooter pending={pendente} submitLabel={aviso ? "Salvar mesmo assim" : "Salvar composição"} submitDisabled={!fecha || motivo.trim().length < 3} onCancel={() => setAberto(false)} erro={erro} />
          </form>
        ) : (
          erro && (
            <p role="alert" className="text-helper text-danger">
              {erro}
            </p>
          )
        )}
      </Modal>
    </>
  );
}
