// A base para gravar no Omie — o lado que fala com o Omie, o espelho e a
// auditoria (08/12/2026, MEL-1150 fase 1, módulo 1). As regras puras estão em
// ./gravacao.ts; quem pode, em ./permissaoDeGravacao.ts; a fila, em ./fila.ts.
//
// O caminho de uma gravação (`gravarNoOmie`):
//
//   1. a porta: o módulo do Connect ligado e a pessoa no setor dele (`gravar`
//      ou `desfazer`), a empresa em foco, a conta do Omie da empresa, o
//      código de integração no formato do Connect;
//   2. a conferência do módulo, se ele tem uma (o título mudou no Omie desde
//      a prévia? — módulo 4);
//   3. a gravação, na fila de escrita da conta (`escrita: true`): uma por vez
//      na conta inteira, e a pausa que o Omie pedir vale para todos;
//   4. a releitura do próprio registro (o Consultar… dele) e o espelho
//      atualizado pelo módulo, sem esperar a leitura de 6 em 6 horas;
//   5. a auditoria, com o que o Omie respondeu — a recusa também.
//
// **Repetir não duplica.** A gravação leva o código de integração do Connect.
// Se o mesmo pedido chega duas vezes (clique duplo, "tentar de novo" depois de
// um erro de rede), o Omie responde "já cadastrado para o código de integração"
// ou "já está sendo processada" — e a base relê pelo código e dá o pedido por
// feito (`ja_existia`), em vez de erro ou de um segundo registro. Sem resposta
// do Omie, a base também relê antes de dizer que não gravou.
//
// Nenhum módulo grava por aqui ainda: os módulos 4 em diante (contas, compras,
// cobrança, produção, contratos) passam por esta base. A NFS-e (que já grava)
// usa a mesma regra de permissão; o caminho dela, com a fila de emissões e o
// cron que acompanha a prefeitura, segue em ./emissaoServidor.ts.

import { randomBytes } from "node:crypto";
import { logAudit } from "@/lib/audit";
import type { AuthContext } from "@/lib/auth/context";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { getModuleDef } from "@/lib/module-catalog";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { formatInstantTime } from "@/lib/format";
import type { CredencialOmie } from "./cliente";
import { contaDaEmpresa } from "./emissaoServidor";
import { chamarOmieNaFila, pausaAte, type OpcoesDaFila } from "./fila";
import {
  AVISO_SEM_RELEITURA,
  codigoValido,
  ehJaCadastradoNoOmie,
  ehRedundanteNoOmie,
  ehSemRespostaDoOmie,
  mensagemDeSucesso,
  PREFIXO_DO_CODIGO,
  respostaRecusada,
  resumoDaResposta,
  traduzirFalhaDoOmie,
  type MudancaNoOmie,
  type ResultadoDaGravacao,
  type ResumoDaResposta,
} from "./gravacao";
import { acessoAGravarNoOmie, recusaDaGravacao, type NivelDaGravacao } from "./permissaoDeGravacao";

/** O código de integração de uma prévia nova: "C41" e 17 letras ou algarismos sorteados. */
export function novoCodigoDeIntegracao(): string {
  const alfabeto = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const bytes = randomBytes(17);
  let s = PREFIXO_DO_CODIGO;
  for (const b of bytes) s += alfabeto[b % 32];
  return s;
}

/** Uma chamada ao Omie: o serviço (`financas/contapagar`), o método e o parâmetro. */
export type ChamadaAoOmie = { modulo: string; metodo: string; param: Record<string, unknown> };

