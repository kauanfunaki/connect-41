// A virada da empresa do Omie para o Connect (lote E da fila do BPO, 20/10).
// Funções puras; a gravação é `virarParaOConnectAction`.
//
// Enquanto a leitura do financeiro de uma empresa está ligada, o Omie é a fonte
// das contas que vieram de lá: o que o BPO mudasse nelas no Connect voltaria ao
// do Omie na leitura seguinte (a cada 6 horas). Por isso, até a virada, a conta
// que veio do Omie é **dele**: no Connect não se edita o que a leitura reescreve,
// não se baixa, não se cancela, e a baixa que veio de lá não se desfaz.
//
// A virada é o momento de trocar a fonte: a última leitura roda até o fim, a do
// financeiro desliga, e a empresa ganha a data (`Company.omieCutoverAt`). Daí
// em diante a conta que veio do Omie é uma conta como as outras.

export type ContaComOrigem = { omieTitleId: string | null; omieMovementId: string | null };
export type EmpresaComVirada = { omieCutoverAt: Date | null };

/** Título ou movimento que veio do Omie. */
export function veioDoOmie(conta: ContaComOrigem): boolean {
  return conta.omieTitleId !== null || conta.omieMovementId !== null;
}

/** A conta que veio do Omie é dele até a empresa virar. */
export function presaAoOmie(conta: ContaComOrigem, empresa: EmpresaComVirada | null | undefined): boolean {
  return veioDoOmie(conta) && !empresa?.omieCutoverAt;
}

/** O porquê e o caminho de cada trava — a tela e o servidor dizem o mesmo. */
export const MOTIVO_DO_OMIE = {
  baixa: "Vem do Omie, e a empresa ainda é lida de lá — dê a baixa no Omie; a próxima leitura traz para cá.",
  cancelar: "Vem do Omie, e a empresa ainda é lida de lá — cancele no Omie; a próxima leitura traz para cá.",
  desfazerBaixa: "Esta baixa veio do Omie, e a empresa ainda é lida de lá — desfaça no Omie; a próxima leitura traz para cá.",
  // A edição de vencimento, valor, categoria, departamento e projeto pelo Omie
  // (08/12/2026, MEL-1150 fase 2, módulo 4): a janela "Editar" de sempre
  // continua travando esses campos; quem os muda é o "Editar no Omie".
  editar: "Vem do Omie, e a empresa ainda é lida de lá — altere no Omie; a próxima leitura traz para cá.",
} as const;

// ─── As ações que passam a gravar no Omie (08/12/2026, MEL-1150 fase 1) ──────
//
// O plano do BPO no jeito do Omie: o Connect passa a gravar no Omie pela API
// (o Omie continua a fonte; o Connect grava e relê, pela base de
// `gravacaoServidor.ts`). A trava acima continua para as ações que ainda não
// gravam lá; uma ação abre quando o módulo dela passa a gravar — e aí, na
// conta do Omie, ela vai **pelo Omie**, não pelo caminho local. As portas
// locais (`registrarBaixa`, o cancelamento manual) seguem travadas: a baixa
// feita no Omie volta pela releitura, com a origem OMIE.

/** As ações sobre a conta que hoje esperam a virada — as de `MOTIVO_DO_OMIE`. */
export type AcaoNaContaDoOmie = keyof typeof MOTIVO_DO_OMIE;

/**
 * As ações que já gravam no Omie. Vazio na fase 1, que trouxe só a base; o
 * módulo 4 (fase 2, 08/12/2026) liga a baixa, o desfazer da baixa e a edição
 * de vencimento, valor, categoria, departamento e projeto
 * (`contasNoOmieServidor.ts`). Cancelar o título continua no Omie.
 */
export const ACOES_QUE_GRAVAM_NO_OMIE: ReadonlySet<AcaoNaContaDoOmie> = new Set<AcaoNaContaDoOmie>(["baixa", "desfazerBaixa", "editar"]);

/**
 * Por onde vai uma ação sobre a conta:
 * - `connect`: a conta é do Connect (não veio do Omie, ou a empresa já virou);
 * - `omie`: veio do Omie e a ação já grava lá — vai pela base de gravação;
 * - `travada`: veio do Omie e a ação ainda não grava lá — o motivo diz o caminho.
 */
export function caminhoDaAcao(
  acao: AcaoNaContaDoOmie,
  conta: ContaComOrigem,
  empresa: EmpresaComVirada | null | undefined,
  gravamNoOmie: ReadonlySet<AcaoNaContaDoOmie> = ACOES_QUE_GRAVAM_NO_OMIE
): { caminho: "connect" } | { caminho: "omie" } | { caminho: "travada"; motivo: string } {
  if (!presaAoOmie(conta, empresa)) return { caminho: "connect" };
  // Só o título grava lá: o movimento de conta corrente (tarifa, transferência)
  // não é conta a pagar nem a receber no Omie.
  if (gravamNoOmie.has(acao) && conta.omieTitleId !== null) return { caminho: "omie" };
  return { caminho: "travada", motivo: MOTIVO_DO_OMIE[acao] };
}

/**
 * O motivo de a ação ficar travada numa conta presa ao Omie, ou `null` quando
 * ela já vai pelo Omie — para as telas que só sabem que a linha está presa (a
 * linha da lista de contas). O movimento de conta corrente do Omie, que não é
 * título, a janela da baixa trava pelo `caminhoDaAcao`.
 */
export function travaDaContaPresa(acao: AcaoNaContaDoOmie, gravamNoOmie: ReadonlySet<AcaoNaContaDoOmie> = ACOES_QUE_GRAVAM_NO_OMIE): string | null {
  return gravamNoOmie.has(acao) ? null : MOTIVO_DO_OMIE[acao];
}

export type EstadoDaVirada = {
  /** Já virou (a data), ou nula. */
  viradaEm: Date | null;
  /** A empresa já importou as contas do Omie alguma vez (tem a linha de progresso). */
  importouAsContas: boolean;
  /** A leitura do financeiro parou no meio — o cursor aponta a próxima página. */
  leituraPendente: boolean;
};

/**
 * Pode virar agora? Só depois da última leitura ter chegado ao fim: virar com
 * a leitura no meio deixaria no Connect uma parte das contas como estavam no
 * Omie e a outra como estavam semanas antes. Empresa que nunca importou as
 * contas vira sem leitura — não há conta do Omie para ficar presa.
 */
export function podeVirar(e: EstadoDaVirada): { pode: true } | { pode: false; motivo: string } {
  if (e.viradaEm) return { pode: false, motivo: "Esta empresa já virou para o Connect." };
  if (e.importouAsContas && e.leituraPendente) {
    return {
      pode: false,
      motivo:
        "A última leitura do Omie ainda não chegou ao fim — ela continua sozinha nas próximas rodadas. Tente a virada de novo depois.",
    };
  }
  return { pode: true };
}
