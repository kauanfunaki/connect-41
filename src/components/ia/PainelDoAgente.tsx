"use client";

import { useActionState, useState } from "react";
import { Selo, tomDaVariante } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { SlideOver } from "@/components/ui/SlideOver";
import { Aviso } from "@/components/ui/Aviso";
import { salvarAgente, restaurarPadraoDoAgente, type AgenteState } from "@/app/(app)/ceci/actions";
import { SAUDE_LABEL, SAUDE_VARIANTE, SAUDE_EXPLICACAO, moeda, resumoDoGasto } from "@/lib/ia/tela";
import type { LinhaDeAgente } from "@/lib/ia/data";

/**
 * O painel do "Configurar" de um agente, na aba Agentes da Ceci (era
 * `/admin/ia` até 08/12/2026, tema 18B): o que ele faz, o modelo, as
 * ferramentas e o formulário (ligado, tetos e modelo).
 *
 * O mesmo painel de antes (o do cartão de 20/10/2026), tirado do cartão em
 * 04/12/2026 (MEL-1064) porque agora dois desenhos abrem ele: o cartão da Ceci
 * e a linha das outras utilizações de IA.
 *
 * Sem `podeAjustar` (quem é da Tech e não é administrador), o painel mostra o
 * agente e os tetos em texto, sem o formulário.
 */
export function PainelDoAgente({
  linha,
  aberto,
  aoFechar,
  podeAjustar = true,
}: {
  linha: LinhaDeAgente;
  aberto: boolean;
  aoFechar: () => void;
  podeAjustar?: boolean;
}) {
  return (
    <SlideOver open={aberto} onClose={aoFechar} title={linha.def.label} width="max-w-lg" fundo="leve">
      {podeAjustar ? <DetalheDoAgente linha={linha} /> : <AgenteSoParaVer linha={linha} />}
    </SlideOver>
  );
}

/** O que o agente faz e os tetos que valem, para quem não ajusta. */
function AgenteSoParaVer({ linha }: { linha: LinhaDeAgente }) {
  return (
    <div className="flex flex-col gap-4">
      <SobreOAgente linha={linha} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-border-soft pt-4 text-ui">
        <dt className="c41-rotulo pt-0.5">Situação</dt>
        <dd className="text-fg">{linha.enabled ? "Ligado" : "Desligado"}</dd>
        <dt className="c41-rotulo pt-0.5">Teto de gasto</dt>
        <dd className="text-fg tabular-nums">{moeda(linha.tetoMensalCentavos)}</dd>
        <dt className="c41-rotulo pt-0.5">Teto de chamadas</dt>
        <dd className="text-fg tabular-nums">{linha.tetoMensalChamadas}</dd>
      </dl>
      <Aviso tom="info">Só o Administrador ou o Super Admin muda o agente, os tetos e o modelo.</Aviso>
    </div>
  );
}

function SobreOAgente({ linha }: { linha: LinhaDeAgente }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Selo tom={tomDaVariante(SAUDE_VARIANTE[linha.saude])}>{SAUDE_LABEL[linha.saude]}</Selo>
        <span className="text-fs-2 tabular-nums text-fg-secondary">{resumoDoGasto(linha.gasto)} neste mês</span>
      </div>
      <p className="text-ui text-fg-secondary">{linha.def.description}</p>
      <p className="text-fs-2 text-fg-muted">{SAUDE_EXPLICACAO[linha.saude]}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-fs-2 text-fg-muted">
        <span>
          modelo <code className="text-fg-secondary">{linha.model}</code>
        </span>
        {!linha.temPrecoConhecido && (
          // Vale dizer antes de gastar, e não só depois: com este modelo, o
          // teto em reais não vai proteger nada.
          <span className="text-warning-fg">sem preço na tabela — o gasto não será apurado</span>
        )}
        {linha.def.ferramentas.length === 0 && <span>não usa ferramentas</span>}
        <span>{linha.def.escreve ? "escreve sozinho" : "propõe, não escreve"}</span>
      </div>
    </div>
  );
}

