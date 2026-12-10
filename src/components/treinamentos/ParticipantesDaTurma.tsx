"use client";

import { useTransition } from "react";
import Link from "next/link";
import { CheckCheck, UserX } from "lucide-react";
import type { TrainingParticipantStatus } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { PrazoDaLinha, type SituacaoDoPrazo } from "@/components/shared/PrazoDaLinha";
import { MenuDoRegistro } from "@/components/pessoas/MenuDoRegistro";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { SITUACAO_DO_PARTICIPANTE } from "@/components/pessoas/rotulosDoDP";

export type ParticipanteDaTurma = {
  id: string;
  personId: string;
  nome: string;
  empresa: string | null;
  status: TrainingParticipantStatus;
  /** "dd/mm/aaaa" ou null. */
  validoAte: string | null;
  prazo: SituacaoDoPrazo | null;
  semData: string;
};

type Resultado = { error: string } | null;

/** As situações que se escolhem à mão; "Vencido" a validade calcula (fica só para quem já está nele). */
const MARCAVEIS = (Object.keys(SITUACAO_DO_PARTICIPANTE) as TrainingParticipantStatus[]).filter((s) => s !== "VENCIDO");

/**
 * Os participantes da turma numa tabela com caixa de marcar (09/12/2026,
 * MEL-1280, D-TRE-2): depois da aula, "Marcar como Realizado" para todos de
 * uma vez, na barra do lote; a situação de uma linha num seletor que grava ao
 * escolher. Era um formulário com seletor e "Atualizar" por participante.
 */
export function ParticipantesDaTurma({
  participantes,
  podeMarcar,
  marcar,
  remover,
}: {
  participantes: ParticipanteDaTurma[];
  podeMarcar: boolean;
  marcar: (ids: string[], status: string) => Promise<Resultado>;
  /** Só o administrador (13/10/2026): sem ela, o "⋯" de remover não aparece. */
  remover?: (participantId: string) => Promise<void>;
}) {
  const toast = useToast();
  const [selecionadas, setSelecionadas] = useSelecaoDasLinhas(participantes.map((p) => p.id));
  const [pendente, startTransition] = useTransition();
  const todas = participantes.length > 0 && participantes.every((p) => selecionadas.has(p.id));

  function gravar(ids: string[], status: TrainingParticipantStatus, depois?: () => void) {
    startTransition(async () => {
      const r = await marcar(ids, status);
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      toast.success(ids.length === 1 ? `Situação gravada: ${SITUACAO_DO_PARTICIPANTE[status]}.` : `${ids.length} participantes marcados como ${SITUACAO_DO_PARTICIPANTE[status]}.`);
      depois?.();
    });
  }

  const alternar = (id: string) =>
    setSelecionadas((antes) => {
      const novo = new Set(antes);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  return (
    <>
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              {podeMarcar && (
                <th className={COLUNA_PELO_CONTEUDO}>
                  <Checkbox
                    checked={todas}
                    onChange={() => setSelecionadas(todas ? new Set() : new Set(participantes.map((p) => p.id)))}
                    aria-label="Marcar todos os participantes"
                  />
                </th>
              )}
              <th>Colaborador</th>
              <th>Empresa</th>
              <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
              <th className={COLUNA_PELO_CONTEUDO}>Válido até</th>
              {remover && <CabecalhoDeAcoes />}
            </tr>
          </thead>
          <tbody>
            {participantes.map((p) => (
              <tr key={p.id}>
                {podeMarcar && (
                  <td className={COLUNA_PELO_CONTEUDO}>
                    <Checkbox checked={selecionadas.has(p.id)} onChange={() => alternar(p.id)} aria-label={`Marcar ${p.nome}`} />
                  </td>
                )}
                <td>
                  <Link href={`/pessoas/${p.personId}`} className="font-semibold text-fg hover:text-brand transition-colors">
                    <TextoDaCelula>{p.nome}</TextoDaCelula>
                  </Link>
                </td>
                <td>
                  <TextoDaCelula className="text-fg-secondary">{p.empresa ?? "—"}</TextoDaCelula>
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  {podeMarcar ? (
                    <Select
                      compact
                      aria-label={`Situação de ${p.nome}`}
                      value={p.status}
                      disabled={pendente}
                      onChange={(e) => gravar([p.id], e.target.value as TrainingParticipantStatus)}
                    >
                      {(p.status === "VENCIDO" ? [...MARCAVEIS, "VENCIDO" as const] : MARCAVEIS).map((s) => (
                        <option key={s} value={s} disabled={s === "VENCIDO"}>
                          {SITUACAO_DO_PARTICIPANTE[s]}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <span className="text-fg-secondary">{SITUACAO_DO_PARTICIPANTE[p.status]}</span>
                  )}
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <span className="inline-flex items-center gap-2">
                    {p.validoAte && <span className="text-fg-secondary">{p.validoAte}</span>}
                    <PrazoDaLinha situacao={p.prazo} rotulos={{ vencido: "Vencido", longe: "Em dia", semData: p.semData }} />
                  </span>
                </td>
                {remover && (
                  <td className={COLUNA_PELO_CONTEUDO}>
                    <MenuDoRegistro size="sm" titulo={`Remover ${p.nome} da turma?`} onRemover={() => remover(p.id)} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>

      {podeMarcar && (
        <BulkActionBar count={selecionadas.size} onClear={() => setSelecionadas(new Set())}>
          <Button size="sm" disabled={pendente} onClick={() => gravar([...selecionadas], "REALIZADO", () => setSelecionadas(new Set()))}>
            <CheckCheck size={14} /> Marcar como Realizado
          </Button>
          <Button size="sm" variant="secondary" disabled={pendente} onClick={() => gravar([...selecionadas], "AUSENTE", () => setSelecionadas(new Set()))}>
            <UserX size={14} /> Ausente
          </Button>
        </BulkActionBar>
      )}
    </>
  );
}
