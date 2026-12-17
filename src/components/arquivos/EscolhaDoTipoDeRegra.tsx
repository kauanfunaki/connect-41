"use client";

import { Sparkles } from "lucide-react";
import { Radio, RadioGroup } from "@/components/ui/RadioGroup";
import { Selo } from "@/components/ui/Selo";
import { DEFINICAO_DO_TIPO, GRUPOS_DE_REGRA, TIPOS_DE_REGRA } from "@/lib/drive/regrasDaPasta/tipos";

/**
 * O que a regra faz, em cartões por grupo (17/12/2026, FUN-1420): com dez tipos,
 * a lista suspensa escondia a diferença entre eles. Cada cartão diz o resultado
 * numa frase, e o grupo diz se o arquivo muda de nome, vira outro ou é lido.
 */
export function EscolhaDoTipoDeRegra({ valor, onChange }: { valor: string; onChange: (tipo: string) => void }) {
  return (
    <RadioGroup valor={valor || null} onChange={onChange} aria-label="O que a regra faz" classeDasOpcoes="flex flex-col gap-5">
      {GRUPOS_DE_REGRA.map((g) => (
        <div key={g.codigo} role="group" aria-label={g.rotulo} className="flex flex-col gap-2">
          <div>
            <h4 className="c41-rotulo">{g.rotulo}</h4>
            <p className="mt-1 text-helper text-fg-secondary">{g.explicacao}</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {TIPOS_DE_REGRA.filter((t) => DEFINICAO_DO_TIPO[t].grupo === g.codigo).map((t) => (
              <Radio
                key={t}
                valor={t}
                rotulo={
                  <span className="flex flex-wrap items-center gap-2">
                    {DEFINICAO_DO_TIPO[t].rotulo}
                    {DEFINICAO_DO_TIPO[t].usaIa && <SeloDeIa />}
                  </span>
                }
                descricao={DEFINICAO_DO_TIPO[t].explicacao}
              />
            ))}
          </div>
        </div>
      ))}
    </RadioGroup>
  );
}

/** O tipo lê com IA: tem custo por documento, com teto por mês. */
export function SeloDeIa() {
  return (
    <Selo tom="marca" icone={<Sparkles />}>
      Usa IA
    </Selo>
  );
}