function DetalheDoAgente({ linha }: { linha: LinhaDeAgente }) {
  const [state, formAction, isPending] = useActionState<AgenteState, FormData>(salvarAgente, null);
  const [restaurando, setRestaurando] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <SobreOAgente linha={linha} />

      <form action={formAction} className="flex flex-col gap-3 border-t border-border-soft pt-4">
        <input type="hidden" name="agentCode" value={linha.def.code} />

        {state && "error" in state && <Aviso>{state.error}</Aviso>}
        {state && "success" in state && <Aviso tom="sucesso">Configuração salva.</Aviso>}

        <Checkbox id={`enabled-${linha.def.code}`} name="enabled" defaultChecked={linha.enabled} label="Agente ligado" />

        <FieldGrid>
          <CampoForm
            label="Teto de gasto"
            htmlFor={`cap-cents-${linha.def.code}`}
            dica={`Em branco usa o padrão: ${moeda(linha.def.tetoMensalCentavos)}. Zero bloqueia.`}
          >
            <CampoTetoEmReais
              id={`cap-cents-${linha.def.code}`}
              name="monthlyCapCents"
              centavos={linha.override?.monthlyCapCents ?? null}
              padrao={linha.def.tetoMensalCentavos}
            />
          </CampoForm>

          <CampoForm
            label="Teto de chamadas"
            htmlFor={`cap-calls-${linha.def.code}`}
            dica={`Em branco usa o padrão: ${linha.def.tetoMensalChamadas}. É o que segura quando o preço do modelo é desconhecido.`}
          >
            <Input
              id={`cap-calls-${linha.def.code}`}
              name="monthlyCapCalls"
              type="number"
              min={0}
              step={1}
              defaultValue={linha.override?.monthlyCapCalls ?? ""}
              placeholder={String(linha.def.tetoMensalChamadas)}
            />
          </CampoForm>
        </FieldGrid>

        <CampoForm label="Modelo" htmlFor={`model-${linha.def.code}`} dica="Em branco usa o modelo da faixa do agente — o recomendado.">
          <Input id={`model-${linha.def.code}`} name="model" defaultValue={linha.override?.model ?? ""} placeholder={linha.model} />
        </CampoForm>

        {/* Salvar à direita, o primário por último; "Voltar ao padrão"
            descarta a configuração e fica separado, à esquerda. */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-soft pt-3">
          {linha.temOverride && (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto"
              disabled={restaurando}
              onClick={async () => {
                setRestaurando(true);
                await restaurarPadraoDoAgente(linha.def.code);
                setRestaurando(false);
              }}
            >
              {restaurando ? "Restaurando…" : "Voltar ao padrão"}
            </Button>
          )}
          <Button type="submit" disabled={isPending}>
            {isPending ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </form>
    </div>
  );
}

/** "1.234,56" — o valor do campo de reais, sem o "R$" (que é o prefixo). */
function reaisDoCampo(centavos: number): string {
  return Number(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Centavos do que se digitou em reais: "12", "12,5", "1.234,56" ou "12.50".
 * Vazio volta vazio (o padrão do catálogo); o que não é valor volta como veio,
 * e a action recusa com a mensagem dela.
 */
function centavosDoCampo(texto: string): string {
  const limpo = texto.replace(/R\$/i, "").replace(/\s/g, "");
  if (limpo === "") return "";
  const decimal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  if (!/^\d+(\.\d{0,2})?$/.test(decimal)) return limpo;
  return String(Math.round(Number(decimal) * 100));
}

/**
 * O teto de gasto em reais, com "R$" (15/10/2026): era um número de
 * centavos, com o sufixo "centavos". A action continua recebendo centavos —
 * a conta vai num campo escondido com o mesmo nome de antes.
 */
function CampoTetoEmReais({ id, name, centavos, padrao }: { id: string; name: string; centavos: number | null; padrao: number }) {
  const [texto, setTexto] = useState(centavos === null ? "" : reaisDoCampo(centavos));
  return (
    <>
      <Input
        id={id}
        inputMode="decimal"
        prefix="R$"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder={reaisDoCampo(padrao)}
      />
      <input type="hidden" name={name} value={centavosDoCampo(texto)} />
    </>
  );
}
