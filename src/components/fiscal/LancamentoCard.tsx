"use client";

import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/Badge";
import { Selo, tomDaVariante } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { Select } from "@/components/ui/Select";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";

type Categoria = { id: string; name: string };
type Centro = { id: string; nome: string };

type Lancamento = {
  id: string;
  kind: "PAGAR" | "RECEBER";
  status: "PROVISORIO" | "CONFERIDO" | "PAGO" | "CANCELADO";
  dueDateLabel: string;
  amountLabel: string;
  categoria: string | null;
  contraparte: string;
  centroDeCusto?: string | null;
  /** Em quantas parcelas nasceu, quando nasceu das duplicatas da nota (23/10). */
  parcelas?: number | null;
  /** Cada parcela ligada à nota (1:N desde 23/10), na ordem da nota. */
  parcelasLancadas?:
    | { id: string; indice: number; status: "PROVISORIO" | "CONFERIDO" | "PAGO" | "CANCELADO"; vencimentoLabel: string; valorLabel: string }[]
    | null;
};

/**
 * O que as duplicatas da nota decidem (23/10) — a prévia de
 * `planoDaNota`, calculada no servidor. `null`: a nota não diz nada.
 */
type DuplicatasDaNota =
  | { tipo: "PARCELAS"; parcelas: { indice: number; numero: string | null; vencimentoLabel: string; valorLabel: string }[] }
  | { tipo: "VENCIMENTO"; numero: string | null }
  | { tipo: "RECUSADO"; motivo: string }
  | null;

type Props = {
  lancamento: Lancamento | null;
  /** `null` quando o documento não pode virar lançamento — traz o porquê. */
  impedimento: string | null;
  direcao: "PAGAR" | "RECEBER" | "INDEFINIDA";
  vencimentoPresumidoIso: string;
  duplicatas?: DuplicatasDaNota;
  categorias: Categoria[];
  /** Centros de custo ativos da empresa do documento. Sem nenhum, o campo não aparece. */
  centros?: Centro[];
  podeDecidir: boolean;
  lancarAction: (
    documentoId: string,
    opcoes: { categoriaId?: string | null; vencimento?: string | null; centroDeCustoId?: string | null }
  ) => Promise<{ error: string } | { ok: true; entryId: string }>;
  estornarAction: (documentoId: string) => Promise<{ error: string } | { ok: true }>;
  documentoId: string;
};

const STATUS_LABEL = {
  PROVISORIO: "Provisório",
  CONFERIDO: "Conferido",
  PAGO: "Pago",
  CANCELADO: "Cancelado",
} as const;

// Cancelado saiu de cena: neutro (07/10/2026), o `neutral` do Badge.
const STATUS_VARIANTE = {
  PROVISORIO: "warning",
  CONFERIDO: "info",
  PAGO: "success",
  CANCELADO: "neutral",
} as const;

/**
 * O lançamento da nota no financeiro. Desde 08/12/2026 (Notion 07/12, ponto
 * 39, alternativa A do tema 17, MEL-1216) é uma seção da coluna das ações da
 * ficha, junto do Destino e do "Corrigir documento", e não um cartão próprio
 * de largura cheia: quem desenha a moldura é a página.
 */
