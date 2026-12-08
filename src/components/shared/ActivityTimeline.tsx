"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { formatInstantDateTime } from "@/lib/format";
import { renderRichText } from "@/lib/richText";
import { agruparPorMes } from "@/lib/datas/agruparPorMes";

const ACTIVITY_LABEL: Record<string, string> = {
  NOTE: "Nota",
  STATUS_CHANGE: "Mudança de estágio",
  DOCUMENT: "Documento",
  HANDOFF: "Transferência",
  MENTION: "Menção",
};

/** O que move o caso (estágio, transferência) sai em destaque; o resto, neutro. */
const IMPORTANTE = new Set(["STATUS_CHANGE", "HANDOFF"]);

const TUDO = "";

export type ActivityEntry = {
  id: string;
  type: string;
  content: string | null;
  createdAt: Date;
  userName: string;
  contextLabel?: string | null;
};

type Props = {
  activities: ActivityEntry[];
  emptyLabel?: string;
  titulo?: string;
};

const rotulo = (tipo: string) => ACTIVITY_LABEL[tipo] ?? tipo;

/**
 * A linha do tempo das fichas (empresa e pessoa), num cartão com título.
 *
 * Desde 07/12/2026 (Notion, ponto 28, opção A): agrupada por mês, com o
 * filtro por tipo no canto do título ("Tudo", "Nota", "Mudança de estágio"…,
 * só os tipos que aparecem) e a contagem do que está à vista. O tipo de cada
 * registro vai num selo, com a pessoa e a data embaixo. Antes era uma lista só,
 * sem filtro, com rolagem própria dentro do cartão.
 */
export function ActivityTimeline({ activities, emptyLabel = "Nenhuma atividade registrada ainda.", titulo = "Linha do tempo" }: Props) {
  const [tipo, setTipo] = useState(TUDO);
  const tipos = [...new Set(activities.map((a) => a.type))];
  const visiveis = tipo === TUDO ? activities : activities.filter((a) => a.type === tipo);
  const meses = agruparPorMes(visiveis, (a) => new Date(a.createdAt));

  return (
    <ListaComTitulo
      titulo={titulo}
      contagem={visiveis.length}
      rotuloDaContagem={visiveis.length === 1 ? "1 registro" : `${visiveis.length} registros`}
      acao={
        tipos.length > 1 ? (
          <div className="w-48">
            <Select compact aria-label="Tipo de registro" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value={TUDO}>Tudo</option>
              {tipos.map((t) => (
                <option key={t} value={t}>
                  {rotulo(t)}
                </option>
              ))}
            </Select>
          </div>
        ) : undefined
      }
    >
      {meses.length === 0 ? (
        <div className="px-4">
          <VazioDeSecao icone={<History />}>{emptyLabel}</VazioDeSecao>
        </div>
      ) : (
        <div className="space-y-4 p-4">
          {meses.map((mes) => (
            <section key={mes.chave} aria-label={mes.rotulo}>
              <h3 className="c41-rotulo mb-2">{mes.rotulo}</h3>
              <ol>
                {mes.itens.map((a, i) => {
                  const importante = IMPORTANTE.has(a.type);
                  return (
                    <li key={a.id} className="relative flex gap-3 pb-4 last:pb-0">
                      {i < mes.itens.length - 1 && <span aria-hidden className="absolute bottom-0 left-2.5 top-6 w-px bg-border" />}
                      <span
                        aria-hidden
                        className={`relative flex size-5 flex-shrink-0 items-center justify-center rounded-full border ${
                          importante ? "border-brand bg-brand-subtle" : "border-border-strong bg-surface-hover"
                        }`}
                      >
                        <span className={`size-1.5 rounded-full ${importante ? "bg-brand" : "bg-fg-muted"}`} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Selo tom={importante ? "marca" : "neutro"}>{rotulo(a.type)}</Selo>
                          {a.contextLabel && <span className="min-w-0 break-words text-ui text-fg">{a.contextLabel}</span>}
                        </div>
                        <p className="mt-0.5 text-helper text-fg-muted">
                          {a.userName} · <span className="tabular-nums">{formatInstantDateTime(new Date(a.createdAt))}</span>
                        </p>
                        {a.content && <div className="mt-1 text-body text-fg-secondary">{renderRichText(a.content)}</div>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </ListaComTitulo>
  );
}
