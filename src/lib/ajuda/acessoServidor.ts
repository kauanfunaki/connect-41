import { cache } from "react";
import { getTenantModuleStates, type ModuleState } from "@/lib/modules";
import type { AuthContext } from "@/lib/auth/context";
import { telasEscondidasParaQuem } from "@/lib/telasEscondidasServidor";
import { configDoHelpdesk } from "@/lib/chamados/contexto";
import { temAcessoAoModulo } from "@/lib/chamados/consultas";
import { modulosQueAPessoaAbre } from "./acesso";

// O que a pessoa lê na ajuda, com o que vem do banco. A regra está em
// `acesso.ts`; o layout a chama direto, porque já leu tudo isto.
export const ajudaDaPessoa = cache(async (ctx: AuthContext): Promise<{ estados: ModuleState[]; abre: Set<string> }> => {
  const [estados, chamados] = await Promise.all([
    getTenantModuleStates(ctx.tenantId),
    // Os Chamados não derrubam a ajuda: na dúvida, a tela deles fica de fora.
    configDoHelpdesk(ctx.tenantId)
      .then((config) => temAcessoAoModulo({ ctx, config }))
      .catch((err) => {
        console.error("[ajuda] acesso aos chamados", err);
        return false;
      }),
  ]);
  const escondidas = await telasEscondidasParaQuem(ctx, estados);
  return { estados, abre: modulosQueAPessoaAbre({ quem: ctx, estados, chamados, escondidas }) };
});
