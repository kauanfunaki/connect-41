// Contas a pagar e a receber gravando no Omie — o fluxo de cada ação
// (08/12/2026, MEL-1150 fase 2, módulo 4). As regras puras estão em
// ./contasNoOmie.ts; a gravação, na base (./gravacaoServidor.ts); o banco do
// Connect entra por `DadosDasContasNoOmie` (a de verdade em
// ./contasNoOmieServidor.ts; nos testes, uma de memória).
//
// Cada ação tem duas metades, como a NFS-e: a **prévia** (o que muda no Omie,
// campo a campo, sem chamar o Omie — sobre o que o Connect sabe do título) e a
// **gravação**, que refaz a conta com o que está no banco agora, confere a
// versão da prévia e só então passa pela base: porta, conferência do título no
// Omie, gravação, releitura (o Consultar… do título) e auditoria.
//
// ─── Nada de baixa em dobro ─────────────────────────────────────────────────
//
// O mesmo título baixado duas vezes mexe no saldo do cliente. Quatro travas,
// de fora para dentro:
//   1. uma gravação por título de cada vez, no servidor (`umaPorTitulo`): a
//      segunda aba espera a primeira terminar, releitura inclusive;
//   2. a versão da prévia: a segunda aba confere a conta como ficou depois
//      da primeira — o espelho mudou, a versão não bate, recusa;
//   3. a conferência no Omie (`conferirTitulo`): se o espelho não mudou (a
//      releitura falhou), o Omie diz que o título já tem a baixa, recusa;
//   4. o código de integração da baixa sai do título e da versão
//      (`codigoDaBaixa`): as duas abas mandam o mesmo, e, se o Omie o
//      reconhecer, a segunda vira "já existia".

import { createHash } from "node:crypto";
import type { AuthContext } from "@/lib/auth/context";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { motivoDoBloqueioDeBaixa, type StatusDeAprovacao } from "@/lib/financeiro/aprovacao/regras";
import { saldoEmAberto, validarBaixa } from "@/lib/financeiro/baixa/regras";
import { centavosDeTexto } from "@/lib/financeiro/manual";
import { dataValida } from "@/lib/financeiro/periodo";
import { formatarReaisDeCentavos } from "@/lib/format";
import { chamarOmie, type CredencialOmie } from "./cliente";
import {
  codigoDaBaixaNaResposta,
  departamentosDaParcela,
  linhaDoTitulo,
  mudancaNoOmie,
  movimentoDoTitulo,
  paramDaAlteracao,
  paramDaBaixa,
  paramDaInclusao,
  paramDoDesfazer,
  parcelasDaInclusao,
  previaDaAlteracao,
  previaDaBaixa,
  previaDaInclusao,
  previaDoDesfazer,
  rateioFecha,
  SERVICO_DAS_CONTAS,
  textoDosDepartamentos,
  tituloDaConsulta,
  versaoDaFoto,
  type CamposNoOmie,
  type FotoDoTitulo,
  type LadoDaConta,
  type ParteDoDepartamento,
  type TituloConsultado,
} from "./contasNoOmie";
import { contaDaEmpresa } from "./emissaoServidor";
import { idDaConta } from "./fila";
import { mapearBaixasDoTitulo, mapearMovimento, paginaDeMovimentos } from "./financeiro";
import { codigoValido, ehRedundanteNoOmie, PREFIXO_DO_CODIGO, traduzirFalhaDoOmie, type PreviaDaGravacao, type ResumoDaResposta } from "./gravacao";
import { acessoDoModulo, gravarNoOmie, novoCodigoDeIntegracao, type ChamadaAoOmie } from "./gravacaoServidor";
import { recusaDaGravacao, type NivelDaGravacao } from "./permissaoDeGravacao";
import { veioDoOmie } from "./virada";

// ─── O banco do Connect, por interface ──────────────────────────────────────

export type CadastroComOmie = { id: string; nome: string; omieCode: string | null };

export type TituloNoConnect = {
  id: string;
  tenantId: string;
  companyId: string;
  empresaNome: string;
  kind: LadoDaConta;
  omieTitleId: string | null;
  omieMovementId: string | null;
  viradaEm: Date | null;
  contraparte: string;
  valorCentavos: number;
  vencimentoKey: string;
  baixadoCentavos: number;
  status: "PROVISORIO" | "CONFERIDO" | "PAGO" | "CANCELADO";
  aprovacao: StatusDeAprovacao;
  categoria: CadastroComOmie | null;
  projeto: CadastroComOmie | null;
  centro: CadastroComOmie | null;
  /** As linhas do rateio, na ordem; vazio sem rateio. */
  rateio: { categoria: CadastroComOmie | null; centro: CadastroComOmie | null; projeto: CadastroComOmie | null; centavos: number }[];
};

export type BaixaNoConnect = {
  id: string;
  entryId: string;
  origem: "MANUAL" | "LANCAMENTO" | "CONCILIACAO" | "TRANSFERENCIA" | "OMIE" | "MIGRACAO";
  omieBaixaId: string | null;
  principalCentavos: number;
  caixaCentavos: number;
  dataKey: string;
  conta: string | null;
  conciliada: boolean;
};

export type DadosDasContasNoOmie = {
  titulo(tenantId: string, entryId: string): Promise<TituloNoConnect | null>;
  baixa(tenantId: string, paymentId: string): Promise<BaixaNoConnect | null>;
  /** O código da baixa no Omie, achado entre as baixas do título — a mesma baixa, da próxima vez, já o tem. */
  guardarCodigoDaBaixa(tenantId: string, paymentId: string, codigo: string): Promise<void>;
  contaCorrente(tenantId: string, companyId: string, bankAccountId: string): Promise<{ nome: string; omieAccountId: string | null } | null>;
  cadastros(
    tenantId: string,
    companyId: string,
    q: { categoriaId?: string | null; projetoId?: string | null; centroIds?: string[] }
  ): Promise<{ categoria: CadastroComOmie | null; projeto: CadastroComOmie | null; centros: Map<string, CadastroComOmie> }>;
  contraparte(tenantId: string, companyId: string, id: string): Promise<ContraparteParaOOmie | null>;
  empresa(tenantId: string, companyId: string): Promise<{ nome: string; lidaDoOmie: boolean } | null>;
  /** O título relido no espelho: atualiza a conta (`entryId`) ou cria a que nasceu no Omie (`nova`). */
  espelharTitulo(p: {
    tenantId: string;
    companyId: string;
    kind: LadoDaConta;
    entryId: string | null;
    consultado: TituloConsultado;
    nova?: { counterpartyId: string; userId: string | null; observacao: string | null; numeroDocumento: string | null };
  }): Promise<{ entryId: string }>;
  /** A baixa feita no Omie, no espelho, com o código de lá (nulo quando o Omie não o devolveu). Repetir não duplica. */
  espelharBaixa(p: {
    tenantId: string;
    entryId: string;
    codigoDaBaixa: string | null;
    dataKey: string;
    principalCentavos: number;
    jurosCentavos: number;
    multaCentavos: number;
    descontoCentavos: number;
    bankAccountId: string;
    observacao: string | null;
    userId: string | null;
  }): Promise<void>;
  /** A baixa cancelada no Omie sai do espelho, e a conta é refeita. */
  espelharDesfazer(p: { tenantId: string; paymentId: string }): Promise<void>;
};

