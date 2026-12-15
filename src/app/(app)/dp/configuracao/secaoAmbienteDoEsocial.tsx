import { SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { AvisoDoAmbiente, EscolhaDoAmbiente } from "@/components/dp2/AmbienteDoEsocial";
import { ambienteDaEmpresa } from "@/lib/dp2/esocial/ambienteServidor";
import { NOME_DO_AMBIENTE } from "@/lib/dp2/esocial/ambiente";
import type { ContextoDaAba } from "./endereco";

/**
 * O ambiente do eSocial da empresa (15/12/2026, FUN-1353): produção para os
 * clientes, produção restrita para a empresa de teste. A troca acerta os
 * eventos da fila e a produção pede confirmação (regras em ambiente.ts).
 */
export async function SecaoAmbienteDoEsocial({ ctx }: { ctx: ContextoDaAba }) {
  const atual = await ambienteDaEmpresa(ctx.tenantId, ctx.empresaId);
  return (
    <SecaoDeConfiguracao
      titulo="Ambiente do eSocial"
      descricao="Para onde o Assinador envia os eventos desta empresa: a produção vale como declaração oficial; a produção restrita é o ambiente de testes do governo."
      acao={<span className="text-helper text-fg-muted">{atual ? `Hoje: ${NOME_DO_AMBIENTE[atual]}` : "Ainda não escolhido"}</span>}
    >
      <div className="flex flex-col gap-3">
        {atual && <AvisoDoAmbiente ambiente={atual} />}
        {ctx.somenteLeitura ? <p className="text-helper text-fg-muted">{ctx.somenteLeitura}</p> : <EscolhaDoAmbiente companyId={ctx.empresaId} atual={atual} legendaOculta />}
      </div>
    </SecaoDeConfiguracao>
  );
}