export function LancamentoCard({
  lancamento,
  impedimento,
  direcao,
  vencimentoPresumidoIso,
  duplicatas = null,
  categorias,
  centros = [],
  podeDecidir,
  lancarAction,
  estornarAction,
  documentoId,
}: Props) {
  const [pendente, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [categoriaId, setCategoriaId] = useState("");
  const [vencimento, setVencimento] = useState(vencimentoPresumidoIso);
  const [centroId, setCentroId] = useState("");

  function lancar() {
    setErro(null);
    startTransition(async () => {
      const r = await lancarAction(documentoId, { categoriaId: categoriaId || null, vencimento, centroDeCustoId: centroId || null });
      if ("error" in r) setErro(r.error);
    });
  }

  return (
    <section aria-labelledby="lancamento-da-nota">
      <h2 id="lancamento-da-nota" className="c41-rotulo mb-2">Lançamento</h2>

      {lancamento ? (
        <>
          <p className="text-helper text-fg-muted mb-4">
            {/* "Provisório" só significa alguma coisa se a tela disser o que
                falta: nasce a conferir, e alguém precisa olhar. */}
            {lancamento.status === "PROVISORIO"
              ? "Nasceu deste documento e ainda não foi conferido por ninguém."
              : "Originado deste documento."}
          </p>
          <div className="flex items-center gap-2 flex-wrap mb-4">
            <Badge variant={lancamento.kind === "PAGAR" ? "warning" : "success"}>
              {lancamento.kind === "PAGAR" ? "A pagar" : "A receber"}
            </Badge>
            <Selo tom={tomDaVariante(STATUS_VARIANTE[lancamento.status])}>{STATUS_LABEL[lancamento.status]}</Selo>
          </div>
          {/* Rótulo em cima e valor embaixo, como as fichas "Documento" e
              "Partes" logo acima — era rótulo à esquerda e valor empurrado
              para a direita, com fio embaixo, o único desenho diferente da
              página. */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
            {/* Parcelada pelas duplicatas, a ficha é a da 1ª parcela; todas
                estão listadas logo abaixo, e todas ligadas a esta nota. */}
            <ItemDaFicha
              rotulo={lancamento.parcelas && lancamento.parcelas > 1 ? `Valor (1ª de ${lancamento.parcelas} parcelas)` : "Valor"}
              valor={lancamento.amountLabel}
              numerico
            />
            <ItemDaFicha
              rotulo={lancamento.parcelas && lancamento.parcelas > 1 ? "Vencimento da 1ª parcela" : "Vencimento"}
              valor={lancamento.dueDateLabel}
              numerico
            />
            <ItemDaFicha rotulo="Contraparte" valor={lancamento.contraparte} />
            <ItemDaFicha rotulo="Categoria" valor={lancamento.categoria ?? "—"} />
            {lancamento.centroDeCusto !== undefined && (
              <ItemDaFicha rotulo="Centro de custo" valor={lancamento.centroDeCusto ?? "—"} />
            )}
          </dl>
          {lancamento.parcelasLancadas && lancamento.parcelasLancadas.length > 1 && (
            <ul className="divide-y divide-border border border-border rounded-md mt-4">
              {lancamento.parcelasLancadas.map((p, _i, todas) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-body">
                  <span className="text-fg-secondary">
                    {p.indice}/{todas.length}
                  </span>
                  <span className="tnum text-fg">{p.vencimentoLabel}</span>
                  <span className="tnum text-fg">{p.valorLabel}</span>
                  <Selo tom={tomDaVariante(STATUS_VARIANTE[p.status])}>{STATUS_LABEL[p.status]}</Selo>
                </li>
              ))}
            </ul>
          )}

          {podeDecidir && (
            <div className="flex items-center justify-end gap-3 mt-4">
              {/* Com confirmação (achado do polimento de 30/09): o estorno apaga o
                  título do financeiro num clique, e o botão fica onde a mão vai. */}
              <ConfirmActionButton
                action={async () => {
                  const r = await estornarAction(documentoId);
                  return "error" in r ? r : null;
                }}
                label="Estornar lançamento"
                title="Estornar o lançamento?"
                description={
                  lancamento.parcelas && lancamento.parcelas > 1
                    ? `As ${lancamento.parcelas} parcelas saem do financeiro e o documento volta para Pendente. Dá para lançar de novo depois.`
                    : "O título sai do financeiro e o documento volta para Pendente. Dá para lançar de novo depois."
                }
                confirmLabel="Estornar"
                successMessage="Lançamento estornado."
                destructive
                size="md"
              />
            </div>
          )}
        </>
      ) : impedimento ? (
        <p className="text-helper text-fg-secondary">{impedimento}</p>
      ) : !podeDecidir ? (
        <p className="text-helper text-fg-muted">
          Este documento ainda não virou lançamento. Só a coordenação do fiscal lança.
        </p>
      ) : (
        <>
          {/* Uma coluna: a seção mora na coluna estreita das ações (08/12/2026). */}
          <FieldGrid columns="">
            <CampoForm
              label="Categoria"
              htmlFor="categoria"
              dica={
                direcao === "PAGAR"
                  ? "Obrigatória: despesa sem classificação não fecha o DRE. Fica como padrão desta contraparte."
                  : "Opcional no recebimento."
              }
            >
              <Select id="categoria" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
                <option value="">{direcao === "PAGAR" ? "Escolha…" : "Sem categoria"}</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </CampoForm>
            {/* Parcelada pelas duplicatas, cada parcela vence no dia da sua — o
                campo some para não sugerir que ele manda (a action o ignora). */}
            {duplicatas?.tipo !== "PARCELAS" && (
              <CampoForm
                label="Vencimento"
                htmlFor="vencimento"
                helper={
                  duplicatas?.tipo === "VENCIMENTO"
                    ? `O da duplicata${duplicatas.numero ? ` ${duplicatas.numero}` : ""} da nota.`
                    : duplicatas?.tipo === "RECUSADO"
                      ? `Presumido em 30 dias. ${duplicatas.motivo}`
                      : "Presumido em 30 dias — a nota não traz duplicata."
                }
              >
                <CampoData id="vencimento" value={vencimento} onChange={(v) => setVencimento(v)} />
              </CampoForm>
            )}
            {centros.length > 0 && (
              <CampoForm
                label="Centro de custo"
                htmlFor="centro-de-custo"
                dica="Opcional. Em branco, vale o centro padrão da contraparte, se houver."
              >
                <Select id="centro-de-custo" value={centroId} onChange={(e) => setCentroId(e.target.value)}>
                  <option value="">Padrão da contraparte / sem centro</option>
                  {centros.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            )}
          </FieldGrid>
          {duplicatas?.tipo === "PARCELAS" && (
            <div className="mt-4">
              <p className="text-helper text-fg-muted mb-2">
                {/* Menos texto (MEL-979): vencimento e valor de cada parcela estão na lista abaixo. */}
                A conta nasce em <span className="font-medium text-fg">{duplicatas.parcelas.length} parcelas</span>, todas na
                competência da nota.
              </p>
              <ul className="divide-y divide-border border border-border rounded-md">
                {duplicatas.parcelas.map((p) => (
                  <li key={p.indice} className="flex items-center justify-between gap-3 px-3 py-2 text-body">
                    <span className="text-fg-secondary">
                      {p.indice}/{duplicatas.parcelas.length}
                      {p.numero ? <span className="text-fg-muted"> · dup. {p.numero}</span> : null}
                    </span>
                    <span className="tnum text-fg">{p.vencimentoLabel}</span>
                    <span className="tnum text-fg">{p.valorLabel}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/* O botão diz o que nasce (08/12/2026): a conta a pagar ou a receber. */}
          <Button type="button" onClick={lancar} disabled={pendente} className="mt-4 w-full">
            {pendente ? "Lançando…" : direcao === "PAGAR" ? "Lançar a pagar" : direcao === "RECEBER" ? "Lançar a receber" : "Lançar"}
          </Button>
        </>
      )}

      {erro && <p className="text-helper text-danger mt-3">{erro}</p>}
    </section>
  );
}

/** Um par rótulo/valor da ficha, no desenho do `InfoRow` das fichas vizinhas. */
function ItemDaFicha({ rotulo, valor, numerico = false }: { rotulo: string; valor: string; numerico?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-helper text-fg-muted mb-0.5">{rotulo}</dt>
      <dd className={`text-body text-fg truncate ${numerico ? "tnum" : ""}`}>{valor}</dd>
    </div>
  );
}