export type DependenciasDasContas = {
  dados: DadosDasContasNoOmie;
  /** Hoje em São Paulo ("AAAA-MM-DD"). */
  hojeKey: string;
  /** Só para teste: o Omie de mentira. */
  fetch?: typeof fetch;
};

// ─── Peças comuns ───────────────────────────────────────────────────────────

/** O que a tela recebe: a prévia, a versão a devolver, e a empresa do aviso. */
export type PreviaParaATela = { ok: true; empresa: string; previas: PreviaDaGravacao[]; versao: string; codigos: string[] } | { ok: false; erro: string };

/** O resultado de uma gravação, para a tela. */
export type GravacaoParaATela = { ok: true; mensagem: string; aviso: string | null } | { ok: false; erro: string };

const filas = new Map<string, Promise<unknown>>();

/**
 * Uma gravação por título de cada vez, neste servidor: a segunda espera a
 * primeira terminar — a releitura e o espelho inclusive — e então confere a
 * versão. O Connect roda num contêiner só (como a fila do Omie, ./fila.ts).
 */
export function umaPorTitulo<T>(entryId: string, tarefa: () => Promise<T>): Promise<T> {
  const anterior = filas.get(entryId) ?? Promise.resolve();
  const atual = anterior.catch(() => undefined).then(tarefa);
  const cauda = atual.catch(() => undefined);
  filas.set(entryId, cauda);
  void cauda.then(() => {
    if (filas.get(entryId) === cauda) filas.delete(entryId);
  });
  return atual;
}

const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * O código de integração da baixa: sai do título e da versão da prévia. Duas
 * abas sobre o mesmo título, na mesma situação, mandam o mesmo código; depois
 * de uma baixa (ou de desfazer uma), a versão muda e o código também.
 */
export function codigoDaBaixa(entryId: string, versao: string): string {
  const h = createHash("sha256").update(`${entryId}|baixa|${versao}`).digest();
  let s = PREFIXO_DO_CODIGO;
  for (let i = 0; i < 17; i++) s += ALFABETO[h[i]! % 32];
  return s;
}

export function fotoDoTitulo(t: TituloNoConnect): FotoDoTitulo {
  return {
    valorCentavos: t.valorCentavos,
    vencimentoKey: t.vencimentoKey,
    pagoCentavos: t.baixadoCentavos,
    situacao: t.status === "CANCELADO" ? "CANCELADO" : t.status === "PAGO" ? "PAGO" : "ABERTO",
    categoriaId: t.categoria?.id ?? null,
    projetoId: t.projeto?.id ?? null,
    centroId: t.centro?.id ?? null,
    rateio: t.rateio.map((l) => `${l.categoria?.id ?? ""}|${l.centro?.id ?? ""}|${l.projeto?.id ?? ""}|${l.centavos}`),
  };
}

/** O título do Connect que vai pelo Omie, ou o motivo de não ir. */
function tituloQueVaiPeloOmie(t: TituloNoConnect | null): { ok: true; t: TituloNoConnect & { omieTitleId: string } } | { ok: false; erro: string } {
  if (!t) return { ok: false, erro: "Lançamento não encontrado." };
  if (!veioDoOmie(t) || t.viradaEm) return { ok: false, erro: "Esta conta não é lida do Omie — ela se altera pelo caminho de sempre do Connect." };
  if (!t.omieTitleId) return { ok: false, erro: "É um lançamento de conta corrente do Omie, não um título: altere no Omie." };
  return { ok: true, t: t as TituloNoConnect & { omieTitleId: string } };
}

/** A porta antes da prévia: a mesma que a base confere ao gravar, para a recusa vir antes de a pessoa preencher. */
async function porta(ctx: AuthContext, kind: LadoDaConta, nivel: NivelDaGravacao, companyId: string): Promise<string | null> {
  if (!ctx.tenantId || !ctx.userId) return "Não autenticado.";
  const p = await acessoDoModulo(ctx, SERVICO_DAS_CONTAS[kind].moduloDoConnect);
  if (!p.acesso[nivel]) return recusaDaGravacao(nivel, p.ligado, p.nome);
  return recusaDoFoco(ctx, [companyId]);
}

const consultar = (kind: LadoDaConta, chave: Record<string, unknown>): ChamadaAoOmie => ({
  modulo: SERVICO_DAS_CONTAS[kind].modulo,
  metodo: SERVICO_DAS_CONTAS[kind].consultar,
  param: chave,
});

const RELEITURA_ILEGIVEL = "O Omie respondeu a releitura num formato que o Connect não reconhece.";

/**
 * O título no Omie ainda é o da foto? Lê pelo ListarMovimentos do título (o
 * Consultar… fica para a releitura de depois da gravação: o Omie recusa a
 * mesma consulta repetida em 60 segundos). Fora da fila: o "consumo
 * redundante" que a segunda aba recebe aqui é a recusa certa, e na fila ele
 * pararia por um minuto o ListarMovimentos da conta inteira.
 */
export async function conferirTitulo(cred: CredencialOmie, codigoOmie: string, foto: FotoDoTitulo, f?: typeof fetch): Promise<string | null> {
  let corpo: unknown;
  try {
    corpo = await chamarOmie(cred, "financas/mf", "ListarMovimentos", { nPagina: 1, nRegPorPagina: 50, nCodTitulo: Number(codigoOmie), cExibirDepartamentos: "S" }, { fetch: f });
  } catch (err) {
    if (ehRedundanteNoOmie(err)) {
      return "Este título acabou de ser consultado no Omie por outra gravação (o Omie pede um minuto entre duas consultas iguais). Nada foi gravado: atualize a tela, confira e tente de novo em um minuto.";
    }
    return `Não deu para conferir o título no Omie antes de gravar, e nada foi gravado. ${traduzirFalhaDoOmie(err).mensagem}`;
  }
  const item = movimentoDoTitulo(paginaDeMovimentos(corpo).itens, codigoOmie);
  if (!item) return "O título não foi encontrado no Omie — pode ter sido excluído lá. Nada foi gravado.";
  const m = mapearMovimento(item);
  if ("fora" in m) return "O Omie devolveu o título num formato que o Connect não lê, e nada foi gravado. Confira no Omie.";
  return mudancaNoOmie(foto, m);
}

