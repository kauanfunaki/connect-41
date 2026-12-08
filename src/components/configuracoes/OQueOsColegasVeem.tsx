"use client";

import { useActionState, useEffect, useState } from "react";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { LinhaDeAjuste } from "@/components/ui/LinhaDeAjuste";
import { useToast } from "@/components/ui/Toast";
import { ConteudoDoCartaoDePerfil } from "@/components/shared/ConteudoDoCartaoDePerfil";
import { LIMITE_DAS_PERGUNTAS, type CartaoDePerfil, type OpcoesDoPerfil } from "@/lib/perfil/cartao";
import type { OpcoesDoPerfilState } from "@/app/(app)/configuracoes/perfil-actions";

type Acao = (prev: OpcoesDoPerfilState, form: FormData) => Promise<OpcoesDoPerfilState>;

/** O que cada opção mostraria hoje, já no formato do cartão; nulo quando não há dado. */
export type ValoresDoPerfil = { aniversario: string | null; desde: string | null; cargo: string | null };

type Props = {
  opcoes: OpcoesDoPerfil;
  valores: ValoresDoPerfil;
  /** O cartão de hoje (foto, nome, setores e conquistas), para a prévia; nulo esconde a prévia. */
  cartao: CartaoDePerfil | null;
  action: Acao;
};

/**
 * Sua conta › "O que os colegas veem" (08/12/2026, FUN-1193): as opções do
 * cartão de perfil, todas desligadas por padrão, numa lista de ajustes
 * (`LinhaDeAjuste`) com o "Salvar" no pé. Ao lado, a prévia do cartão como os
 * colegas vão ver, mudando junto com as chaves.
 *
 * Opção sem dado aparece mesmo assim, travada e com o caminho: o aniversário
 * pelo bloco "Aniversário" desta tela; a data de entrada e o cargo pela ficha
 * de colaborador, que quem cuida do DP completa.
 */
export function OQueOsColegasVeem({ opcoes, valores, cartao, action }: Props) {
  const [estado, setEstado] = useState(opcoes);
  const [state, formAction, isPending] = useActionState(action, null);
  const toast = useToast();
  const mudar = (parte: Partial<OpcoesDoPerfil>) => setEstado((e) => ({ ...e, ...parte }));

  useEffect(() => {
    if (state && "success" in state) toast.success("Pronto: os colegas veem o seu cartão assim.");
  }, [state, toast]);

  const ligadoComDado = (ligado: boolean, valor: string | null) => ligado && valor !== null;
  const previa: CartaoDePerfil | null = cartao && {
    ...cartao,
    ehVoce: false,
    aniversario: ligadoComDado(estado.aniversario, valores.aniversario) ? valores.aniversario : null,
    desde: ligadoComDado(estado.desde, valores.desde) ? valores.desde : null,
    cargo: ligadoComDado(estado.cargo, valores.cargo) ? valores.cargo : null,
    perguntas: estado.perguntas && estado.textoDasPerguntas.trim() ? estado.textoDasPerguntas.trim() : null,
  };

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {/* As chaves vão em campos escondidos: a `LinhaDeAjuste` é controlada. */}
      <input type="hidden" name="aniversario" value={estado.aniversario ? "1" : "0"} />
      <input type="hidden" name="desde" value={estado.desde ? "1" : "0"} />
      <input type="hidden" name="cargo" value={estado.cargo ? "1" : "0"} />
      <input type="hidden" name="perguntas" value={estado.perguntas ? "1" : "0"} />
      <input type="hidden" name="textoDasPerguntas" value={estado.textoDasPerguntas} />

      <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
        <div className="min-w-0 divide-y divide-border rounded-lg border border-border">
          <LinhaDeAjuste
            titulo="Aniversário"
            dica="Só dia e mês, nunca o ano."
            ligado={ligadoComDado(estado.aniversario, valores.aniversario)}
            aoMudar={(ligado) => mudar({ aniversario: ligado })}
            disabled={valores.aniversario === null}
            desligado={valores.aniversario === null ? "Informe a data no bloco Aniversário, acima, para poder mostrar." : "Os colegas não veem o seu aniversário."}
          >
            <p className="text-ui text-fg-secondary">Os colegas veem: {valores.aniversario}</p>
          </LinhaDeAjuste>
          <LinhaDeAjuste
            titulo="No escritório desde"
            dica="Mês e ano da entrada, da sua ficha de colaborador. Nunca o dia."
            ligado={ligadoComDado(estado.desde, valores.desde)}
            aoMudar={(ligado) => mudar({ desde: ligado })}
            disabled={valores.desde === null}
            desligado={valores.desde === null ? "Sem data de entrada na sua ficha de colaborador. Quem cuida do DP pode completar." : "Os colegas não veem desde quando você está no escritório."}
          >
            <p className="text-ui text-fg-secondary">Os colegas veem: {valores.desde}</p>
          </LinhaDeAjuste>
          <LinhaDeAjuste
            titulo="Cargo"
            dica="O nome do cargo da sua ficha de colaborador, sem nível nem salário."
            ligado={ligadoComDado(estado.cargo, valores.cargo)}
            aoMudar={(ligado) => mudar({ cargo: ligado })}
            disabled={valores.cargo === null}
            desligado={valores.cargo === null ? "Sem cargo na sua ficha de colaborador. Quem cuida do DP pode completar." : "Os colegas não veem o seu cargo."}
          >
            <p className="text-ui text-fg-secondary">Os colegas veem: {valores.cargo}</p>
          </LinhaDeAjuste>
          <LinhaDeAjuste
            titulo="Pode me perguntar sobre"
            dica="Os assuntos em que você pode ajudar os colegas. Texto curto."
            ligado={estado.perguntas}
            aoMudar={(ligado) => mudar({ perguntas: ligado })}
            desligado="Os colegas não veem sobre o que podem perguntar a você."
            acao={
              <span className="text-helper text-fg-muted tabular-nums">
                {estado.textoDasPerguntas.length} de {LIMITE_DAS_PERGUNTAS}
              </span>
            }
          >
            <Input
              id="perfil-perguntas"
              aria-label="Pode me perguntar sobre"
              value={estado.textoDasPerguntas}
              maxLength={LIMITE_DAS_PERGUNTAS}
              placeholder="Ex.: eSocial, folha de pagamento, Excel."
              onChange={(e) => mudar({ textoDasPerguntas: e.target.value })}
            />
          </LinhaDeAjuste>
        </div>

        {previa && (
          <div className="flex flex-col gap-2 lg:w-72">
            <p className="c41-rotulo">Como os colegas veem</p>
            <div className="rounded-lg border border-border-strong bg-surface-elevated p-3 shadow-lg">
              <ConteudoDoCartaoDePerfil cartao={previa} />
            </div>
          </div>
        )}
      </div>

      <FormFooter pending={isPending} submitLabel="Salvar" erro={state && "error" in state ? state.error : undefined} semDivisoria />
    </form>
  );
}