export type PedidoDeGravacao<R> = {
  ctx: AuthContext;
  /** A empresa do Connect dona da conta do Omie. */
  companyId: string;
  /** O módulo do Connect que grava (`bpo_contas_pagar`): é o setor dele que decide quem pode. */
  moduloDoConnect: string;
  nivel: NivelDaGravacao;
  /** A ação, como o módulo a chama ("conta_pagar.incluir") — vai para a auditoria. */
  acao: string;
  /** O que a prévia mostrou: vai para a auditoria, campo a campo. */
  mudancas: MudancaNoOmie[];
  /**
   * O código de integração da prévia (`novoCodigoDeIntegracao` ou
   * `codigoDoRegistro`), ou `null` na ação que não cria registro (baixar,
   * alterar pelo código do Omie).
   */
  codigoDeIntegracao: string | null;
  /** O registro do Connect que a gravação toca, para a auditoria ("FinanceEntry", id). */
  entidade?: { tipo: string; id: string };
  /** A gravação, com o código de integração já no campo do serviço. */
  gravacao: ChamadaAoOmie;
  /**
   * A releitura do registro. `resposta` é o resumo da gravação; nulo quando a
   * resposta não veio (repetição ou erro de rede) — aí o módulo relê pelo
   * código de integração.
   */
  releitura: (resposta: ResumoDaResposta | null) => ChamadaAoOmie;
  /** Atualiza o espelho com o registro relido e devolve o que a tela mostra. */
  aoReler: (corpo: unknown) => Promise<R>;
  /**
   * Antes de gravar (módulo 4: o título mudou no Omie desde a prévia?).
   * Devolve o motivo da recusa, ou `null` para seguir.
   */
  conferirAntes?: (cred: CredencialOmie) => Promise<string | null>;
  /**
   * A resposta inteira da gravação, antes da releitura — para o módulo cuja
   * resposta traz o próprio registro (o GerarBoleto devolve o boleto, que o
   * Consultar do título não traz inteiro).
   */
  aoGravar?: (corpo: unknown) => void;
  /** Só para teste: o fetch do Omie de mentira, e o relógio. */
  opcoes?: Pick<OpcoesDaFila, "fetch" | "agora">;
};

/** Quem pode gravar por este módulo, com o módulo ligado. */
export async function acessoDoModulo(
  ctx: AuthContext,
  moduloDoConnect: string
): Promise<{ ligado: boolean; acesso: Record<NivelDaGravacao, boolean>; nome: string }> {
  const [setores, ligado] = await Promise.all([setoresDoModulo(ctx.tenantId, moduloDoConnect), isModuleEnabled(ctx.tenantId, moduloDoConnect)]);
  const def = getModuleDef(moduloDoConnect);
  const setor = setores ?? def?.sectorCode ?? [];
  return { ligado, acesso: acessoAGravarNoOmie(ctx, setor, ligado), nome: def?.label ?? moduloDoConnect };
}