function resultado(r: Awaited<ReturnType<typeof gravarNoOmie>>): GravacaoParaATela {
  return r.ok ? { ok: true, mensagem: r.mensagem, aviso: r.aviso } : { ok: false, erro: r.erro };
}

// ─── Baixar ─────────────────────────────────────────────────────────────────

export type PedidoDeBaixa = {
  entryId: string;
  data: string;
  valor: string;
  juros?: string | null;
  multa?: string | null;
  desconto?: string | null;
  contaBancariaId: string;
  observacao?: string | null;
};

async function montarBaixa(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeBaixa, versaoDaPrevia: string | null) {
  const achado = tituloQueVaiPeloOmie(await deps.dados.titulo(ctx.tenantId, pedido.entryId));
  if (!achado.ok) return achado;
  const t = achado.t;
  if (t.status === "CANCELADO") return { ok: false as const, erro: "Conta cancelada não recebe baixa." };
  const bloqueio = motivoDoBloqueioDeBaixa({ approvalStatus: t.aprovacao });
  if (bloqueio) return { ok: false as const, erro: bloqueio };
  const saldo = saldoEmAberto(t.valorCentavos, t.baixadoCentavos);
  const v = validarBaixa({ data: pedido.data, principal: pedido.valor, juros: pedido.juros, multa: pedido.multa, desconto: pedido.desconto }, saldo, deps.hojeKey);
  if (!v.ok) return v;
  if (!pedido.contaBancariaId) return { ok: false as const, erro: "Escolha a conta corrente: o Omie pede a conta de cada baixa." };
  const conta = await deps.dados.contaCorrente(ctx.tenantId, t.companyId, pedido.contaBancariaId);
  if (!conta) return { ok: false as const, erro: "Conta bancária não encontrada nesta empresa." };
  if (!conta.omieAccountId) {
    return { ok: false as const, erro: `A conta ${conta.nome} não está ligada a uma conta corrente do Omie. Use "Ler agora" para ligar as contas, ou escolha outra.` };
  }
  const foto = fotoDoTitulo(t);
  const versao = versaoDaFoto(foto);
  if (versaoDaPrevia !== null && versaoDaPrevia !== versao) {
    return { ok: false as const, erro: "Esta conta mudou desde a prévia (outra aba, outra pessoa ou a leitura do Omie). Nada foi gravado: abra a prévia de novo." };
  }
  const codigo = codigoDaBaixa(t.id, versao);
  const observacao = (pedido.observacao ?? "").trim().slice(0, 255) || null;
  const d = v.dados;
  const previa = previaDaBaixa({
    lado: t.kind,
    codigoDeIntegracao: codigo,
    registro: linhaDoTitulo({ contraparte: t.contraparte, vencimentoKey: t.vencimentoKey, valorCentavos: t.valorCentavos, numeroNoOmie: t.omieTitleId }),
    valorDoTituloCentavos: t.valorCentavos,
    pagoAntesCentavos: t.baixadoCentavos,
    baixa: {
      dataKey: d.dataKey,
      valorCentavos: d.principalCentavos,
      jurosCentavos: d.jurosCentavos,
      multaCentavos: d.multaCentavos,
      descontoCentavos: d.descontoCentavos,
      conta: conta.nome,
      observacao,
    },
  });
  const param = paramDaBaixa({
    codigoOmie: t.omieTitleId,
    codigoDeIntegracao: codigo,
    contaCorrente: conta.omieAccountId,
    dataKey: d.dataKey,
    valorCentavos: d.principalCentavos,
    jurosCentavos: d.jurosCentavos,
    multaCentavos: d.multaCentavos,
    descontoCentavos: d.descontoCentavos,
    observacao,
  });
  return { ok: true as const, t, foto, versao, codigo, previa, param, d, observacao };
}

