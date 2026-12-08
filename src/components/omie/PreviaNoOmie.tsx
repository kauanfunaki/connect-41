"use client";

// A prévia do que vai mudar no Omie, antes de confirmar (08/12/2026, MEL-1150
// fase 2, módulo 4). É a peça de tela da base de gravação (fase 1, módulo 1):
// todo módulo que grava no Omie do cliente mostra esta prévia — contas a pagar
// e a receber, os contratos de serviço (08/12/2026); compras, cobrança e
// produção depois.
//
// O que ela diz, de cima para baixo:
//   1. o aviso "Vai gravar no Omie da empresa X" — é o Omie do cliente;
//   2. cada gravação: o título ("Lançar o pagamento no Omie"), o registro numa
//      linha e os campos que mudam, "no Omie hoje → depois";
//   3. os avisos da gravação (baixa parcial, rateio entre categorias…);
//   4. Voltar e Confirmar, com o erro do Omie traduzido no rodapé.
//
// Com várias gravações (o lote, as parcelas), cada uma vira um bloco recolhível,
// fechado, com o resumo na linha (a regra dos recolhíveis, 08/10/2026); até
// três, abertas.

import { ArrowRight, CloudUpload } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FormFooter } from "@/components/ui/FormFooter";
import type { MudancaNoOmie, PreviaDaGravacao } from "@/lib/integracoes/omie/gravacao";

/** Acima disto, cada gravação num bloco recolhível. */
const ABERTAS_ATE = 3;

function Mudancas({ mudancas, inclusao }: { mudancas: MudancaNoOmie[]; inclusao: boolean }) {
  return (
    <dl className="divide-y divide-border-soft">
      {mudancas.map((m) => (
        <div key={m.campo} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3 sm:gap-3">
          <dt className="text-ui text-fg-secondary">{m.rotulo}</dt>
          <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-ui sm:col-span-2">
            {!inclusao && (
              <>
                <span className={`break-words tabular-nums ${m.antes ? "text-fg-muted line-through" : "text-fg-muted"}`}>{m.antes ?? "vazio"}</span>
                <ArrowRight size={12} aria-label="passa a" className="shrink-0 self-center text-fg-muted" />
              </>
            )}
            <span className="break-words font-medium tabular-nums text-fg">{m.depois ?? "vazio"}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function UmaGravacao({ previa }: { previa: PreviaDaGravacao }) {
  return (
    <div className="flex flex-col gap-2">
      <Mudancas mudancas={previa.mudancas} inclusao={previa.tipo === "incluir" || previa.tipo === "faturar"} />
      {previa.avisos.map((a) => (
        <Aviso key={a} tom="info">
          {a}
        </Aviso>
      ))}
    </div>
  );
}

export function PreviaNoOmie({
  empresa,
  previas,
  pendente,
  erro,
  rotuloDoConfirmar,
  onConfirmar,
  onVoltar,
  rodape = "modal",
}: {
  /** O nome da empresa do Omie em que a gravação cai. */
  empresa: string;
  previas: PreviaDaGravacao[];
  pendente: boolean;
  /** O erro da confirmação, já traduzido (a mensagem do Omie vai junto). */
  erro: string | null;
  /** "Confirmar e gravar no Omie", "Pagar 3 contas no Omie"… */
  rotuloDoConfirmar?: string;
  onConfirmar: () => void;
  onVoltar: () => void;
  /** Onde o rodapé gruda: na janela (`modal`) ou no painel lateral (`lateral`). */
  rodape?: "modal" | "lateral";
}) {
  const varias = previas.length > ABERTAS_ATE;
  const desfaz = previas.some((p) => p.tipo === "desfazer");
  return (
    <div className="flex flex-col gap-4">
      <Aviso tom="atencao" icone={<CloudUpload />}>
        <strong className="font-semibold">Vai gravar no Omie da empresa {empresa}.</strong>{" "}
        {previas.length > 1 ? `São ${previas.length} gravações. ` : ""}
        Confira antes de confirmar: o Connect grava lá e relê o registro logo depois.
      </Aviso>

      {previas.map((p, i) =>
        varias ? (
          <BlocoRecolhivel key={`${p.codigoDeIntegracao}-${i}`} titulo={p.titulo} resumo={p.registro} espacoDaAcao="pr-4">
            <UmaGravacao previa={p} />
          </BlocoRecolhivel>
        ) : (
          <section key={`${p.codigoDeIntegracao}-${i}`} className="flex flex-col gap-1">
            <h3 className="text-label font-semibold text-fg">{p.titulo}</h3>
            <p className="text-helper text-fg-muted break-words">{p.registro}</p>
            <UmaGravacao previa={p} />
          </section>
        )
      )}

      <FormFooter
        pending={pendente}
        submitLabel={rotuloDoConfirmar ?? "Confirmar e gravar no Omie"}
        pendingLabel="Gravando no Omie…"
        cancelLabel="Voltar"
        onCancel={onVoltar}
        onSubmit={onConfirmar}
        submitVariant={desfaz ? "danger" : "primary"}
        erro={erro}
        fixo={rodape}
      />
    </div>
  );
}