export async function gravarNoOmie<R>(p: PedidoDeGravacao<R>): Promise<ResultadoDaGravacao<R>> {
  const { ctx } = p;
  if (!ctx.tenantId || !ctx.userId) return { ok: false, motivo: "permissao", erro: "Não autenticado." };

  // 1. A porta.
  const porta = await acessoDoModulo(ctx, p.moduloDoConnect);
  if (!porta.acesso[p.nivel]) return { ok: false, motivo: "permissao", erro: recusaDaGravacao(p.nivel, porta.ligado, porta.nome) };
  // Uma empresa por vez no BPO (21/10/2026): com foco, só grava nele.
  const foraDoFoco = await recusaDoFoco(ctx, [p.companyId]);
  if (foraDoFoco) return { ok: false, motivo: "foco", erro: foraDoFoco };
  if (p.codigoDeIntegracao !== null && !codigoValido(p.codigoDeIntegracao)) {
    return { ok: false, motivo: "codigo", erro: "O pedido veio sem o código da prévia. Abra a prévia de novo antes de confirmar." };
  }
  // O código vai na própria gravação — é ele que faz o Omie não duplicar. Módulo
  // que esqueceu de pô-lo no campo do serviço não grava.
  if (p.codigoDeIntegracao !== null && !JSON.stringify(p.gravacao.param).includes(`"${p.codigoDeIntegracao}"`)) {
    throw new Error(`A gravação ${p.gravacao.metodo} não leva o código de integração no parâmetro.`);
  }
  const c = await contaDaEmpresa(ctx.tenantId, p.companyId);
  if (!c.ok) return { ok: false, motivo: "conta", erro: c.erro };
  const cred = c.conta.cred;
  const fila = { fetch: p.opcoes?.fetch, agora: p.opcoes?.agora };

  // Conta em pausa por bloqueio do Omie: avisa antes de chamar.
  const pausa = pausaAte(cred, p.gravacao.metodo, (p.opcoes?.agora ?? Date.now)());
  if (pausa) {
    return {
      ok: false,
      motivo: "pausa",
      erro: `O Omie pediu uma pausa nas gravações desta conta. Tente de novo depois das ${formatInstantTime(new Date(pausa), { hour: "2-digit", minute: "2-digit" })}.`,
    };
  }

  // 2. A conferência do módulo.
  if (p.conferirAntes) {
    const motivo = await p.conferirAntes(cred);
    if (motivo) return { ok: false, motivo: "conferencia", erro: motivo };
  }

  const auditar = (ok: boolean, detalhes: Record<string, unknown>) =>
    logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      // Escrita por extenso: o catálogo da auditoria (acoes.test.ts) lê o código daqui.
      action: "integration.omie.gravacao",
      entityType: p.entidade?.tipo,
      entityId: p.entidade?.id,
      ok,
      metadata: JSON.parse(
        JSON.stringify({
          companyId: p.companyId,
          acao: p.acao,
          servico: p.gravacao.modulo,
          metodo: p.gravacao.metodo,
          codigoDeIntegracao: p.codigoDeIntegracao,
          mudancas: p.mudancas,
          ...detalhes,
        })
      ),
    });

  const reler = async (resposta: ResumoDaResposta | null): Promise<{ registro: R } | { erro: unknown }> => {
    try {
      const r = p.releitura(resposta);
      const corpo = await chamarOmieNaFila(cred, r.modulo, r.metodo, r.param, fila);
      return { registro: await p.aoReler(corpo) };
    } catch (erro) {
      return { erro };
    }
  };

  // 3. A gravação.
  let resposta: ResumoDaResposta | null = null;
  let resultado: "gravado" | "ja_existia" = "gravado";
  try {
    const corpo = await chamarOmieNaFila(cred, p.gravacao.modulo, p.gravacao.metodo, p.gravacao.param, { ...fila, escrita: true });
    p.aoGravar?.(corpo);
    resposta = resumoDaResposta(corpo);
  } catch (err) {
    const repetida = ehJaCadastradoNoOmie(err) || ehRedundanteNoOmie(err);
    const semResposta = !repetida && ehSemRespostaDoOmie(err);
    if (!repetida && !semResposta) {
      const falha = traduzirFalhaDoOmie(err);
      await auditar(false, { resultado: "recusado", tipoDaFalha: falha.tipo, respostaDoOmie: falha.doOmie });
      return { ok: false, motivo: falha.tipo, erro: falha.mensagem };
    }
    // Repetição ou sem resposta: o registro pode estar lá. Só pelo código se sabe.
    if (p.codigoDeIntegracao === null) {
      const falha = traduzirFalhaDoOmie(err);
      await auditar(false, { resultado: repetida ? "repetido_sem_codigo" : "sem_resposta", respostaDoOmie: falha.doOmie });
      return {
        ok: false,
        motivo: repetida ? "recusa" : "sem_resposta",
        erro: repetida ? "O Omie ainda está processando um pedido igual a este. Confira em um minuto antes de tentar de novo." : falha.mensagem,
      };
    }
    const lido = await reler(null);
    if ("erro" in lido) {
      const falha = traduzirFalhaDoOmie(err);
      await auditar(false, { resultado: repetida ? "repetido_nao_confirmado" : "sem_resposta", respostaDoOmie: falha.doOmie });
      return {
        ok: false,
        motivo: repetida ? "recusa" : "sem_resposta",
        erro: repetida ? "O Omie ainda está processando um pedido igual a este. Confira em um minuto antes de tentar de novo." : falha.mensagem,
      };
    }
    resultado = repetida ? "ja_existia" : "gravado";
    await auditar(true, { resultado: repetida ? "ja_existia" : "gravado_sem_resposta", respostaDoOmie: traduzirFalhaDoOmie(err).doOmie, releido: true });
    return { ok: true, resultado, mensagem: mensagemDeSucesso(resultado, null), codigoDeIntegracao: p.codigoDeIntegracao, registro: lido.registro, aviso: null };
  }

  if (respostaRecusada(resposta)) {
    const mensagem = `O Omie recusou a gravação: ${resposta.descricaoStatus ?? `status ${resposta.codigoStatus}`}`;
    await auditar(false, { resultado: "recusado", tipoDaFalha: "recusa", respostaDoOmie: resposta });
    return { ok: false, motivo: "recusa", erro: mensagem };
  }

  // 4. A releitura.
  const lido = await reler(resposta);
  const registro = "registro" in lido ? lido.registro : null;
  // 5. A auditoria.
  await auditar(true, {
    resultado,
    respostaDoOmie: resposta,
    releido: registro !== null,
    ...("erro" in lido ? { falhaDaReleitura: traduzirFalhaDoOmie(lido.erro).mensagem } : {}),
  });
  return {
    ok: true,
    resultado,
    mensagem: mensagemDeSucesso(resultado, resposta),
    codigoDeIntegracao: p.codigoDeIntegracao,
    registro,
    aviso: registro === null ? AVISO_SEM_RELEITURA : null,
  };
}
