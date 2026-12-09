"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { History } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import {
  aprovarRetroativaAction,
  cancelarRetroativaAction,
  previaRetroativaAction,
  rejeitarRetroativaAction,
  solicitarRetroativaAction,
} from "@/app/(app)/contabil-core/actions";
import { ORIGENS, ROTULO_DA_ORIGEM, TERMO_DE_RESPONSABILIDADE, type Previa } from "@/lib/contabil-core/motor/regraRetroativa";
import { moeda } from "@/lib/contabil-core/tela";
import { formatInstantDateTime } from "@/lib/format";

// Aplicar a regra aos lançamentos já classificados (09/12/2026, porte do contabil-front `20714c49`, ADR-021).
// Editar a regra continua valendo só para frente. Daqui sai um PEDIDO, com período e motivo, que mostra a prévia
// do que mudaria; quem gere o setor Contábil (e não quem pediu) aprova, com o termo de responsabilidade, ou
// rejeita. Só a aprovação reescreve os lançamentos.

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const mesBr = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

/** O resumo da prévia: total, por origem, por mês, o aviso do período exportado e as primeiras linhas. */
export function ResumoDaPrevia({ previa }: { previa: Previa }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-ui">
        <strong>{previa.total}</strong> lançamento(s) passariam para <strong>{previa.contaNova}</strong>, somando {moeda(previa.valorTotal)}.
        {previa.semMudanca > 0 && ` ${previa.semMudanca} já estão como a regra e não mudam.`}
      </p>
      {previa.emPeriodoExportado > 0 && (
        <Aviso tom="atencao">
          {previa.emPeriodoExportado} lançamento(s) estão em período que já teve arquivo exportado. O que foi exportado ou entregue deixa de bater com o
          sistema.
        </Aviso>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <ul className="text-ui">
          {ORIGENS.filter((o) => previa.porOrigem[o] > 0).map((o) => (
            <li key={o} className="flex justify-between gap-3 border-b border-border/60 py-1">
              <span>{ROTULO_DA_ORIGEM[o]}</span>
              <span className="tabular-nums">{previa.porOrigem[o]}</span>
            </li>
          ))}
        </ul>
        <ul className="text-ui">
          {previa.porMes.map((m) => (
            <li key={m.mes} className="flex justify-between gap-3 border-b border-border/60 py-1">
              <span>{mesBr(m.mes)}</span>
              <span className="tabular-nums">
                {m.quantidade} · {moeda(m.valor)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <TabelaPadrao>
        <table className="w-full min-w-[640px] text-ui">
          <thead>
            <tr className="text-left text-label text-fg-muted">
              <th className="py-2 pr-3 font-medium">Data</th>
              <th className="py-2 pr-3 font-medium">Histórico do banco</th>
              <th className="py-2 pr-3 text-right font-medium">Valor</th>
              <th className="py-2 pr-3 font-medium">Conta hoje</th>
              <th className="py-2 font-medium">Origem</th>
            </tr>
          </thead>
          <tbody>
            {previa.itens.map((i) => (
              <tr key={i.transacaoId} className="border-t border-border/60">
                <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums">{dataBr(i.data)}</td>
                <td className="py-1.5 pr-3">{i.historico}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums whitespace-nowrap">{moeda(i.valor)}</td>
                <td className="py-1.5 pr-3">{i.contaAtual}</td>
                <td className="py-1.5">
                  {ROTULO_DA_ORIGEM[i.origem]}
                  {i.emPeriodoExportado && (
                    <span className="ml-1">
                      <Selo tom="atencao">Exportado</Selo>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>
      {previa.itensTruncados && <p className="text-helper text-fg-muted">A lista mostra os primeiros {previa.itens.length}; os totais contam todos.</p>}
    </div>
  );
}

/** O botão da linha da regra e o pedido: período, motivo, prévia e envio. */
export function AplicarAosAnteriores({ empresaId, regraId, texto }: { empresaId: string; regraId: string; texto: string }) {
  const base = useId();
  const [aberto, setAberto] = useState(false);
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [motivo, setMotivo] = useState("");
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  function fechar() {
    setAberto(false);
    setPrevia(null);
    setErro(null);
  }

  function verPrevia() {
    setErro(null);
    setPrevia(null);
    startTransition(async () => {
      const r = await previaRetroativaAction(empresaId, { regraId, de, ate });
      if ("error" in r) return setErro(r.error);
      setPrevia(r.previa);
    });
  }

  function pedir() {
    setErro(null);
    startTransition(async () => {
      const r = await solicitarRetroativaAction(empresaId, { regraId, de, ate, motivo });
      if ("error" in r) return setErro(r.error);
      fechar();
      toast.success("Pedido enviado. Quem gere o setor Contábil decide na aba Regras.");
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" size="xs" variant="ghost" onClick={() => setAberto(true)}>
        <History size={14} aria-hidden /> Aplicar aos anteriores
      </Button>
      <Modal open={aberto} onClose={fechar} title={`Aplicar a regra "${texto}" aos lançamentos já classificados`} maxWidth="max-w-4xl">
        <div className="flex flex-col gap-4">
          <Aviso tom="info">
            Editar a regra vale só para frente. Aqui você pede para reescrever os lançamentos já classificados do período que casam com ela, venham de
            qualquer origem. Nada muda agora: quem gere o setor Contábil (e não você) aprova ou rejeita.
          </Aviso>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <CampoForm label="De" htmlFor={`${base}-de`} required>
              <CampoData id={`${base}-de`} name="de" value={de} onChange={(v: string) => { setDe(v); setPrevia(null); }} />
            </CampoForm>
            <CampoForm label="Até" htmlFor={`${base}-ate`} required>
              <CampoData id={`${base}-ate`} name="ate" value={ate} onChange={(v: string) => { setAte(v); setPrevia(null); }} />
            </CampoForm>
            <Button type="button" variant="secondary" onClick={verPrevia} loading={pendente && !previa} disabled={!de || !ate}>
              Ver prévia
            </Button>
          </div>
          {previa && <ResumoDaPrevia previa={previa} />}
          {previa && previa.total > 0 && (
            <CampoForm label="Motivo" htmlFor={`${base}-mot`} required dica="Vai para quem decide e para a auditoria.">
              <Input id={`${base}-mot`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} autoComplete="off" />
            </CampoForm>
          )}
          <FormFooter
            pending={pendente && !!previa}
            submitLabel="Enviar o pedido"
            submitDisabled={!previa || previa.total === 0 || motivo.trim().length < 3}
            onSubmit={pedir}
            onCancel={fechar}
            erro={erro}
          />
        </div>
      </Modal>
    </>
  );
}

export type PedidoNaTela = {
  id: string;
  status: string;
  dataDe: string;
  dataAte: string;
  motivo: string;
  regra: { historico: string; descricao: string; dc: string };
  previa: Previa;
  solicitadoPor: string;
  doUsuario: boolean;
  decididoPor: string | null;
  decididoEm: Date | null;
  decisaoObservacao: string | null;
  lancamentosAlterados: number | null;
};

const SITUACAO: Record<string, { texto: string; tom: "atencao" | "sucesso" | "perigo" | "neutro" }> = {
  pendente: { texto: "Pendente", tom: "atencao" },
  aprovada: { texto: "Aprovado e aplicado", tom: "sucesso" },
  rejeitada: { texto: "Rejeitado", tom: "perigo" },
  cancelada: { texto: "Cancelado", tom: "neutro" },
};

/** A decisão: a prévia, o termo de responsabilidade e "Aprovar e aplicar", ou o motivo e "Rejeitar". */
function Decidir({ empresaId, pedido }: { empresaId: string; pedido: PedidoNaTela }) {
  const base = useId();
  const [aberto, setAberto] = useState<"aprovar" | "rejeitar" | null>(null);
  const [aceito, setAceito] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  function fechar() {
    setAberto(null);
    setAceito(false);
    setTexto("");
    setErro(null);
  }

  function decidir() {
    setErro(null);
    startTransition(async () => {
      if (aberto === "aprovar") {
        const r = await aprovarRetroativaAction(empresaId, pedido.id, { aceitoTermo: aceito, observacao: texto });
        if ("error" in r) return setErro(r.error);
        toast.success(`Regra aplicada a ${r.lancamentosAlterados} lançamento(s).`);
      } else {
        const r = await rejeitarRetroativaAction(empresaId, pedido.id, texto);
        if ("error" in r) return setErro(r.error);
        toast.success("Pedido rejeitado.");
      }
      fechar();
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" size="xs" onClick={() => setAberto("aprovar")}>
        Aprovar
      </Button>
      <Button type="button" size="xs" variant="ghost" onClick={() => setAberto("rejeitar")}>
        Rejeitar
      </Button>
      <Modal
        open={aberto !== null}
        onClose={fechar}
        title={aberto === "aprovar" ? `Aprovar e aplicar a regra "${pedido.regra.historico}"` : `Rejeitar o pedido da regra "${pedido.regra.historico}"`}
        maxWidth="max-w-4xl"
      >
        <div className="flex flex-col gap-4">
          <p className="text-ui">
            Pedido de {pedido.solicitadoPor}, de {dataBr(pedido.dataDe)} a {dataBr(pedido.dataAte)}. Motivo: {pedido.motivo}
          </p>
          {aberto === "aprovar" && (
            <>
              <ResumoDaPrevia previa={pedido.previa} />
              <Aviso tom="atencao">
                A aprovação refaz a prévia e aplica tudo ou nada: se entraram lançamentos no período depois do pedido, eles entram também. As partidas
                antigas ficam canceladas com o número do pedido; notas e comprovantes continuam ligados.
              </Aviso>
              <Checkbox checked={aceito} onChange={(e) => setAceito(e.target.checked)} label={TERMO_DE_RESPONSABILIDADE} />
            </>
          )}
          <CampoForm label={aberto === "aprovar" ? "Observação" : "Motivo da rejeição"} htmlFor={`${base}-txt`} required={aberto === "rejeitar"}>
            <Input id={`${base}-txt`} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} autoComplete="off" />
          </CampoForm>
          <FormFooter
            pending={pendente}
            submitLabel={aberto === "aprovar" ? "Aprovar e aplicar" : "Rejeitar"}
            submitDisabled={aberto === "aprovar" ? !aceito : texto.trim().length < 3}
            onSubmit={decidir}
            onCancel={fechar}
            erro={erro}
          />
        </div>
      </Modal>
    </>
  );
}

function Cancelar({ empresaId, pedidoId }: { empresaId: string; pedidoId: string }) {
  const [pendente, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();
  return (
    <Button
      type="button"
      size="xs"
      variant="ghost"
      loading={pendente}
      onClick={() =>
        startTransition(async () => {
          const r = await cancelarRetroativaAction(empresaId, pedidoId);
          if ("error" in r) return toast.error(r.error);
          toast.success("Pedido cancelado.");
          router.refresh();
        })
      }
    >
      Cancelar pedido
    </Button>
  );
}

/** Os pedidos da empresa, acima das regras: os pendentes com a decisão, e os decididos mais recentes. */
export function PedidosRetroativos({ empresaId, pedidos, podeDecidir }: { empresaId: string; pedidos: PedidoNaTela[]; podeDecidir: boolean }) {
  return (
    <TabelaPadrao>
      <table className="w-full min-w-[860px] text-ui">
        <thead>
          <tr className="text-left text-label text-fg-muted">
            <th className="py-2 pr-3 font-medium">Regra</th>
            <th className="py-2 pr-3 font-medium">Período</th>
            <th className="py-2 pr-3 text-right font-medium">Lançamentos</th>
            <th className="py-2 pr-3 font-medium">Pedido por</th>
            <th className="py-2 pr-3 font-medium">Situação</th>
            <th className="py-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {pedidos.map((p) => (
            <tr key={p.id} className="border-t border-border/60 align-top">
              <td className="py-2 pr-3">
                <span className="font-medium">{p.regra.historico}</span>
                <span className="block text-helper text-fg-muted">{p.motivo}</span>
              </td>
              <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
                {dataBr(p.dataDe)} a {dataBr(p.dataAte)}
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{p.lancamentosAlterados ?? p.previa.total}</td>
              <td className="py-2 pr-3">{p.solicitadoPor}</td>
              <td className="py-2 pr-3">
                <Selo tom={SITUACAO[p.status]?.tom ?? "neutro"}>{SITUACAO[p.status]?.texto ?? p.status}</Selo>
                {p.decididoPor && p.decididoEm && (
                  <span className="block text-helper text-fg-muted">
                    {p.decididoPor} · {formatInstantDateTime(p.decididoEm)}
                    {p.decisaoObservacao ? ` · ${p.decisaoObservacao}` : ""}
                  </span>
                )}
              </td>
              <td className="py-2 whitespace-nowrap">
                {p.status === "pendente" && (
                  <span className="flex items-center gap-1">
                    {podeDecidir && !p.doUsuario && <Decidir empresaId={empresaId} pedido={p} />}
                    {p.doUsuario && <Cancelar empresaId={empresaId} pedidoId={p.id} />}
                    {!podeDecidir && !p.doUsuario && <span className="text-helper text-fg-muted">Aguarda quem gere o setor</span>}
                    {podeDecidir && p.doUsuario && <span className="text-helper text-fg-muted">Outra pessoa decide</span>}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TabelaPadrao>
  );
}
