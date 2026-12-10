"use client";

import { useId, useState } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { Button } from "@/components/ui/Button";

/**
 * O valor que o Connect já sabe, escrito no lugar do campo, com o "trocar" para
 * a exceção (09/12/2026, MEL-1280, escolhas X4 e X6 da página de opções do DP):
 * "Faltas: 2 · de Atestados e faltas · trocar". O DP deixa de digitar o que o
 * sistema deduz (faltas do período, férias vencidas, 13º adiantado, a data do
 * pagamento, o município pelo CEP, a matrícula gerada, o FPAS da atividade).
 *
 * - Fechado, o formulário envia `valor` num campo escondido com o `name`.
 * - "trocar" mostra o campo de verdade (`children`, que leva o mesmo `name`) e
 *   o "usar o automático", que volta ao valor deduzido.
 * - `vazio` é o texto quando o Connect não sabe ("Sem faltas no período"); sem
 *   valor deduzido e sem texto de vazio, o campo já começa aberto.
 *
 * Regra escrita em docs/DESIGN-SYSTEM-DP.md.
 */
export function ValorComTrocar({
  rotulo,
  name,
  valor,
  texto,
  origem,
  vazio,
  dica,
  trocadoDeInicio = false,
  className = "",
  children,
}: {
  rotulo: string;
  name: string;
  /** O valor deduzido, como o formulário o envia ("2", "2026-12-05"). */
  valor: string;
  /** Como o valor aparece ("2 faltas", "05/12/2026"); sem ele, o próprio `valor`. */
  texto?: React.ReactNode;
  /** De onde veio: "de Atestados e faltas", "da configuração". */
  origem?: string;
  /** O texto quando não há valor deduzido. */
  vazio?: string;
  dica?: string;
  /** Começa com o campo aberto (o valor já gravado difere do deduzido). */
  trocadoDeInicio?: boolean;
  className?: string;
  /** O campo que aparece no "trocar", com o mesmo `name`. */
  children: React.ReactNode;
}) {
  const id = useId();
  const semValor = valor === "" && !vazio;
  const [trocando, setTrocando] = useState(trocadoDeInicio || semValor);
  if (trocando) {
    return (
      <div className={className}>
        {children}
        {!semValor && (
          <Button type="button" variant="linkMuted" className="mt-1 text-helper" onClick={() => setTrocando(false)}>
            Usar o automático
          </Button>
        )}
      </div>
    );
  }
  return (
    <CampoForm label={rotulo} htmlFor={id} dica={dica} className={className}>
      <div id={id} className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5">
        <input type="hidden" name={name} value={valor} />
        <span className="text-input text-fg">{valor === "" ? vazio : (texto ?? valor)}</span>
        {origem && <span className="text-helper text-fg-muted">{origem}</span>}
        <Button type="button" variant="link" className="text-helper" onClick={() => setTrocando(true)}>
          trocar<span className="sr-only"> {rotulo}</span>
        </Button>
      </div>
    </CampoForm>
  );
}