export async function prepararBaixaNoOmie(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeBaixa): Promise<PreviaParaATela> {
  const m = await montarBaixa(deps, ctx, pedido, null);
  if (!m.ok) return m;
  const recusa = await porta(ctx, m.t.kind, "gravar", m.t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  return { ok: true, empresa: m.t.empresaNome, previas: [m.previa], versao: m.versao, codigos: [m.codigo] };
}

export async function baixarNoOmie(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeBaixa, versao: string): Promise<GravacaoParaATela> {
  return umaPorTitulo(pedido.entryId, async () => {
    const m = await montarBaixa(deps, ctx, pedido, versao);
    if (!m.ok) return m;
    const s = SERVICO_DAS_CONTAS[m.t.kind];
    // A resposta do LancarPagamento/LancarRecebimento traz o código da baixa
    // no Omie; a base a entrega à releitura.
    const da: { resposta: ResumoDaResposta | null } = { resposta: null };
    const espelharBaixa = (codigoDaBaixa: string | null) =>
      deps.dados.espelharBaixa({
        tenantId: ctx.tenantId,
        entryId: m.t.id,
        codigoDaBaixa,
        dataKey: m.d.dataKey,
        principalCentavos: m.d.principalCentavos,
        jurosCentavos: m.d.jurosCentavos,
        multaCentavos: m.d.multaCentavos,
        descontoCentavos: m.d.descontoCentavos,
        bankAccountId: pedido.contaBancariaId,
        observacao: m.observacao,
        userId: ctx.userId || null,
      });
    const r = await gravarNoOmie({
      ctx,
      companyId: m.t.companyId,
      moduloDoConnect: s.moduloDoConnect,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: m.codigo,
      entidade: { tipo: "FinanceEntry", id: m.t.id },
      gravacao: { modulo: s.modulo, metodo: s.baixar, param: m.param },
      conferirAntes: (cred) => conferirTitulo(cred, m.t.omieTitleId, m.foto, deps.fetch),
      releitura: (r) => {
        da.resposta = r;
        return consultar(m.t.kind, { codigo_lancamento_omie: Number(m.t.omieTitleId) });
      },
      aoReler: async (corpo) => {
        const consultado = tituloDaConsulta(corpo);
        if (!consultado) throw new Error(RELEITURA_ILEGIVEL);
        await espelharBaixa(codigoDaBaixaNaResposta(da.resposta?.codigos));
        await deps.dados.espelharTitulo({ tenantId: ctx.tenantId, companyId: m.t.companyId, kind: m.t.kind, entryId: m.t.id, consultado });
        return true;
      },
      opcoes: { fetch: deps.fetch },
    });
    // Gravou, mas a releitura não respondeu: a baixa entra no espelho pela
    // resposta do Omie, para a tela não oferecer pagar de novo.
    if (r.ok && r.registro === null && r.resultado === "gravado") {
      try {
        await espelharBaixa(codigoDaBaixaNaResposta(da.resposta?.codigos));
      } catch {
        // Fica para a próxima leitura — a base já devolve o aviso.
      }
    }
    return resultado(r);
  });
}

// ─── Baixa em lote ──────────────────────────────────────────────────────────

export type PedidoDoLote = {
  entryIds: string[];
  data: string;
  /** A conta bancária de cada empresa (`empresaId` → conta). */
  contas: Record<string, string>;
  observacao?: string | null;
};

export type ResultadoDoLoteNoOmie = { ok: true; baixadas: number; totalCentavos: number; recusadas: { id: string; contraparteNome: string; motivo: string }[] } | { ok: false; erro: string };

/** O pedido de baixa de cada título do lote: o saldo inteiro, no dia e na conta da empresa dele. */
async function pedidosDoLote(deps: DependenciasDasContas, ctx: AuthContext, lote: PedidoDoLote): Promise<{ pedido: PedidoDeBaixa; t: TituloNoConnect | null }[]> {
  const saida: { pedido: PedidoDeBaixa; t: TituloNoConnect | null }[] = [];
  for (const entryId of lote.entryIds) {
    const t = await deps.dados.titulo(ctx.tenantId, entryId);
    const saldo = t ? saldoEmAberto(t.valorCentavos, t.baixadoCentavos) : 0;
    saida.push({
      t,
      pedido: {
        entryId,
        data: lote.data,
        valor: (saldo / 100).toFixed(2).replace(".", ","),
        contaBancariaId: t ? (lote.contas[t.companyId] ?? "") : "",
        observacao: lote.observacao,
      },
    });
  }
  return saida;
}

/** A prévia do lote: uma por título; a versão é a de cada um, na ordem. */
export async function prepararLoteNoOmie(deps: DependenciasDasContas, ctx: AuthContext, lote: PedidoDoLote): Promise<PreviaParaATela> {
  const previas: PreviaDaGravacao[] = [];
  const versoes: string[] = [];
  const codigos: string[] = [];
  const empresas = new Set<string>();
  for (const { pedido, t } of await pedidosDoLote(deps, ctx, lote)) {
    const m = await montarBaixa(deps, ctx, pedido, null);
    if (!m.ok) return { ok: false, erro: t ? `${t.contraparte}: ${m.erro}` : m.erro };
    const recusa = await porta(ctx, m.t.kind, "gravar", m.t.companyId);
    if (recusa) return { ok: false, erro: recusa };
    previas.push(m.previa);
    versoes.push(m.versao);
    codigos.push(m.codigo);
    empresas.add(m.t.empresaNome);
  }
  return { ok: true, empresa: [...empresas].join(", "), previas, versao: JSON.stringify(versoes), codigos };
}

/**
 * O lote, título a título: o recusado (mudou no Omie, pago por outra aba) vai
 * para `recusadas`, e os outros seguem — como a baixa em lote do Connect.
 */
export async function baixarLoteNoOmie(deps: DependenciasDasContas, ctx: AuthContext, lote: PedidoDoLote, versao: string): Promise<ResultadoDoLoteNoOmie> {
  let versoes: unknown;
  try {
    versoes = JSON.parse(versao);
  } catch {
    versoes = null;
  }
  if (!Array.isArray(versoes) || versoes.length !== lote.entryIds.length) return { ok: false, erro: "A prévia do lote não veio junto. Abra a prévia de novo." };
  const recusadas: { id: string; contraparteNome: string; motivo: string }[] = [];
  let baixadas = 0;
  let totalCentavos = 0;
  const pedidos = await pedidosDoLote(deps, ctx, lote);
  for (const [i, { pedido, t }] of pedidos.entries()) {
    // O saldo do pedido é o lido antes de esperar a vez: dentro da vez, a
    // versão confere se ainda é o mesmo.
    const r = await baixarNoOmie(deps, ctx, pedido, String(versoes[i]));
    if (r.ok) {
      baixadas++;
      totalCentavos += t ? saldoEmAberto(t.valorCentavos, t.baixadoCentavos) : 0;
    } else {
      recusadas.push({ id: pedido.entryId, contraparteNome: t?.contraparte ?? "Conta", motivo: r.erro });
    }
  }
  return { ok: true, baixadas, totalCentavos, recusadas };
}

// ─── Desfazer a baixa ───────────────────────────────────────────────────────

async function montarDesfazer(deps: DependenciasDasContas, ctx: AuthContext, paymentId: string) {
  const b = await deps.dados.baixa(ctx.tenantId, paymentId);
  if (!b) return { ok: false as const, erro: "Baixa não encontrada — atualize a tela." };
  const achado = tituloQueVaiPeloOmie(await deps.dados.titulo(ctx.tenantId, b.entryId));
  if (!achado.ok) return achado;
  const t = achado.t;
  if (b.origem !== "OMIE" && b.origem !== "MIGRACAO") return { ok: false as const, erro: "Esta baixa não está no Omie — desfaça pelo caminho de sempre." };
  if (b.conciliada) return { ok: false as const, erro: "Esta baixa está conciliada com o extrato — desfaça a conciliação primeiro." };
  const foto = fotoDoTitulo(t);
  const versao = `${versaoDaFoto(foto)}|${b.id}`;
  const previa = previaDoDesfazer({
    lado: t.kind,
    registro: linhaDoTitulo({ contraparte: t.contraparte, vencimentoKey: t.vencimentoKey, valorCentavos: t.valorCentavos, numeroNoOmie: t.omieTitleId }),
    valorDoTituloCentavos: t.valorCentavos,
    pagoAntesCentavos: t.baixadoCentavos,
    baixa: { dataKey: b.dataKey, principalCentavos: b.principalCentavos, caixaCentavos: b.caixaCentavos, conta: b.conta },
  });
  return { ok: true as const, b, t, foto, versao, previa };
}

/**
 * A baixa espelhada sem o código de lá (o título pago de uma vez chega numa
 * baixa só): acha o código entre as baixas do título no Omie, pelo valor e pelo
 * dia, e o guarda. Uma só que bata — duas iguais no mesmo dia, ou nenhuma, e o
 * Connect não escolhe: desfaça no Omie.
 */
async function acharCodigoDaBaixa(deps: DependenciasDasContas, ctx: AuthContext, t: TituloNoConnect & { omieTitleId: string }, b: BaixaNoConnect): Promise<{ ok: true; codigo: string } | { ok: false; erro: string }> {
  if (b.omieBaixaId) return { ok: true, codigo: b.omieBaixaId };
  const c = await contaDaEmpresa(ctx.tenantId, t.companyId);
  if (!c.ok) return { ok: false, erro: c.erro };
  let lista: ReturnType<typeof mapearBaixasDoTitulo> = null;
  try {
    const corpo = await chamarOmie(c.conta.cred, "financas/mf", "ListarMovimentos", { nPagina: 1, nRegPorPagina: 50, cTpLancamento: "BX", nCodTitulo: Number(t.omieTitleId) }, { fetch: deps.fetch });
    lista = mapearBaixasDoTitulo(corpo, t.omieTitleId);
  } catch (err) {
    return { ok: false, erro: `Não deu para ler as baixas do título no Omie. ${traduzirFalhaDoOmie(err).mensagem}` };
  }
  const iguais = (lista ?? []).filter((x) => x.principalCentavos === b.principalCentavos && dataDoInstante(x.paidAt) === b.dataKey);
  if (iguais.length !== 1) {
    return { ok: false, erro: "Não deu para achar esta baixa entre as do título no Omie (nenhuma, ou mais de uma no mesmo dia e valor). Desfaça no Omie; a próxima leitura traz para cá." };
  }
  await deps.dados.guardarCodigoDaBaixa(ctx.tenantId, b.id, iguais[0]!.chave);
  return { ok: true, codigo: iguais[0]!.chave };
}

const dataDoInstante = (d: Date) => new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

export async function prepararDesfazerNoOmie(deps: DependenciasDasContas, ctx: AuthContext, paymentId: string): Promise<PreviaParaATela> {
  const m = await montarDesfazer(deps, ctx, paymentId);
  if (!m.ok) return m;
  const recusa = await porta(ctx, m.t.kind, "desfazer", m.t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  const codigo = await acharCodigoDaBaixa(deps, ctx, m.t, m.b);
  if (!codigo.ok) return codigo;
  return { ok: true, empresa: m.t.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

export async function desfazerNoOmie(deps: DependenciasDasContas, ctx: AuthContext, paymentId: string, versao: string): Promise<GravacaoParaATela> {
  const b0 = await deps.dados.baixa(ctx.tenantId, paymentId);
  if (!b0) return { ok: false, erro: "Baixa não encontrada — atualize a tela." };
  return umaPorTitulo(b0.entryId, async () => {
    const m = await montarDesfazer(deps, ctx, paymentId);
    if (!m.ok) return m;
    if (m.versao !== versao) return { ok: false, erro: "Esta conta mudou desde a prévia (outra aba, outra pessoa ou a leitura do Omie). Nada foi desfeito: abra a prévia de novo." };
    if (!m.b.omieBaixaId) return { ok: false, erro: "A prévia não achou esta baixa no Omie. Abra a prévia de novo." };
    const s = SERVICO_DAS_CONTAS[m.t.kind];
    const r = await gravarNoOmie({
      ctx,
      companyId: m.t.companyId,
      moduloDoConnect: s.moduloDoConnect,
      nivel: "desfazer",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: null,
      entidade: { tipo: "FinanceEntry", id: m.t.id },
      gravacao: { modulo: s.modulo, metodo: s.desfazer, param: paramDoDesfazer(m.b.omieBaixaId) },
      conferirAntes: (cred) => conferirTitulo(cred, m.t.omieTitleId, m.foto, deps.fetch),
      releitura: () => consultar(m.t.kind, { codigo_lancamento_omie: Number(m.t.omieTitleId) }),
      aoReler: async (corpo) => {
        const consultado = tituloDaConsulta(corpo);
        if (!consultado) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharDesfazer({ tenantId: ctx.tenantId, paymentId });
        await deps.dados.espelharTitulo({ tenantId: ctx.tenantId, companyId: m.t.companyId, kind: m.t.kind, entryId: m.t.id, consultado });
        return true;
      },
      opcoes: { fetch: deps.fetch },
    });
    if (r.ok && r.registro === null && r.resultado === "gravado") {
      try {
        await deps.dados.espelharDesfazer({ tenantId: ctx.tenantId, paymentId });
      } catch {
        // Fica para a próxima leitura — a base já devolve o aviso.
      }
    }
    return resultado(r);
  });
}

// ─── Editar ─────────────────────────────────────────────────────────────────

/** Um departamento do rateio, como a tela manda: o centro de custo do Connect e o valor ("1.234,56"). */
export type LinhaDeDepartamento = { centroId: string; valor: string };

export type PedidoDeAlteracao = {
  entryId: string;
  vencimento: string;
  valor: string;
  categoriaId: string | null;
  projetoId: string | null;
  /** Vazio: sem departamento; um: o título inteiro nele; vários: o rateio. */
  departamentos: LinhaDeDepartamento[];
};

const semCodigo = (tipo: string, nome: string) =>
  `${tipo} "${nome}" não existe no Omie desta empresa (não tem o código do Omie). Cadastre no Omie e use "Ler agora", ou escolha outro.`;

/** Os departamentos do pedido em partes do Omie, com os nomes para a prévia. */
function departamentosDoPedido(
  linhas: readonly LinhaDeDepartamento[],
  valorCentavos: number,
  centros: Map<string, CadastroComOmie>
): { ok: true; partes: ParteDoDepartamento[]; nomes: { nome: string; centavos: number }[] } | { ok: false; erro: string } {
  const validas = linhas.filter((l) => l.centroId);
  const partes: ParteDoDepartamento[] = [];
  const nomes: { nome: string; centavos: number }[] = [];
  for (const l of validas) {
    const c = centros.get(l.centroId);
    if (!c) return { ok: false, erro: "Centro de custo não encontrado nesta empresa." };
    if (!c.omieCode) return { ok: false, erro: semCodigo("O departamento", c.nome) };
    const centavos = validas.length === 1 && !l.valor.trim() ? valorCentavos : centavosDeTexto(l.valor);
    if (centavos === null || centavos <= 0) return { ok: false, erro: `Valor do departamento ${c.nome} ilegível.` };
    partes.push({ codigo: c.omieCode, centavos });
    nomes.push({ nome: c.nome, centavos });
  }
  if (!rateioFecha(partes, valorCentavos)) {
    return { ok: false, erro: `Os departamentos somam ${formatarReaisDeCentavos(partes.reduce((s, p) => s + p.centavos, 0))}, e o título vale ${formatarReaisDeCentavos(valorCentavos)}.` };
  }
  return { ok: true, partes, nomes };
}

/** Os departamentos de hoje do título: os centros do rateio, ou o centro da conta. */
function departamentosAtuais(t: TituloNoConnect): { partes: ParteDoDepartamento[]; nomes: { nome: string; centavos: number }[] } {
  const porCentro = new Map<string, { codigo: string; nome: string; centavos: number }>();
  const linhas = t.rateio.length > 0 ? t.rateio : t.centro ? [{ centro: t.centro, centavos: t.valorCentavos }] : [];
  for (const l of linhas) {
    if (!l.centro?.omieCode) continue;
    const ja = porCentro.get(l.centro.id) ?? { codigo: l.centro.omieCode, nome: l.centro.nome, centavos: 0 };
    ja.centavos += l.centavos;
    porCentro.set(l.centro.id, ja);
  }
  const v = [...porCentro.values()];
  return { partes: v.map((x) => ({ codigo: x.codigo, centavos: x.centavos })), nomes: v.map((x) => ({ nome: x.nome, centavos: x.centavos })) };
}

async function montarAlteracao(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeAlteracao) {
  const achado = tituloQueVaiPeloOmie(await deps.dados.titulo(ctx.tenantId, pedido.entryId));
  if (!achado.ok) return achado;
  const t = achado.t;
  if (t.status === "CANCELADO") return { ok: false as const, erro: "Conta cancelada não se edita." };
  if (t.status === "PAGO") return { ok: false as const, erro: "Título quitado: o Omie não altera título baixado. Desfaça a baixa antes, se precisar." };
  const vencimentoKey = dataValida(pedido.vencimento);
  if (!vencimentoKey) return { ok: false as const, erro: "Informe o vencimento." };
  const valorCentavos = centavosDeTexto(pedido.valor);
  if (valorCentavos === null || valorCentavos <= 0) return { ok: false as const, erro: "Valor ilegível. Use, por exemplo, 1.234,56." };
  if (valorCentavos < t.baixadoCentavos) {
    return { ok: false as const, erro: `O título já tem ${formatarReaisDeCentavos(t.baixadoCentavos)} baixados — o valor não pode ficar abaixo disso.` };
  }
  const cad = await deps.dados.cadastros(ctx.tenantId, t.companyId, {
    categoriaId: pedido.categoriaId,
    projetoId: pedido.projetoId,
    centroIds: pedido.departamentos.map((d) => d.centroId).filter(Boolean),
  });
  if (pedido.categoriaId && !cad.categoria) return { ok: false as const, erro: "Categoria não encontrada nesta empresa." };
  if (cad.categoria && !cad.categoria.omieCode && cad.categoria.id !== t.categoria?.id) return { ok: false as const, erro: semCodigo("A categoria", cad.categoria.nome) };
  if (pedido.projetoId && !cad.projeto) return { ok: false as const, erro: "Projeto não encontrado nesta empresa." };
  if (cad.projeto && !cad.projeto.omieCode && cad.projeto.id !== t.projeto?.id) return { ok: false as const, erro: semCodigo("O projeto", cad.projeto.nome) };
  if (!pedido.projetoId && t.projeto) {
    return { ok: false as const, erro: "O Omie não tira o projeto de um título pela API. Para trocar, escolha outro projeto; para tirar, altere no Omie." };
  }
  const deptos = departamentosDoPedido(pedido.departamentos, valorCentavos, cad.centros);
  if (!deptos.ok) return deptos;
  const atuais = departamentosAtuais(t);
  const antes: CamposNoOmie = {
    vencimentoKey: t.vencimentoKey,
    valorCentavos: t.valorCentavos,
    categoriaCodigo: t.categoria?.omieCode ?? null,
    departamentos: atuais.partes,
    projetoCodigo: t.projeto?.omieCode ?? null,
  };
  const depois: CamposNoOmie = {
    vencimentoKey,
    valorCentavos,
    categoriaCodigo: cad.categoria?.omieCode ?? antes.categoriaCodigo,
    departamentos: deptos.partes,
    projetoCodigo: cad.projeto?.omieCode ?? antes.projetoCodigo,
  };
  const param = paramDaAlteracao(t.omieTitleId, antes, depois);
  if (!param) return { ok: false as const, erro: "Nada muda no Omie: os campos estão como lá." };
  const foto = fotoDoTitulo(t);
  const previa = previaDaAlteracao({
    lado: t.kind,
    registro: linhaDoTitulo({ contraparte: t.contraparte, vencimentoKey: t.vencimentoKey, valorCentavos: t.valorCentavos, numeroNoOmie: t.omieTitleId }),
    antes: { vencimentoKey: t.vencimentoKey, valorCentavos: t.valorCentavos, categoria: t.categoria?.nome ?? null, departamentos: textoDosDepartamentos(atuais.nomes), projeto: t.projeto?.nome ?? null },
    depois: {
      vencimentoKey,
      valorCentavos,
      categoria: cad.categoria?.nome ?? t.categoria?.nome ?? null,
      departamentos: textoDosDepartamentos(deptos.nomes),
      projeto: cad.projeto?.nome ?? t.projeto?.nome ?? null,
    },
    avisos: t.rateio.some((l) => l.categoria && l.categoria.id !== t.categoria?.id)
      ? ["O título tem rateio entre categorias; a categoria escolhida passa a valer para o título inteiro no Omie."]
      : [],
  });
  return { ok: true as const, t, foto, versao: versaoDaFoto(foto), previa, param };
}

export async function prepararAlteracaoNoOmie(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeAlteracao): Promise<PreviaParaATela> {
  const m = await montarAlteracao(deps, ctx, pedido);
  if (!m.ok) return m;
  const recusa = await porta(ctx, m.t.kind, "gravar", m.t.companyId);
  if (recusa) return { ok: false, erro: recusa };
  return { ok: true, empresa: m.t.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

export async function alterarNoOmie(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeAlteracao, versao: string): Promise<GravacaoParaATela> {
  return umaPorTitulo(pedido.entryId, async () => {
    const m = await montarAlteracao(deps, ctx, pedido);
    if (!m.ok) return m;
    if (m.versao !== versao) return { ok: false, erro: "Esta conta mudou desde a prévia (outra aba, outra pessoa ou a leitura do Omie). Nada foi gravado: abra a prévia de novo." };
    const s = SERVICO_DAS_CONTAS[m.t.kind];
    const r = await gravarNoOmie({
      ctx,
      companyId: m.t.companyId,
      moduloDoConnect: s.moduloDoConnect,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: null,
      entidade: { tipo: "FinanceEntry", id: m.t.id },
      gravacao: { modulo: s.modulo, metodo: s.alterar, param: m.param },
      conferirAntes: (cred) => conferirTitulo(cred, m.t.omieTitleId, m.foto, deps.fetch),
      releitura: () => consultar(m.t.kind, { codigo_lancamento_omie: Number(m.t.omieTitleId) }),
      aoReler: async (corpo) => {
        const consultado = tituloDaConsulta(corpo);
        if (!consultado) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharTitulo({ tenantId: ctx.tenantId, companyId: m.t.companyId, kind: m.t.kind, entryId: m.t.id, consultado });
        return true;
      },
      opcoes: { fetch: deps.fetch },
    });
    return resultado(r);
  });
}

// ─── Incluir ────────────────────────────────────────────────────────────────

export type PedidoDeInclusao = {
  companyId: string;
  kind: LadoDaConta;
  contraparteId: string;
  vencimento: string;
  valor: string;
  categoriaId: string;
  projetoId: string | null;
  departamentos: LinhaDeDepartamento[];
  emissao?: string | null;
  previsao?: string | null;
  contaBancariaId?: string | null;
  numeroDocumento?: string | null;
  observacao?: string | null;
  /** Quantas parcelas, mês a mês a partir do vencimento (1 = sem parcelar). */
  parcelas: number;
};

/** O código do cliente ou fornecedor no Omie, pelo CNPJ/CPF — guardado por 30 minutos, para incluir várias seguidas sem repetir a consulta. */
const fornecedores = new Map<string, { codigo: string; ate: number }>();

/** Só para teste. */
export function esquecerFornecedores(): void {
  fornecedores.clear();
}

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

function comMascara(doc: string): string {
  if (doc.length === 14) return `${doc.slice(0, 2)}.${doc.slice(2, 5)}.${doc.slice(5, 8)}/${doc.slice(8, 12)}-${doc.slice(12)}`;
  if (doc.length === 11) return `${doc.slice(0, 3)}.${doc.slice(3, 6)}.${doc.slice(6, 9)}-${doc.slice(9)}`;
  return doc;
}

/**
 * Acha o cliente ou fornecedor no Omie pelo CNPJ/CPF (`geral/clientes`
 * `ListarClientesResumido` com `clientesFiltro.cnpj_cpf`). A documentação não
 * diz se o filtro quer a máscara: vai com ela e, sem resultado, só com os
 * dígitos. A lista que volta é conferida aqui também, pelo documento.
 */
export async function codigoDoFornecedor(cred: CredencialOmie, documento: string, f?: typeof fetch): Promise<string | null> {
  const doc = digitos(documento);
  const chave = `${idDaConta(cred)}:${doc}`;
  const ja = fornecedores.get(chave);
  if (ja && ja.ate > Date.now()) return ja.codigo;
  for (const filtro of [comMascara(doc), doc]) {
    let corpo: unknown;
    try {
      corpo = await chamarOmie(cred, "geral/clientes", "ListarClientesResumido", { pagina: 1, registros_por_pagina: 50, clientesFiltro: { cnpj_cpf: filtro } }, { fetch: f });
    } catch {
      // "Não existem registros" é lista vazia para o Omie.
      continue;
    }
    const lista = (corpo as { clientes_cadastro_resumido?: unknown }).clientes_cadastro_resumido;
    const achado = (Array.isArray(lista) ? lista : []).find((c) => digitos((c as Record<string, unknown>).cnpj_cpf) === doc) as Record<string, unknown> | undefined;
    const codigo = achado ? String(achado.codigo_cliente ?? achado.codigo_cliente_omie ?? "").trim() : "";
    if (codigo) {
      fornecedores.set(chave, { codigo, ate: Date.now() + 30 * 60_000 });
      return codigo;
    }
  }
  return null;
}

/** A contraparte do Connect como o Omie precisa dela: o nome, o CNPJ/CPF e, quando veio do cadastro de lá, o código. */
export type ContraparteParaOOmie = { nome: string; documento: string | null; omieCode?: string | null };

/**
 * O código do cliente ou fornecedor no Omie (09/12/2026, BUG-1294): o que a
 * leitura das contas guardou do cadastro do Omie (`omieCode`) — é o cadastro
 * que a pessoa escolheu na lista —, ou, sem ele, achado pelo CNPJ/CPF.
 */
export async function codigoDaContraparteNoOmie(cred: CredencialOmie, c: ContraparteParaOOmie, f?: typeof fetch): Promise<string | null> {
  const guardado = (c.omieCode ?? "").trim();
  if (/^\d+$/.test(guardado)) return guardado;
  return c.documento ? codigoDoFornecedor(cred, c.documento, f) : null;
}

/** Sem documento e sem código do Omie, não há como achar a contraparte lá. */
export function semComoAcharNoOmie(c: ContraparteParaOOmie): boolean {
  return !c.documento && !/^\d+$/.test((c.omieCode ?? "").trim());
}

async function montarInclusao(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeInclusao, codigosDaPrevia: string[] | null) {
  const empresa = await deps.dados.empresa(ctx.tenantId, pedido.companyId);
  if (!empresa) return { ok: false as const, erro: "Empresa não encontrada." };
  if (!empresa.lidaDoOmie) return { ok: false as const, erro: "Esta empresa não é lida do Omie: a conta se lança pelo caminho de sempre do Connect." };
  const s = SERVICO_DAS_CONTAS[pedido.kind];
  const contraparte = pedido.contraparteId ? await deps.dados.contraparte(ctx.tenantId, pedido.companyId, pedido.contraparteId) : null;
  if (!contraparte) return { ok: false as const, erro: `Escolha o ${s.contraparte.toLowerCase()}.` };
  if (semComoAcharNoOmie(contraparte)) return { ok: false as const, erro: `${contraparte.nome} está sem CNPJ ou CPF: é por ele que o Connect acha o ${s.contraparte.toLowerCase()} no Omie.` };
  const vencimentoKey = dataValida(pedido.vencimento);
  if (!vencimentoKey) return { ok: false as const, erro: "Informe o vencimento." };
  const valorCentavos = centavosDeTexto(pedido.valor);
  if (valorCentavos === null || valorCentavos <= 0) return { ok: false as const, erro: "Valor ilegível. Use, por exemplo, 1.234,56." };
  const emissaoKey = pedido.emissao ? dataValida(pedido.emissao) : null;
  const previsaoKey = pedido.previsao ? dataValida(pedido.previsao) : null;
  const cad = await deps.dados.cadastros(ctx.tenantId, pedido.companyId, {
    categoriaId: pedido.categoriaId,
    projetoId: pedido.projetoId,
    centroIds: pedido.departamentos.map((d) => d.centroId).filter(Boolean),
  });
  if (!cad.categoria) return { ok: false as const, erro: "Escolha a categoria: o Omie não inclui conta sem categoria." };
  if (!cad.categoria.omieCode) return { ok: false as const, erro: semCodigo("A categoria", cad.categoria.nome) };
  if (pedido.projetoId && !cad.projeto) return { ok: false as const, erro: "Projeto não encontrado nesta empresa." };
  if (cad.projeto && !cad.projeto.omieCode) return { ok: false as const, erro: semCodigo("O projeto", cad.projeto.nome) };
  const deptos = departamentosDoPedido(pedido.departamentos, valorCentavos, cad.centros);
  if (!deptos.ok) return deptos;
  let conta: { nome: string; omieAccountId: string } | null = null;
  if (pedido.contaBancariaId) {
    const c = await deps.dados.contaCorrente(ctx.tenantId, pedido.companyId, pedido.contaBancariaId);
    if (!c) return { ok: false as const, erro: "Conta bancária não encontrada nesta empresa." };
    if (!c.omieAccountId) return { ok: false as const, erro: `A conta ${c.nome} não está ligada a uma conta corrente do Omie. Use "Ler agora" para ligar as contas, ou deixe sem.` };
    conta = { nome: c.nome, omieAccountId: c.omieAccountId };
  }
  const numeroDocumento = (pedido.numeroDocumento ?? "").trim().slice(0, 20) || null;
  const observacao = (pedido.observacao ?? "").trim().slice(0, 255) || null;
  const parcelas = parcelasDaInclusao(valorCentavos, vencimentoKey, pedido.parcelas || 1);
  if (codigosDaPrevia && (codigosDaPrevia.length !== parcelas.length || !codigosDaPrevia.every(codigoValido))) {
    return { ok: false as const, erro: "O pedido veio sem o código da prévia. Abra a prévia de novo antes de confirmar." };
  }
  const codigos = codigosDaPrevia ?? parcelas.map(() => novoCodigoDeIntegracao());
  const itens = parcelas.map((p, i) => {
    const departamentos = departamentosDaParcela(deptos.partes, valorCentavos, p.centavos);
    const parcela = parcelas.length > 1 ? { numero: p.numero, total: parcelas.length } : null;
    const nomes = deptos.nomes.length > 0 ? repartirNomes(deptos.nomes, p.centavos) : [];
    return {
      vencimentoKey: p.vencimentoKey,
      centavos: p.centavos,
      param: paramDaInclusao({
        lado: pedido.kind,
        codigoDeIntegracao: codigos[i]!,
        // Achado no Omie na hora de gravar, depois da porta (`conferirAntes`).
        fornecedorCodigo: null,
        vencimentoKey: p.vencimentoKey,
        valorCentavos: p.centavos,
        categoriaCodigo: cad.categoria!.omieCode!,
        departamentos,
        projetoCodigo: cad.projeto?.omieCode ?? null,
        emissaoKey,
        previsaoKey: parcelas.length === 1 ? previsaoKey : null,
        contaCorrente: conta?.omieAccountId ?? null,
        numeroDocumento,
        observacao,
        parcela,
      }),
      previa: previaDaInclusao({
        lado: pedido.kind,
        codigoDeIntegracao: codigos[i]!,
        contraparte: contraparte.nome,
        vencimentoKey: p.vencimentoKey,
        valorCentavos: p.centavos,
        categoria: cad.categoria!.nome,
        departamentos: textoDosDepartamentos(nomes),
        projeto: cad.projeto?.nome ?? null,
        emissaoKey,
        previsaoKey: parcelas.length === 1 ? previsaoKey : null,
        contaCorrente: conta?.nome ?? null,
        numeroDocumento,
        observacao,
        parcela,
      }),
    };
  });
  return { ok: true as const, empresa, contraparte, itens, codigos, numeroDocumento, observacao };
}

function repartirNomes(nomes: { nome: string; centavos: number }[], total: number) {
  const soma = nomes.reduce((s, n) => s + n.centavos, 0);
  return nomes.map((n) => ({ nome: n.nome, centavos: soma > 0 ? Math.round((n.centavos * total) / soma) : 0 }));
}

export async function prepararInclusaoNoOmie(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeInclusao): Promise<PreviaParaATela> {
  const recusa = await porta(ctx, pedido.kind, "gravar", pedido.companyId);
  if (recusa) return { ok: false, erro: recusa };
  const m = await montarInclusao(deps, ctx, pedido, null);
  if (!m.ok) return m;
  return { ok: true, empresa: m.empresa.nome, previas: m.itens.map((i) => i.previa), versao: "", codigos: m.codigos };
}

export type ResultadoDaInclusao = { ok: true; incluidas: number; mensagem: string; aviso: string | null } | { ok: false; erro: string; incluidas: number };

/**
 * Inclui a conta (ou cada parcela) no Omie e cria no Connect a conta que
 * nasceu lá, já com o código do Omie: a leitura seguinte a reconhece. Uma
 * parcela recusada para a inclusão e diz quantas foram — as que foram ficam,
 * e confirmar de novo a mesma prévia não as duplica (o código de cada uma).
 */
export async function incluirNoOmie(deps: DependenciasDasContas, ctx: AuthContext, pedido: PedidoDeInclusao, codigos: string[]): Promise<ResultadoDaInclusao> {
  const m = await montarInclusao(deps, ctx, pedido, codigos);
  if (!m.ok) return { ...m, incluidas: 0 };
  const s = SERVICO_DAS_CONTAS[pedido.kind];
  let incluidas = 0;
  let aviso: string | null = null;
  let jaExistiam = 0;
  for (const [i, item] of m.itens.entries()) {
    const r = await gravarNoOmie({
      ctx,
      companyId: pedido.companyId,
      moduloDoConnect: s.moduloDoConnect,
      nivel: "gravar",
      acao: item.previa.acao,
      mudancas: item.previa.mudancas,
      codigoDeIntegracao: m.codigos[i]!,
      gravacao: { modulo: s.modulo, metodo: s.incluir, param: item.param },
      // O código do fornecedor no Omie, depois da porta e antes de gravar.
      conferirAntes: async (cred) => {
        const codigo = await codigoDaContraparteNoOmie(cred, m.contraparte, deps.fetch);
        if (!codigo) return `${m.contraparte.nome} não está cadastrado no Omie desta empresa (procurado pelo CNPJ/CPF). Cadastre lá e tente de novo; nada foi gravado.`;
        item.param.codigo_cliente_fornecedor = /^\d+$/.test(codigo) ? Number(codigo) : codigo;
        return null;
      },
      releitura: (r) =>
        consultar(pedido.kind, r?.codigos.codigo_lancamento_omie ? { codigo_lancamento_omie: Number(r.codigos.codigo_lancamento_omie) } : { codigo_lancamento_integracao: m.codigos[i]! }),
      aoReler: async (corpo) => {
        const consultado = tituloDaConsulta(corpo);
        if (!consultado) throw new Error(RELEITURA_ILEGIVEL);
        return deps.dados.espelharTitulo({
          tenantId: ctx.tenantId,
          companyId: pedido.companyId,
          kind: pedido.kind,
          entryId: null,
          consultado,
          nova: { counterpartyId: pedido.contraparteId, userId: ctx.userId || null, observacao: m.observacao, numeroDocumento: m.numeroDocumento },
        });
      },
      opcoes: { fetch: deps.fetch },
    });
    if (!r.ok) {
      const parte = m.itens.length > 1 ? `Parcela ${i + 1} de ${m.itens.length}: ` : "";
      const feitas = incluidas > 0 ? ` As ${incluidas} anteriores já estão no Omie; confirmar de novo não as duplica.` : "";
      return { ok: false, erro: `${parte}${r.erro}${feitas}`, incluidas };
    }
    incluidas++;
    if (r.resultado === "ja_existia") jaExistiam++;
    if (r.aviso) aviso = r.aviso;
  }
  const total = m.itens.length;
  const mensagem =
    jaExistiam === total
      ? "Já estava gravado no Omie (o mesmo pedido chegou antes) — nada foi duplicado."
      : total > 1
        ? `As ${total} parcelas foram incluídas no Omie da empresa ${m.empresa.nome}.`
        : `Incluída no Omie da empresa ${m.empresa.nome}.`;
  return { ok: true, incluidas, mensagem, aviso };
}
