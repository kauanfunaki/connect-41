// Contas do Omie → `FinanceEntry` da empresa (25/09). Tradução em `financeiro.ts`.
//
// **Só leitura do lado do Omie.** Três listagens: categorias, clientes/
// fornecedores (o cadastro inteiro vira contraparte, com o código do Omie,
// desde 09/12/2026, BUG-1294) e movimentos financeiros — e os
// departamentos, quando algum título rateia entre eles (20/10).
//
// ─── As regras que decidem ───────────────────────────────────────────────────
//
// - **Prévia antes de gravar.** Os campos vêm da documentação e ainda não foram
//   vistos numa resposta real; `gravar: false` faz a leitura inteira e só conta.
// - **O Omie manda na conta que veio dele.** Lido de novo, o título atualiza a
//   situação, o pagamento, o valor, o vencimento e a categoria — e, desde
//   20/10, a previsão e a conta corrente prevista. Exceção: conta
//   que no Connect entrou em acordo ou foi baixada por perda — essa decisão é
//   do Connect, e a leitura não a desfaz (`preservados`).
// - **Entra como conferida**, não provisória: quem lançou no Omie foi o BPO.
//   Não passa por alçada (`approvalStatus` fica no padrão, `NAO_REQUER`).
// - **Cancelado que o Connect nunca viu não é criado** — só ocupa lista.
// - **Categoria:** pelo código do Omie. A que o plano da empresa ainda não tem
//   entra no plano **dela** (é particularidade do cliente), com a linha da DRE
//   do de-para padrão quando o nome é conhecido. Nome igual ao do plano padrão
//   usa a do padrão, para não duplicar.
// - **Rateio (20/10):** o título rateado no Omie (duas ou mais categorias, ou
//   dois ou mais departamentos) entra com as linhas do rateio
//   (`finance_entry_allocations`), e a conta guarda o resumo delas. Cada
//   categoria pelo código, como a do título; cada departamento no centro de
//   custo da empresa de mesmo código ou nome (`centrosDosDepartamentos`) — sem
//   par, a linha fica sem centro, e o centro não é criado aqui. O centro de
//   título sem departamento fica como está no Connect; o projeto, desde
//   08/12/2026, vem do título (ver "Projeto" abaixo). Rateio
//   desfeito no Omie tira as linhas daqui. Até a virada, o rateio trava na
//   edição junto com a categoria.
// - **Departamento único (20/10):** o título sem rateio com um departamento
//   só põe na conta o centro de mesmo código ou nome (sem par, nenhum) e
//   guarda o código (`omieDepartmentId`) — é o que trava o centro na edição
//   até a virada. Sem departamento, o centro do Connect fica como está e livre.
// - **Projeto (08/12/2026, MEL-1150 fase 1, módulo 2):** o `cCodProjeto` do
//   título liga ao projeto do Connect pelo `omieCode` que o espelho dos
//   projetos grava (#1000); a conta e as linhas do rateio ficam com ele (no
//   Omie é um projeto por título). Título sem projeto lá, ou com projeto que o
//   Connect ainda não tem (`projeto_sem_par`), deixa o do Connect como está.
//   Até a virada, o projeto trava na edição junto com a categoria.
// - **Janela:** títulos com vencimento desde 1º de janeiro do ano passado, em
//   páginas de 500, até 20 páginas por execução; conta grande continua de onde
//   parou na próxima (`cursor` da linha `financeiro:{empresa}`).
//
// ─── Conciliação (25/09, Fase 1) ─────────────────────────────────────────────
//
// Depois dos títulos, a leitura passa às linhas de conta corrente
// (`cTpLancamento: "CC"`, dos últimos 90 dias): a baixa de cada título grava
// em que conta o dinheiro passou e quando o BPO conciliou, e o que não tem
// título (transferência entre contas, tarifa e rendimento lançados do extrato)
// vira lançamento. O cursor diz em que fase parou
// (`t:3`, `c:7`; número puro é da versão anterior, e é página de título).
// Antes de tudo, as contas bancárias do Connect são ligadas às do Omie (a que
// só existe lá é criada aqui), e no
// fim as linhas de extrato que batem com baixa conciliada lá saem da fila
// (`conciliarEmpresaPeloOmie`). Tradução em `conciliacao.ts`.
//
// Limite conhecido: título com mais de uma baixa cujas linhas caiam em páginas
// diferentes fica com a da última página. É pagamento parcial, e raro.
//
// ─── Parciais (fila do BPO, 19/10) ───────────────────────────────────────────
//
// O título pago em parte lá entra aqui em aberto **com o que já foi pago**: as
// baixas dele são lidas uma a uma (`mapearBaixasDoTitulo`) e cada uma vira uma
// baixa do Connect no seu dia, com o código de lá. Se a soma não fecha com o
// `nValPago` do título (baixa com juros, leitura que falhou), o pago vai numa
// baixa só, no dia do último pagamento. Na prévia, só a baixa única — a
// leitura das baixas é uma chamada a mais por parcial.

import { getPrisma } from "@/lib/prisma";
import { isModuleEnabled } from "@/lib/modules";
import { saoPauloParts } from "@/lib/agenda";
import { executar, lerConfig } from "@/lib/integracoes/data";
import { chaveDaCategoria } from "@/lib/dre/calculo";
import { grupoDoDeParaDoModelo } from "@/lib/dre/categoriasDoImport";
import { modeloDoCodigo } from "@/lib/dre/estrutura";
import { escopoDa, ondeDaEmpresa } from "@/lib/financeiro/planoDeContas";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { chamarOmie } from "./cliente";
import { saldoAtualDoExtrato } from "./extrato";
import { lerEtapas, lerPedido, type PedidoDoOmie } from "./pedidos";
import { MODULO_CONTRATOS_OMIE } from "./contratos";
import { lerContratosDoOmie } from "./contratosServidor";
import { FILTRO_DOS_PEDIDOS_DE_COMPRA, lerPaginaDePedidosDeCompra, lerPedidoDeCompra, type PedidoDeCompraDoOmie } from "./pedidosDeCompra";
import { ehPaginaVazia } from "./emissao";
import { departamentosParaOEspelho, lerProjetos, paginaDeProjetos, planoDoEspelhoDeCadastros, projetoDoTitulo, type PlanoDoEspelho } from "./cadastrosDoOmie";
import { instanciaDaEmpresa, PREFIXO_DO_FINANCEIRO, instanciaDoFinanceiro } from "./contas";
import {
  centrosDosDepartamentos,
  lerCategorias,
  lerDepartamentos,
  mapearBaixasDoTitulo,
  mapearMovimento,
  paginaDeCategorias,
  paginaDeDepartamentos,
  paginaDeMovimentos,
  type TituloDoOmie,
} from "./financeiro";
import {
  juntarBaixas,
  lerContasCorrentes,
  lerContasForaDoCaixa,
  ligarContas,
  mapearLinhaDeConta,
  paginaDeContasCorrentes,
  type BaixaDoOmie,
  type LancamentoDeContaDoOmie,
  mesmoNumero,
} from "./conciliacao";
import { conciliarEmpresaPeloOmie } from "@/lib/financeiro/conciliacao/omieServidor";
import { BAIXA_NO_ESPELHO, espelharBaixaDoOmie, paraOEspelho, recalcularConta } from "@/lib/financeiro/baixa/servidor";
import { planoDoEspelho, planoMexe, type TituloNoEspelho } from "@/lib/financeiro/baixa/regras";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { resumoDoRateio, type LinhaDoRateio } from "@/lib/financeiro/rateio";
import { gravarRateio } from "@/lib/financeiro/rateioServidor";
import { BANCO_DO_ADIANTAMENTO, CONTA_DE_ADIANTAMENTO, ehContaDeAdiantamento } from "@/lib/financeiro/adiantamento";
import { TIPOS_FORA_DO_CAIXA } from "@/lib/financeiro/tiposDeConta";
import type { Prisma } from "@/generated/prisma/client";
import { boletoNoMovimento } from "./boletosNoOmie";
import { espelharBoletosLidos, type BoletoLidoDoOmie } from "./boletosDaLeitura";
import { lerCadastroDoOmie, planoDoEspelho as planoDasContrapartes, type CadastroDoOmie } from "./contrapartesDoCadastro";


/**
 * A baixa da conta acompanha o Omie, e a conta é refeita a partir das baixas
 * (lote C, 19/10). A gravação acima escreveu status e data do Omie; aqui eles
 * passam a valer por causa da baixa — e a baixa feita no Connect, se houver,
 * continua valendo (`espelharBaixaDoOmie`).
 */
async function espelharEFechar(tx: Prisma.TransactionClient, entryId: string, titulo: TituloNoEspelho) {
  const conta = await tx.financeEntry.findUniqueOrThrow({ where: { id: entryId }, select: { tenantId: true, companyId: true } });
  await espelharBaixaDoOmie(tx, { id: entryId, tenantId: conta.tenantId, companyId: conta.companyId }, titulo);
  await recalcularConta(tx, entryId);
}
export { PREFIXO_DO_FINANCEIRO, instanciaDoFinanceiro };

/** As linhas do rateio da conta são as que a leitura montou? Na ordem, com o valor. */
function mesmasLinhas(
  atuais: { categoryId: string | null; costCenterId: string | null; projectId: string | null; amount: { toString(): string } }[],
  novas: LinhaDoRateio[]
): boolean {
  return (
    atuais.length === novas.length &&
    atuais.every((a, i) => {
      const n = novas[i]!;
      return a.categoryId === n.categoriaId && a.costCenterId === n.centroId && a.projectId === n.projetoId && centavosDeDecimal(a.amount) === n.centavos;
    })
  );
}

const POR_PAGINA = 500;
const MAX_PAGINAS = 20;
const MAX_PAGINAS_DE_CADASTRO = 10;
/** Pedidos de venda: 100 por página (o máximo do Omie), até 40 páginas por leitura. */
const MAXIMO_DE_PAGINAS_DE_PEDIDOS = 40;

const emAndamento = new Set<string>();

/** Há uma leitura das contas desta empresa andando agora (a faixa "Trabalhando em" diz "lendo…"). */
export function leituraDoFinanceiroEmAndamento(tenantId: string, companyId: string): boolean {
  return emAndamento.has(`${tenantId}:${companyId}`);
}

type Cred = { appKey: string; appSecret: string };
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

export type ResumoDoFinanceiro =
  | { companyId: string; ok: true; gravou: boolean; counters: Record<string, number> }
  | { companyId: string; ok: false; erro: string };

function janelaDesde(agora: Date): string {
  return `01/01/${agora.getFullYear() - 1}`;
}

type Fase = "t" | "c";

/** O cursor da linha de progresso: fase e página. Número puro é da versão anterior (títulos). */
export function lerCursor(cursor: string | null | undefined): { fase: Fase; pagina: number } {
  const m = /^(?:([tc]):)?(\d+)$/.exec(cursor ?? "");
  if (!m) return { fase: "t", pagina: 1 };
  return { fase: (m[1] as Fase | undefined) ?? "t", pagina: Math.max(1, Number(m[2])) };
}

const NOME_DA_TRANSFERENCIA = "Transferência entre contas";
const NOME_DO_LANCAMENTO_DE_CONTA = "Lançamento de conta corrente";

/**
 * As linhas de conta corrente vão só 90 dias para trás. Elas servem à
 * conciliação, que é do extrato recente — e são muitas (176 páginas desde 2025
 * na ER Dias). Os títulos continuam com a janela longa: a DRE precisa deles.
 */
function janelaDaConta(agora: Date): string {
  const d = new Date(agora.getTime() - 90 * 24 * 60 * 60 * 1000);
  const [ano, mes, dia] = saoPauloParts(d).dateKey.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** Todas as páginas de uma listagem de cadastro (categorias, clientes). */
async function todasAsPaginas(
  cred: Cred,
  modulo: string,
  call: string,
  ler: (corpo: unknown) => { itens: unknown[]; totalDePaginas: number },
  paginacao: { porPagina: number; maxPaginas: number; extra?: Record<string, unknown> } = { porPagina: POR_PAGINA, maxPaginas: MAX_PAGINAS_DE_CADASTRO }
): Promise<unknown[]> {
  const itens: unknown[] = [];
  for (let pagina = 1; pagina <= paginacao.maxPaginas; pagina++) {
    const corpo = await chamarOmie(cred, modulo, call, { pagina, registros_por_pagina: paginacao.porPagina, ...paginacao.extra });
    const p = ler(corpo);
    itens.push(...p.itens);
    if (pagina >= p.totalDePaginas || p.itens.length === 0) break;
  }
  return itens;
}

/**
 * O `ListarClientes` devolve no máximo 100 por página (acima disso, vale 100).
 * 50 páginas são os mesmos 5.000 cadastros que o resumido lia em 10 de 500.
 */
const CLIENTES_POR_PAGINA = 100;
const MAX_PAGINAS_DE_CLIENTES = 50;

/**
 * O cadastro de clientes/fornecedores do Omie, inteiro (até 5.000). Pelo
 * `ListarClientes`, o completo (09/12/2026, MEL-1295): o resumido não traz a
 * IE, o contribuinte nem o Simples. Uma chamada por vez, como o resto da leitura.
 */
async function contrapartesDoOmie(cred: Cred): Promise<CadastroDoOmie[]> {
  const itens = await todasAsPaginas(
    cred,
    "geral/clientes",
    "ListarClientes",
    (corpo) => {
      const o = obj(corpo);
      const lista = Array.isArray(o.clientes_cadastro) ? o.clientes_cadastro : Object.values(o).find(Array.isArray) ?? [];
      const total = Number(o.total_de_paginas);
      return { itens: lista as unknown[], totalDePaginas: Number.isFinite(total) && total > 0 ? total : 1 };
    },
    { porPagina: CLIENTES_POR_PAGINA, maxPaginas: MAX_PAGINAS_DE_CLIENTES, extra: { apenas_importado_api: "N", exibir_caracteristicas: "N", exibir_obs: "N" } }
  );
  return lerCadastroDoOmie(itens);
}

/** Quantas contrapartes novas do cadastro do Omie vão por `createMany`. */
const CONTRAPARTES_POR_LOTE = 500;

/**
 * Lê (e, com `gravar`, grava) as contas do Omie da empresa. Sem `gravar` nada é
 * escrito — nem a categoria, nem a contraparte, nem a linha de progresso.
 */
export async function sincronizarFinanceiroDaEmpresa(
  tenantId: string,
  companyId: string,
  trigger: "CRON" | "MANUAL",
  opcoes: { gravar: boolean; agora?: Date }
): Promise<ResumoDoFinanceiro> {
  const chave = `${tenantId}:${companyId}`;
  if (emAndamento.has(chave)) return { companyId, ok: false, erro: "Já existe uma leitura das contas desta empresa em andamento." };

  const prisma = getPrisma();
  // Virada para o Connect (lote E): daí em diante o Connect é a fonte, e uma
  // leitura desfaria o que o BPO mudou nas contas que vieram do Omie.
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { omieCutoverAt: true, dreModelo: true } });
  // A empresa da chave tem de ser do escritório (TES-1117, 07/12/2026): sem isto,
  // uma conta gravada com a empresa de outro escritório fazia a leitura gravar
  // aqui as contas com a empresa de lá.
  if (!empresa) return { companyId, ok: false, erro: "Empresa não encontrada neste escritório." };
  if (empresa.omieCutoverAt) {
    return { companyId, ok: false, erro: "Esta empresa já virou para o Connect — as contas não são mais lidas do Omie." };
  }
  const conta = await prisma.tenantIntegration.findUnique({
    where: { tenantId_integrationCode_instanceKey: { tenantId, integrationCode: "omie", instanceKey: instanciaDaEmpresa(companyId) } },
  });
  if (!conta) return { companyId, ok: false, erro: "Esta empresa não tem conta do Omie cadastrada." };
  const config = lerConfig(conta.configEnc);
  if (!config.appKey || !config.appSecret) return { companyId, ok: false, erro: "Falta App Key ou App Secret." };
  const cred = { appKey: config.appKey, appSecret: config.appSecret };
  const agora = opcoes.agora ?? new Date();

  const progresso = opcoes.gravar
    ? await prisma.tenantIntegration.upsert({
        where: { tenantId_integrationCode_instanceKey: { tenantId, integrationCode: "omie", instanceKey: instanciaDoFinanceiro(companyId) } },
        create: { tenantId, integrationCode: "omie", instanceKey: instanciaDoFinanceiro(companyId), label: "Contas do Omie", configEnc: "" },
        update: {},
      })
    : null;

  const ler = async () => {
    const cont: Record<string, number> = { paginas: 0, lidos: 0, novos: 0, atualizados: 0, iguais: 0 };
    const somar = (k: string, n = 1) => (cont[k] = (cont[k] ?? 0) + n);

    // ─── categorias ────────────────────────────────────────────────────────
    const doOmie = lerCategorias(await todasAsPaginas(cred, "geral/categorias", "ListarCategorias", paginaDeCategorias));
    const doPlano = await prisma.financeCategory.findMany({
      where: ondeDaEmpresa(tenantId, companyId, { apenasAtivas: false, incluirOcultas: true }),
      select: { id: true, name: true, kind: true, companyId: true, omieCode: true },
    });
    const porCodigo = new Map(doPlano.filter((c) => c.omieCode && c.companyId).map((c) => [c.omieCode!, c.id]));
    const porNome = new Map<string, string>();
    // Padrão primeiro e empresa depois: com o mesmo nome, a da empresa ganha.
    for (const c of [...doPlano].sort((a, b) => Number(a.companyId !== null) - Number(b.companyId !== null))) {
      porNome.set(`${c.kind}|${chaveDaCategoria(c.name)}`, c.id);
    }
    const infoDoCodigo = new Map(doOmie.map((c) => [c.codigo, c]));
    const criadasAgora = new Map<string, string>();

    async function categoriaDo(t: Pick<TituloDoOmie, "kind" | "categoriaCodigo">): Promise<string | null> {
      if (!t.categoriaCodigo) return null;
      const codigo = t.categoriaCodigo;
      const ja = porCodigo.get(codigo) ?? criadasAgora.get(`${t.kind}|${codigo}`);
      if (ja) return ja;
      const info = infoDoCodigo.get(codigo);
      if (!info) return null;
      const kind = info.kind ?? t.kind;
      const pelaNome = porNome.get(`${kind}|${chaveDaCategoria(info.nome)}`);
      if (pelaNome) {
        porCodigo.set(codigo, pelaNome);
        return pelaNome;
      }
      somar("categorias_novas");
      if (!opcoes.gravar) {
        criadasAgora.set(`${t.kind}|${codigo}`, `previa:${codigo}`);
        return `previa:${codigo}`;
      }
      const criada = await prisma.financeCategory.upsert({
        where: { tenantId_scope_name_kind: { tenantId, scope: escopoDa(companyId), name: info.nome, kind } },
        create: {
          tenantId,
          companyId,
          scope: escopoDa(companyId),
          name: info.nome,
          kind,
          planGroup: info.grupo?.slice(0, 120) ?? null,
          // O de-para do modelo do DRE da empresa (21/10/2026).
          dreGroup: grupoDoDeParaDoModelo(info.nome, modeloDoCodigo(empresa?.dreModelo)),
          omieCode: codigo,
          active: !info.inativa,
        },
        update: { omieCode: codigo },
        select: { id: true },
      });
      porCodigo.set(codigo, criada.id);
      criadasAgora.set(`${t.kind}|${codigo}`, criada.id);
      return criada.id;
    }

    // ─── departamentos → centros de custo (20/10) ──────────────────────────
    // A lista do Omie e os centros ativos da empresa, uma vez por leitura, e
    // só quando algum título tem departamento.
    let centroPorDepartamento: Promise<Map<string, string>> | null = null;
    // A lista de departamentos do Omie, lida uma vez por leitura: o espelho e o
    // casamento dos títulos usam a mesma.
    let departamentosLidos: Promise<ReturnType<typeof lerDepartamentos>> | null = null;
    const departamentosDoOmie = () =>
      (departamentosLidos ??= todasAsPaginas(cred, "geral/departamentos", "ListarDepartamentos", paginaDeDepartamentos).then(lerDepartamentos));
    async function centroDoDepartamento(codigo: string): Promise<string | null> {
      centroPorDepartamento ??= (async () => {
        const departamentos = await departamentosDoOmie();
        const centros = await prisma.costCenter.findMany({ where: { tenantId, companyId, active: true }, select: { id: true, name: true, code: true, omieCode: true } });
        // O código do Omie gravado pelo espelho (06/12/2026, MEL-1150) vence o casamento por código ou nome.
        const casados = centrosDosDepartamentos(departamentos, centros);
        for (const c of centros) if (c.omieCode) casados.set(c.omieCode, c.id);
        return casados;
      })();
      return (await centroPorDepartamento).get(codigo) ?? null;
    }

    // ─── o espelho dos departamentos e dos projetos (06/12/2026, MEL-1150) ──
    // Seção 8 A do paralelo BPO × Omie: departamento ou projeto novo no Omie
    // passa a existir no Connect, com o código do Omie (`omieCode`). Só ao
    // gravar (a prévia não escreve nada). Falha aqui não derruba a leitura
    // das contas: o espelho tenta de novo na próxima.
    async function gravarPlano(plano: PlanoDoEspelho, tabela: "centro" | "projeto") {
      for (const l of plano.ligar) {
        if (tabela === "centro") await prisma.costCenter.updateMany({ where: { id: l.id, tenantId, companyId }, data: { omieCode: l.omieCode, active: l.active } });
        else await prisma.financeProject.updateMany({ where: { id: l.id, tenantId, companyId }, data: { omieCode: l.omieCode, active: l.active } });
      }
      let criados = 0;
      for (const c of plano.criar) {
        try {
          if (tabela === "centro") await prisma.costCenter.create({ data: { tenantId, companyId, name: c.name, code: c.code, omieCode: c.omieCode, active: c.active } });
          else await prisma.financeProject.create({ data: { tenantId, companyId, name: c.name, omieCode: c.omieCode, active: c.active } });
          criados++;
        } catch (err) {
          // Outra leitura criou o mesmo nome ou código no meio: fica o dela.
          if (!isPrismaUniqueError(err)) throw err;
        }
      }
      return { ligados: plano.ligar.length, criados };
    }
    async function espelharCadastros(somar: (k: string, n?: number) => void) {
      try {
        const departamentos = await departamentosDoOmie();
        const centros = await prisma.costCenter.findMany({ where: { tenantId, companyId }, select: { id: true, name: true, code: true, omieCode: true, active: true } });
        const r = await gravarPlano(planoDoEspelhoDeCadastros(departamentosParaOEspelho(departamentos), centros), "centro");
        if (r.criados) somar("departamentos_novos", r.criados);
        if (r.ligados) somar("departamentos_ligados", r.ligados);
      } catch (err) {
        if (!ehPaginaVazia(err)) somar("departamentos_nao_lidos");
      }
      try {
        const projetos = lerProjetos(await todasAsPaginas(cred, "geral/projetos", "ListarProjetos", paginaDeProjetos));
        const doConnect = await prisma.financeProject.findMany({ where: { tenantId, companyId }, select: { id: true, name: true, omieCode: true, active: true } });
        const r = await gravarPlano(planoDoEspelhoDeCadastros(projetos, doConnect), "projeto");
        if (r.criados) somar("projetos_novos", r.criados);
        if (r.ligados) somar("projetos_ligados", r.ligados);
      } catch (err) {
        if (!ehPaginaVazia(err)) somar("projetos_nao_lidos");
      }
    }
    if (opcoes.gravar) await espelharCadastros(somar);

    // ─── projetos (08/12/2026, MEL-1150 fase 1, módulo 2) ──────────────────
    // O código do Omie → o projeto do Connect, pelo `omieCode` do espelho:
    // lido uma vez por leitura, depois do espelho (que roda antes dos títulos).
    let projetoPorCodigo: Promise<Map<string, string>> | null = null;
    async function projetoDoConnect(t: TituloDoOmie): Promise<string | undefined> {
      if (!t.projetoCodigo) return undefined;
      projetoPorCodigo ??= prisma.financeProject
        .findMany({ where: { tenantId, companyId, omieCode: { not: null } }, select: { id: true, omieCode: true } })
        .then((ps) => new Map(ps.map((p) => [p.omieCode!, p.id])));
      const r = projetoDoTitulo(t.projetoCodigo, await projetoPorCodigo);
      if (r && "semPar" in r) somar("projeto_sem_par");
      return r && "projetoId" in r ? r.projetoId : undefined;
    }

    /**
     * O rateio do título com as categorias e os centros do Connect. O que o
     * Omie não diz fica como está aqui: o centro quando o título não tem
     * departamento, e o projeto quando o título não tem um ligado ao Connect
     * (`projeto`, indefinido). Na prévia, categoria ainda a criar vai nula.
     */
    async function rateioDoTitulo(
      t: TituloDoOmie,
      atual: { costCenterId: string | null; projectId: string | null } | undefined,
      projeto: string | undefined
    ): Promise<LinhaDoRateio[]> {
      if (t.rateioIlegivel) somar("rateio_ilegivel");
      if (t.rateio.length === 0) return [];
      somar("rateados");
      const linhas: LinhaDoRateio[] = [];
      for (const l of t.rateio) {
        const categoria = await categoriaDo({ kind: t.kind, categoriaCodigo: l.categoriaCodigo });
        if (!categoria) somar("rateio_linhas_sem_categoria");
        let centroId = atual?.costCenterId ?? null;
        if (l.departamentoCodigo) {
          centroId = await centroDoDepartamento(l.departamentoCodigo);
          if (!centroId) somar("rateio_departamento_sem_centro");
        }
        linhas.push({
          categoriaId: categoria && !categoria.startsWith("previa:") ? categoria : null,
          centroId,
          projetoId: projeto ?? atual?.projectId ?? null,
          centavos: l.centavos,
        });
      }
      return linhas;
    }

    // ─── contrapartes ──────────────────────────────────────────────────────
    // O cadastro inteiro vira contraparte, com o código do Omie (09/12/2026,
    // BUG-1294): antes, só quem tinha título na janela — e o seletor do novo
    // lançamento não oferecia o cliente ou fornecedor cadastrado lá sem título.
    // Regras em contrapartesDoCadastro.ts.
    const cadastroDoOmie = await contrapartesDoOmie(cred);
    const doOmieContrapartes = new Map(cadastroDoOmie.map((c) => [c.codigo, c]));
    const SELECT_DA_CONTRAPARTE = { id: true, name: true, document: true, omieCode: true, stateRegistration: true, icmsTaxpayer: true, simplesNacional: true } as const;
    let existentes = await prisma.financeCounterparty.findMany({ where: { tenantId, companyId }, select: SELECT_DA_CONTRAPARTE });
    const espelho = planoDasContrapartes(cadastroDoOmie, existentes);
    somar("contrapartes_do_cadastro", espelho.criar.length);
    somar("contrapartes_ligadas", espelho.ligar.length);
    // Os dados fiscais (MEL-1295): os das novas e o que completa campo vazio das que já existem.
    somar("contrapartes_dados_fiscais", espelho.completar.length + espelho.criar.filter((c) => c.fiscal).length);
    somar("contrapartes_ie_fora_do_formato", cadastroDoOmie.filter((c) => c.ieForaDoFormato).length);
    if (opcoes.gravar && (espelho.criar.length > 0 || espelho.ligar.length > 0 || espelho.completar.length > 0)) {
      for (let i = 0; i < espelho.criar.length; i += CONTRAPARTES_POR_LOTE) {
        await prisma.financeCounterparty.createMany({
          data: espelho.criar.slice(i, i + CONTRAPARTES_POR_LOTE).map((c) => ({ tenantId, companyId, name: c.nome, document: c.documento, tradeName: c.fantasia, omieCode: c.codigo, ...c.fiscal })),
          // O unique (empresa, documento) vence uma contraparte criada ao mesmo tempo pela tela.
          skipDuplicates: true,
        });
      }
      for (const l of espelho.ligar) {
        try {
          await prisma.financeCounterparty.updateMany({
            where: { id: l.id, tenantId, companyId },
            data: { omieCode: l.omieCode, ...(l.documento ? { document: l.documento } : {}) },
          });
        } catch (err) {
          // O documento entrou em outra contraparte nesse meio-tempo: liga só o código.
          if (!isPrismaUniqueError(err)) throw err;
          await prisma.financeCounterparty.updateMany({ where: { id: l.id, tenantId, companyId }, data: { omieCode: l.omieCode } });
        }
      }
      // Só campo vazio, conferido de novo no `where`: quem digitou na ficha
      // enquanto a leitura andava vence.
      for (const p of espelho.completar) {
        const { stateRegistration, icmsTaxpayer, simplesNacional } = p.dados;
        if (icmsTaxpayer) {
          await prisma.financeCounterparty.updateMany({
            where: { id: p.id, tenantId, companyId, stateRegistration: null, icmsTaxpayer: null },
            data: { stateRegistration: stateRegistration ?? null, icmsTaxpayer },
          });
        }
        if (simplesNacional) {
          await prisma.financeCounterparty.updateMany({ where: { id: p.id, tenantId, companyId, simplesNacional: null }, data: { simplesNacional } });
        }
      }
      existentes = await prisma.financeCounterparty.findMany({ where: { tenantId, companyId }, select: SELECT_DA_CONTRAPARTE });
    }
    const porCodigoDaContraparte = new Map(existentes.filter((e) => e.omieCode).map((e) => [e.omieCode!, e.id]));
    const porDocumento = new Map(existentes.filter((e) => e.document).map((e) => [e.document!, e.id]));
    const porNomeDeContraparte = new Map(existentes.map((e) => [e.name.toLowerCase(), e.id]));
    if (!opcoes.gravar) {
      // Na prévia nada foi gravado: os do cadastro entram nos mapas como se tivessem sido.
      for (const c of espelho.criar) {
        const id = `previa:${c.documento ?? c.nome}`;
        porCodigoDaContraparte.set(c.codigo, id);
        if (c.documento) porDocumento.set(c.documento, id);
        porNomeDeContraparte.set(c.nome.toLowerCase(), id);
      }
      for (const l of espelho.ligar) porCodigoDaContraparte.set(l.omieCode, l.id);
    }

    async function contraparteDo(t: Pick<TituloDoOmie, "contraparteCodigo" | "contraparteDocumento">): Promise<string> {
      const pelo = t.contraparteCodigo ? porCodigoDaContraparte.get(t.contraparteCodigo) : undefined;
      if (pelo) return pelo;
      const cadastro = t.contraparteCodigo ? doOmieContrapartes.get(t.contraparteCodigo) : undefined;
      const documento = t.contraparteDocumento ?? cadastro?.documento ?? null;
      const nome = cadastro?.nome ?? (documento ? `CPF/CNPJ ${documento}` : `Cliente/fornecedor ${t.contraparteCodigo ?? "sem código"} do Omie`);
      const ja = (documento && porDocumento.get(documento)) || porNomeDeContraparte.get(nome.toLowerCase());
      if (ja) return ja;
      somar("contrapartes_novas");
      if (!opcoes.gravar) {
        const id = `previa:${documento ?? nome}`;
        if (documento) porDocumento.set(documento, id);
        porNomeDeContraparte.set(nome.toLowerCase(), id);
        return id;
      }
      const criada = await prisma.financeCounterparty.create({
        data: { tenantId, companyId, name: nome, document: documento, omieCode: cadastro?.codigo ?? null },
        select: { id: true },
      });
      if (documento) porDocumento.set(documento, criada.id);
      porNomeDeContraparte.set(nome.toLowerCase(), criada.id);
      return criada.id;
    }

    // ─── contas bancárias ──────────────────────────────────────────────────
    const itensDasContas = await todasAsPaginas(cred, "geral/contacorrente", "ListarContasCorrentes", paginaDeContasCorrentes);
    const contasDoOmie = lerContasCorrentes(itensDasContas);
    const contasDoConnect = await prisma.bankAccount.findMany({
      where: { tenantId, companyId },
      select: { id: true, bankCode: true, accountDigits: true, omieAccountId: true, omieAccountLabel: true },
    });
    const ligadas = ligarContas(contasDoConnect, contasDoOmie);
    const jaUsadas = new Set(contasDoConnect.map((c) => c.omieAccountId).filter(Boolean));
    for (const c of contasDoConnect) {
      const omie = ligadas.get(c.id);
      if (!omie) {
        if (!c.omieAccountId) somar("contas_sem_par_no_omie");
        continue;
      }
      if (c.omieAccountId === omie.id && c.omieAccountLabel === omie.rotulo) {
        somar("contas_ligadas");
        continue;
      }
      // Outra conta do Connect já ligada a esta do Omie: não tira de lá.
      if (c.omieAccountId !== omie.id && jaUsadas.has(omie.id)) {
        somar("contas_sem_par_no_omie");
        continue;
      }
      somar("contas_ligadas");
      if (opcoes.gravar) {
        await prisma.bankAccount.update({ where: { id: c.id }, data: { omieAccountId: omie.id, omieAccountLabel: omie.rotulo } });
        jaUsadas.add(omie.id);
      }
    }
    // Conta ativa que só existe no Omie entra no Connect já ligada: o Omie é a
    // fonte, e sem a conta aqui não há onde importar o extrato. Conta do
    // Connect com o mesmo número que não ligou (dúvida) não ganha gêmea.
    const aCriar: string[] = [];
    for (const o of contasDoOmie) {
      if (o.inativa || jaUsadas.has(o.id)) continue;
      if (contasDoConnect.some((c) => c.bankCode === o.banco && mesmoNumero(c.accountDigits, o.conta))) continue;
      somar("contas_criadas");
      aCriar.push(o.id);
      if (!opcoes.gravar) continue;
      try {
        await prisma.bankAccount.create({
          data: {
            tenantId,
            companyId,
            nickname: o.rotulo.slice(0, 80),
            bankCode: o.banco,
            agency: o.agencia,
            accountNumber: o.numero || o.conta,
            accountDigits: o.conta,
            omieAccountId: o.id,
            omieAccountLabel: o.rotulo,
          },
        });
        jaUsadas.add(o.id);
      } catch (err) {
        if (!isPrismaUniqueError(err)) throw err;
      }
    }

    // ─── saldo das contas no Omie (25/11/2026, funcionalidade-837) ─────────
    // O ponto de partida do fluxo previsto para a empresa que concilia no Omie:
    // o "saldo atual" de cada conta corrente ativa, pelo `ListarExtrato` só com
    // o saldo. Uma falha numa conta não derruba a leitura dos títulos.
    if (opcoes.gravar) {
      const hoje = saoPauloParts(new Date()).dateKey;
      const dataDoOmie = `${hoje.slice(8, 10)}/${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`;
      for (const o of contasDoOmie) {
        if (o.inativa) continue;
        try {
          const corpo = await chamarOmie(cred, "financas/extrato", "ListarExtrato", {
            nCodCC: Number(o.id),
            dPeriodoInicial: dataDoOmie,
            dPeriodoFinal: dataDoOmie,
            cExibirApenasSaldo: "S",
          });
          const saldo = saldoAtualDoExtrato(corpo);
          if (saldo === null) {
            somar("saldos_sem_valor");
            continue;
          }
          const balance = (saldo / 100).toFixed(2);
          await prisma.omieAccountBalance.upsert({
            where: { companyId_omieAccountId: { companyId, omieAccountId: o.id } },
            create: { tenantId, companyId, omieAccountId: o.id, label: o.rotulo, balance, fetchedAt: new Date() },
            update: { label: o.rotulo, balance, fetchedAt: new Date() },
            select: { id: true },
          });
          somar("saldos_lidos");
        } catch (err) {
          console.error("[omie/saldo]", companyId, o.id, err instanceof Error ? err.message : err);
          somar("saldos_com_erro");
        }
      }
    }

    // ─── pedidos de venda (26/11/2026, funcionalidade-838) ─────────────────
    // Só para a empresa que ligou os pedidos no Modelo do fluxo: são chamadas
    // a mais ao Omie, e quase nenhum cliente precisa delas. Lê as etapas de
    // faturamento (o nome é da empresa) e os pedidos com previsão de um mês
    // para trás a um ano para frente; os abertos regravam a lista da empresa.
    // Uma falha aqui não derruba a leitura dos títulos.
    // Desde 06/12/2026 (MEL-1150) também com a tela "Pedidos de venda" do BPO
    // ligada: ela mostra o que esta leitura grava. O Previsto continua só com
    // os pedidos ligados no Modelo do fluxo (`titulosDosPedidos`).
    const comPedidos =
      (await prisma.cashFlowSettings.findFirst({ where: { tenantId, companyId, salesOrdersEnabled: true }, select: { id: true } })) ||
      (await isModuleEnabled(tenantId, "bpo_pedidos_venda"));
    if (opcoes.gravar && comPedidos) {
      try {
        const emLista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
        // A listagem das etapas aceita até 50 por página (a de cadastro pede 500).
        const cadastros: unknown[] = [];
        for (let pagina = 1; pagina <= MAX_PAGINAS_DE_CADASTRO; pagina++) {
          const corpo = obj(await chamarOmie(cred, "produtos/etapafat", "ListarEtapasFaturamento", { pagina, registros_por_pagina: 50 }));
          cadastros.push(...emLista(corpo.cadastros));
          const total = Number(corpo.total_de_paginas ?? 1);
          if (!Number.isFinite(total) || pagina >= total) break;
        }
        const etapas = lerEtapas(cadastros);
        const hoje = saoPauloParts(new Date()).dateKey;
        const omieData = (k: string) => `${k.slice(8, 10)}/${k.slice(5, 7)}/${k.slice(0, 4)}`;
        const de = new Date(`${hoje}T00:00:00Z`);
        de.setUTCDate(de.getUTCDate() - 31);
        const ate = new Date(`${hoje}T00:00:00Z`);
        ate.setUTCDate(ate.getUTCDate() + 366);
        const pedidos: PedidoDoOmie[] = [];
        for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS_DE_PEDIDOS; pagina++) {
          const corpo = obj(
            await chamarOmie(cred, "produtos/pedido", "ListarPedidos", {
              pagina,
              registros_por_pagina: 100,
              apenas_importado_api: "N",
              data_previsao_de: omieData(de.toISOString().slice(0, 10)),
              data_previsao_ate: omieData(ate.toISOString().slice(0, 10)),
            })
          );
          for (const item of emLista(corpo.pedido_venda_produto)) {
            const p = lerPedido(item);
            if (p) pedidos.push(p);
          }
          const total = Number(corpo.total_de_paginas ?? 1);
          if (!Number.isFinite(total) || pagina >= total) break;
        }
        const abertos = pedidos.filter((p) => p.aberto);
        const agora = new Date();
        await prisma.$transaction(async (tx) => {
          for (const e of etapas) {
            await tx.omieOrderStage.upsert({
              where: { companyId_code: { companyId, code: e.code } },
              create: { tenantId, companyId, code: e.code, name: e.name, inactive: e.inactive },
              update: { name: e.name, inactive: e.inactive },
              select: { id: true },
            });
          }
          await tx.salesOrder.deleteMany({ where: { tenantId, companyId } });
          if (abertos.length) {
            await tx.salesOrder.createMany({
              data: abertos.map((p) => ({
                tenantId,
                companyId,
                omieOrderId: p.omieOrderId,
                number: p.number,
                stageCode: p.stageCode,
                customerName: (p.customerCode ? doOmieContrapartes.get(p.customerCode)?.nome : null)?.slice(0, 180) ?? `Cliente ${p.customerCode ?? "sem código"} do Omie`,
                forecastDate: p.forecastKey ? new Date(`${p.forecastKey}T12:00:00Z`) : null,
                includedDate: p.inclusionKey ? new Date(`${p.inclusionKey}T12:00:00Z`) : null,
                totalAmount: (p.totalCentavos / 100).toFixed(2),
                installments: p.installments,
                fetchedAt: agora,
              })),
              skipDuplicates: true,
            });
          }
        });
        somar("pedidos_abertos", abertos.length);
      } catch (err) {
        console.error("[omie/pedidos]", companyId, err instanceof Error ? err.message : err);
        somar("pedidos_com_erro");
      }
    }

    // ─── pedidos de compra (03/12/2026, FUN-1001) ───────────────────────────
    // O espelho dos de venda, do lado da saída: só para a empresa que ligou os
    // pedidos de compra no Modelo do fluxo. Só leitura no Omie. Os em aberto
    // (pendentes e faturados pelo fornecedor, ainda não recebidos — filtro em
    // `pedidosDeCompra.ts`) regravam a lista da empresa. "Não existem
    // registros" é lista vazia, e esvazia a lista daqui. Uma falha aqui não
    // derruba a leitura dos títulos.
    // E com a tela "Pedidos de compra" do BPO ligada (06/12/2026, MEL-1150).
    const comCompras =
      (await prisma.cashFlowSettings.findFirst({ where: { tenantId, companyId, purchaseOrdersEnabled: true }, select: { id: true } })) ||
      (await isModuleEnabled(tenantId, "bpo_pedidos_compra"));
    if (opcoes.gravar && comCompras) {
      try {
        const compras: PedidoDeCompraDoOmie[] = [];
        for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS_DE_PEDIDOS; pagina++) {
          let corpo: unknown;
          try {
            corpo = await chamarOmie(cred, "produtos/pedidocompra", "PesquisarPedCompra", { nPagina: pagina, nRegsPorPagina: 100, ...FILTRO_DOS_PEDIDOS_DE_COMPRA });
          } catch (err) {
            if (ehPaginaVazia(err)) break;
            throw err;
          }
          const lida = lerPaginaDePedidosDeCompra(corpo);
          for (const item of lida.itens) {
            const p = lerPedidoDeCompra(item);
            if (p) compras.push(p);
          }
          if (pagina >= lida.totalDePaginas) break;
        }
        const abertas = compras.filter((p) => p.aberto);
        const agora = new Date();
        await prisma.$transaction(async (tx) => {
          await tx.purchaseOrder.deleteMany({ where: { tenantId, companyId } });
          if (abertas.length) {
            await tx.purchaseOrder.createMany({
              data: abertas.map((p) => ({
                tenantId,
                companyId,
                omieOrderId: p.omieOrderId,
                number: p.number,
                stageCode: p.stageCode,
                supplierName: (p.supplierCode ? doOmieContrapartes.get(p.supplierCode)?.nome : null)?.slice(0, 180) ?? `Fornecedor ${p.supplierCode ?? "sem código"} do Omie`,
                forecastDate: p.forecastKey ? new Date(`${p.forecastKey}T12:00:00Z`) : null,
                totalAmount: (p.totalCentavos / 100).toFixed(2),
                installments: p.installments,
                fetchedAt: agora,
              })),
              skipDuplicates: true,
            });
          }
        });
        somar("pedidos_de_compra_abertos", abertas.length);
      } catch (err) {
        console.error("[omie/pedidos-de-compra]", companyId, err instanceof Error ? err.message : err);
        somar("pedidos_de_compra_com_erro");
      }
    }

    // ─── contratos de serviço (08/12/2026, FUN-1262) ────────────────────────
    // Com a tela Contratos ligada, a leitura de sempre relê também o espelho
    // dos contratos da empresa (`contratosServidor.ts`), com os nomes dos
    // clientes já lidos aqui. Uma falha não derruba a leitura dos títulos: a
    // tela mostra a dela.
    if (opcoes.gravar && (await isModuleEnabled(tenantId, MODULO_CONTRATOS_OMIE))) {
      const r = await lerContratosDoOmie(tenantId, companyId, "madrugada", { clientes: doOmieContrapartes });
      if (r.ok) somar("contratos_lidos", r.contratos);
      else somar("contratos_com_erro");
    }

    // ─── contas fora do caixa: cartão, adiantamento e afins (30/10/2026) ───
    // A baixa que o Omie fez por uma delas não é dinheiro andando. Ligadas
    // aqui, ela sai do fluxo de caixa do Connect (a passada do fim da leitura,
    // `baixasNasContasForaDoCaixa`); a DRE não muda. O adiantamento vai na
    // conta única do lado (uma de fornecedores, uma de clientes por empresa).
    const contasForaDoOmie = lerContasForaDoCaixa(itensDasContas);
    const foraDoConnect = await prisma.bankAccount.findMany({
      where: { tenantId, companyId, type: { in: [...TIPOS_FORA_DO_CAIXA] } },
      select: { id: true, type: true, bankCode: true, accountDigits: true, omieAccountId: true, omieAccountLabel: true, cardLimit: true },
    });
    /** A conta do Omie (`nCodCC`) fora do caixa → a do Connect ligada a ela. */
    const foraLigadas = new Map<string, string>();
    for (const o of contasForaDoOmie) {
      if (!o.tipo) {
        somar("contas_fora_sem_lado");
        continue;
      }
      const limite = o.limiteCentavos === null ? null : (o.limiteCentavos / 100).toFixed(2);
      const ja = foraDoConnect.find((c) => c.omieAccountId === o.id);
      if (ja) {
        foraLigadas.set(o.id, ja.id);
        somar("contas_fora_ligadas");
        if (opcoes.gravar && (ja.omieAccountLabel !== o.rotulo || (ja.cardLimit?.toFixed(2) ?? null) !== limite)) {
          await prisma.bankAccount.update({ where: { id: ja.id }, data: { omieAccountLabel: o.rotulo, cardLimit: limite } });
        }
        continue;
      }
      if (o.inativa) continue;
      if (ehContaDeAdiantamento(o.tipo)) {
        const ident = CONTA_DE_ADIANTAMENTO[o.tipo];
        const existente = foraDoConnect.find((c) => c.type === o.tipo && c.bankCode === BANCO_DO_ADIANTAMENTO && c.accountDigits === ident.digitos);
        // A conta do lado já está ligada a outro adiantamento do Omie: a
        // segunda não tem onde entrar sem misturar os saldos.
        if (existente?.omieAccountId) {
          somar("contas_fora_sem_par");
          continue;
        }
        somar(existente ? "contas_fora_ligadas" : "contas_fora_criadas");
        if (!opcoes.gravar) continue;
        const conta = existente
          ? await prisma.bankAccount.update({ where: { id: existente.id }, data: { omieAccountId: o.id, omieAccountLabel: o.rotulo }, select: { id: true } })
          : await prisma.bankAccount.create({
              data: { tenantId, companyId, nickname: ident.apelido, bankCode: BANCO_DO_ADIANTAMENTO, accountNumber: ident.numero, accountDigits: ident.digitos, type: o.tipo, omieAccountId: o.id, omieAccountLabel: o.rotulo },
              select: { id: true },
            });
        foraLigadas.set(o.id, conta.id);
        continue;
      }
      somar("contas_fora_criadas");
      if (!opcoes.gravar) continue;
      try {
        const criada = await prisma.bankAccount.create({
          data: {
            tenantId,
            companyId,
            nickname: o.rotulo.slice(0, 80),
            // Sem banco nem número de verdade, como o adiantamento: o código
            // 000 e o id do Omie, que o unique de banco e número separa. No
            // cartão, "do Omie" pede os quatro números na primeira edição.
            bankCode: BANCO_DO_ADIANTAMENTO,
            accountNumber: "do Omie",
            accountDigits: `omie${o.id}`.slice(0, 30),
            type: o.tipo,
            omieAccountId: o.id,
            omieAccountLabel: o.rotulo,
            cardLimit: limite,
          },
          select: { id: true },
        });
        foraLigadas.set(o.id, criada.id);
      } catch (err) {
        if (!isPrismaUniqueError(err)) throw err;
      }
    }

    // A conta do Omie (`nCodCC`) → a conta do Connect ligada a ela, já com as
    // ligações e as contas criadas acima: é a conta corrente prevista do título
    // (20/10). Na prévia nada foi ligado nem criado; vale o que seria, para o resumo.
    const contaDoConnect = new Map<string, string>();
    if (opcoes.gravar) {
      const ligadasAgora = await prisma.bankAccount.findMany({
        where: { tenantId, companyId, omieAccountId: { not: null } },
        select: { id: true, omieAccountId: true },
      });
      for (const c of ligadasAgora) contaDoConnect.set(c.omieAccountId!, c.id);
      // As fora do caixa também: o título comprado no cartão tem o cartão
      // como conta prevista, como no Omie.
      for (const [omieId, connectId] of foraLigadas) contaDoConnect.set(omieId, connectId);
    } else {
      for (const c of contasDoConnect) if (c.omieAccountId) contaDoConnect.set(c.omieAccountId, c.id);
      for (const [id, omie] of ligadas) if (!contaDoConnect.has(omie.id)) contaDoConnect.set(omie.id, id);
      for (const id of aCriar) contaDoConnect.set(id, `previa:${id}`);
    }
    /** A conta corrente prevista: a do Connect ligada à do Omie; sem par, nenhuma. */
    function contaPrevista(contaDoOmie: string | null): string | null {
      const id = contaDoOmie ? contaDoConnect.get(contaDoOmie) : undefined;
      return id && !id.startsWith("previa:") ? id : null;
    }

    /**
     * A baixa espelhada do Omie leva a conta fora do caixa por onde o Omie a
     * fez (30/10/2026). O espelho grava a baixa sem conta — e sem conta é
     * caixa —, então a compra no cartão ou o uso do adiantamento entrava no
     * fluxo de caixa como dinheiro saindo. A conta da baixa é a que o próprio
     * Omie informa (`omieAccountId` da conta, gravado na leitura das linhas):
     * de uma vez para todas as baixas, e não só as do título que mudou. Se o
     * Omie passou a baixa para um banco, ela volta a ficar sem conta. Só mexe
     * na baixa do Omie (`origin` OMIE): a feita no Connect tem a conta dela.
     */
    async function baixasNasContasForaDoCaixa(ligadas: Map<string, string>): Promise<number> {
      let mexidas = 0;
      for (const [omieId, contaId] of ligadas) {
        const entrou = await prisma.financeEntryPayment.updateMany({
          where: { tenantId, companyId, origin: "OMIE", bankAccountId: null, entry: { omieAccountId: omieId } },
          data: { bankAccountId: contaId },
        });
        const saiu = await prisma.financeEntryPayment.updateMany({
          where: { tenantId, companyId, origin: "OMIE", bankAccountId: contaId, NOT: { entry: { omieAccountId: omieId } } },
          data: { bankAccountId: null },
        });
        mexidas += entrou.count + saiu.count;
      }
      return mexidas;
    }

    // Contraparte dos lançamentos de conta que não têm cliente/fornecedor no Omie.
    const contrapartesPorNome = new Map<string, string>();
    async function contraparteChamada(nome: string): Promise<string> {
      const ja = contrapartesPorNome.get(nome) ?? porNomeDeContraparte.get(nome.toLowerCase());
      if (ja) return ja;
      const criada = await prisma.financeCounterparty.create({ data: { tenantId, companyId, name: nome }, select: { id: true } });
      contrapartesPorNome.set(nome, criada.id);
      porNomeDeContraparte.set(nome.toLowerCase(), criada.id);
      return criada.id;
    }

    const inicio = opcoes.gravar ? lerCursor(progresso?.cursor) : { fase: "t" as Fase, pagina: 1 };
    let fase = inicio.fase;
    let pagina = inicio.pagina;
    let proxima: string | null = null;
    let leuContas = false;
    // Na prévia, uma página de cada fase — é amostra, não carga.
    const maxPaginas = opcoes.gravar ? MAX_PAGINAS : 2;
    for (let volta = 0; volta < maxPaginas; volta++) {
      if (fase === "c") {
        leuContas = true;
        const fim = await lerPaginaDeConta(pagina);
        if (fim || !opcoes.gravar) {
          proxima = null;
          break;
        }
        pagina++;
        proxima = `c:${pagina}`;
        continue;
      }

      // ─── títulos ─────────────────────────────────────────────────────────
      const corpo = await chamarOmie(cred, "financas/mf", "ListarMovimentos", {
        nPagina: pagina,
        nRegPorPagina: POR_PAGINA,
        dDtVencDe: janelaDesde(agora),
        // Sem ele, o movimento vem sem as listas do rateio (20/10).
        cExibirDepartamentos: "S",
      });
      const { itens, totalDePaginas } = paginaDeMovimentos(corpo);
      cont.paginas++;
      cont.lidos += itens.length;

      const titulos: TituloDoOmie[] = [];
      // O boleto dos títulos a receber (08/12/2026, FUN-1263): o `cNumBoleto`
      // do movimento, quando o campo vem.
      const boletosDaPagina: BoletoLidoDoOmie[] = [];
      for (const item of itens) {
        const r = mapearMovimento(item);
        if ("fora" in r) somar(`fora_${r.fora}`);
        else {
          titulos.push(r);
          const b = r.kind === "RECEBER" ? boletoNoMovimento(item) : null;
          if (b?.presente) boletosDaPagina.push({ omieTitleId: r.omieTitleId, numero: b.numero, codigoBarras: b.codigoBarras });
        }
      }
      const jaNoConnect = await prisma.financeEntry.findMany({
        where: { tenantId, companyId, omieTitleId: { in: titulos.map((t) => t.omieTitleId) } },
        select: {
          id: true, omieTitleId: true, status: true, paidAt: true, amount: true, dueDate: true,
          categoryId: true, competence: true, closeReason: true, agreementId: true,
          omieBaixaId: true, omieReconciledAt: true, issueDate: true, documentNumber: true,
          forecastDate: true, bankAccountId: true, costCenterId: true, projectId: true, omieDepartmentId: true,
          omieContractId: true, omieContractNumber: true,
          payments: { select: BAIXA_NO_ESPELHO },
          allocations: { select: { categoryId: true, costCenterId: true, projectId: true, amount: true }, orderBy: { position: "asc" } },
        },
      });
      const atualPorTitulo = new Map(jaNoConnect.map((e) => [e.omieTitleId!, e]));

      for (const t of titulos) {
        if (t.parcial) somar("parciais");
        const atual = atualPorTitulo.get(t.omieTitleId);
        const status = t.situacao === "PAGO" ? "PAGO" : t.situacao === "CANCELADO" ? "CANCELADO" : "CONFERIDO";
        if (!atual && status === "CANCELADO") {
          somar("cancelados_ignorados");
          continue;
        }
        if (atual && (atual.closeReason || atual.agreementId)) {
          somar("preservados");
          continue;
        }
        const categoryId = await categoriaDo(t);
        if (!categoryId) somar("sem_categoria");
        if (t.contaCorrenteId && !contaDoConnect.has(t.contaCorrenteId)) somar("conta_prevista_sem_par");
        // O rateio (20/10): as linhas vêm do Omie, e a conta guarda o resumo
        // delas — a categoria da linha maior, e o centro e o projeto comuns.
        // O projeto do título (08/12/2026): indefinido deixa o do Connect.
        const projetoDoTituloNoConnect = await projetoDoConnect(t);
        const rateio = await rateioDoTitulo(t, atual, projetoDoTituloNoConnect);
        const resumo = rateio.length > 0 ? resumoDoRateio(rateio) : null;
        // Sem rateio e com um departamento só, o centro vem dele (20/10).
        const centroDoTitulo = !resumo && t.departamentoCodigo ? await centroDoDepartamento(t.departamentoCodigo) : undefined;
        if (centroDoTitulo === null) somar("departamento_sem_centro");
        const doCentro: { costCenterId?: string | null; projectId?: string | null } = resumo
          ? { costCenterId: resumo.centroId, projectId: resumo.projetoId }
          : {
              ...(centroDoTitulo !== undefined ? { costCenterId: centroDoTitulo } : {}),
              ...(projetoDoTituloNoConnect !== undefined ? { projectId: projetoDoTituloNoConnect } : {}),
            };
        const dados = {
          status,
          paidAt: t.pagamento,
          amount: t.valor.toFixed(2),
          dueDate: t.vencimento,
          competence: t.competencia,
          categoryId: resumo ? resumo.categoriaId : categoryId && !categoryId.startsWith("previa:") ? categoryId : null,
          // Emissão e número do título (19/10): o Omie manda neles como no resto.
          issueDate: t.emissao,
          documentNumber: t.numeroDocumento,
          // Previsão e conta corrente prevista (20/10), idem — sem elas no
          // Omie, ficam sem aqui também.
          forecastDate: t.previsao,
          bankAccountId: contaPrevista(t.contaCorrenteId),
          // O departamento único (20/10): com ele, o centro trava na edição.
          omieDepartmentId: t.departamentoCodigo,
        } as const;
        // O contrato de serviço do título (08/12/2026, FUN-1262): só quando o
        // campo veio; ausente, o da conta fica como está.
        const doContrato: { omieContractId?: string | null; omieContractNumber?: string | null } =
          t.contratoCodigo === undefined ? {} : { omieContractId: t.contratoCodigo, omieContractNumber: t.contratoNumero ?? null };
        const titulo = await tituloNoEspelho(t);

        if (!atual) {
          somar("novos");
          if (opcoes.gravar) {
            const counterpartyId = await contraparteDo(t);
            await prisma.$transaction(async (tx) => {
              const criado = await tx.financeEntry.create({
                data: { tenantId, companyId, kind: t.kind, counterpartyId, description: t.descricao, omieTitleId: t.omieTitleId, ...dados, ...doCentro, ...doContrato },
                select: { id: true },
              });
              if (rateio.length > 0) await gravarRateio(tx, { tenantId, entryId: criado.id, linhas: rateio });
              await espelharEFechar(tx, criado.id, titulo);
            });
          } else {
            await contraparteDo(t);
          }
          continue;
        }

        // Título que voltou a ficar em aberto (baixa estornada no Omie) perde a
        // baixa que a fase de conta tinha gravado — senão a tela de
        // conciliação o daria como conciliado sem pagamento.
        const estornado = status !== "PAGO" && (atual.omieBaixaId !== null || atual.omieReconciledAt !== null);
        // Paga ou não, e desde quando, sai das baixas (lote C): compara o que o
        // espelho faria, e não o status do Omie com o da conta — a conta paga no
        // Connect e em aberto no Omie seria regravada em toda leitura.
        const valorCentavos = centavosDeDecimal(dados.amount);
        const plano = planoDoEspelho(atual.payments.map(paraOEspelho), titulo);
        if (plano.conflito) somar("baixas_em_conflito");
        // Rateio que o Omie desfez sai daqui também (as linhas vazias).
        const rateioMudou = !mesmasLinhas(atual.allocations, rateio);
        const mudou =
          rateioMudou ||
          (doCentro.costCenterId !== undefined && atual.costCenterId !== doCentro.costCenterId) ||
          (doCentro.projectId !== undefined && atual.projectId !== doCentro.projectId) ||
          atual.omieDepartmentId !== dados.omieDepartmentId ||
          (doContrato.omieContractId !== undefined && atual.omieContractId !== doContrato.omieContractId) ||
          (doContrato.omieContractNumber !== undefined && atual.omieContractNumber !== doContrato.omieContractNumber) ||
          estornado ||
          (atual.status === "CANCELADO") !== (status === "CANCELADO") ||
          planoMexe(plano) ||
          (status !== "CANCELADO" && (atual.status === "PAGO") !== (plano.baixadoCentavos >= valorCentavos)) ||
          atual.amount.toFixed(2) !== dados.amount ||
          atual.dueDate.getTime() !== dados.dueDate.getTime() ||
          atual.competence !== dados.competence ||
          (dados.categoryId !== null && atual.categoryId !== dados.categoryId) ||
          // A primeira leitura depois de 19/10 preenche a emissão e o número das
          // contas que já estavam no Connect.
          (atual.issueDate?.getTime() ?? null) !== (dados.issueDate?.getTime() ?? null) ||
          atual.documentNumber !== dados.documentNumber ||
          // Idem para a previsão e a conta prevista, na primeira depois de 20/10.
          (atual.forecastDate?.getTime() ?? null) !== (dados.forecastDate?.getTime() ?? null) ||
          atual.bankAccountId !== dados.bankAccountId;
        if (!mudou) {
          somar("iguais");
          continue;
        }
        somar("atualizados");
        if (opcoes.gravar) {
          await prisma.$transaction(async (tx) => {
            await tx.financeEntry.update({
              where: { id: atual.id },
              // Categoria só troca quando o Omie tem uma: a classificada no
              // Connect não some porque o Omie não a informou.
              data: {
                ...dados,
                categoryId: dados.categoryId ?? atual.categoryId,
                ...doCentro,
                ...doContrato,
                ...(estornado ?{ omieBaixaId: null, omiePaidAmount: null, omieReconciledAt: null } : {}),
              },
            });
            if (rateioMudou) await gravarRateio(tx, { tenantId, entryId: atual.id, linhas: rateio });
            await espelharEFechar(tx, atual.id, titulo);
          });
        }
      }

      // Depois das contas da página (as novas já existem). Falhar aqui não
      // para a leitura: o boleto fica para a próxima.
      if (opcoes.gravar && boletosDaPagina.length > 0) {
        try {
          somar("boletos", await espelharBoletosLidos(tenantId, companyId, boletosDaPagina));
        } catch (err) {
          somar("boletos_falhou");
          console.error("[omie] boletos da leitura", err);
        }
      }

      if (pagina >= totalDePaginas || itens.length === 0 || !opcoes.gravar) {
        fase = "c";
        pagina = 1;
      } else {
        pagina++;
      }
      proxima = `${fase}:${pagina}`;
    }

    if (opcoes.gravar && leuContas) {
      somar("baixas_fora_do_caixa", await baixasNasContasForaDoCaixa(foraLigadas));
      somar("extrato_conciliado_pelo_omie", await conciliarEmpresaPeloOmie(tenantId, companyId));
    }
    return { cont, proxima };

    /**
     * O título como o espelho das baixas o lê. Na parcial, as baixas de lá uma a
     * uma — só quando gravando, e só se a soma fechar com o pago do título.
     */
    async function tituloNoEspelho(t: TituloDoOmie): Promise<TituloNoEspelho> {
      const base = { pagoCentavos: t.pagoCentavos, paidAtMs: t.ultimoPagamento?.getTime() ?? null };
      if (!t.parcial || t.pagoCentavos === 0) return base;
      if (!t.ultimoPagamento) {
        somar("parciais_sem_data");
        return { pagoCentavos: 0, paidAtMs: null };
      }
      if (!opcoes.gravar) return base;
      let baixas: ReturnType<typeof mapearBaixasDoTitulo> = null;
      try {
        const corpo = await chamarOmie(cred, "financas/mf", "ListarMovimentos", {
          nPagina: 1,
          nRegPorPagina: 50,
          cTpLancamento: "BX",
          nCodTitulo: Number(t.omieTitleId),
        });
        baixas = mapearBaixasDoTitulo(corpo, t.omieTitleId);
      } catch {
        // Leitura das baixas que falhou não derruba o título: o pago vai numa
        // baixa só, e a próxima leitura tenta de novo.
        baixas = null;
      }
      const fecha = baixas !== null && baixas.length > 0 && baixas.reduce((s, b) => s + b.principalCentavos, 0) === t.pagoCentavos;
      if (!fecha) {
        somar("parciais_numa_baixa");
        return base;
      }
      return { ...base, baixas: baixas!.map((b) => ({ chave: b.chave, principalCentavos: b.principalCentavos, paidAtMs: b.paidAt.getTime() })) };
    }

    /** Uma página das linhas de conta corrente. Devolve `true` na última. */
    async function lerPaginaDeConta(n: number): Promise<boolean> {
      const corpo = await chamarOmie(cred, "financas/mf", "ListarMovimentos", {
        nPagina: n,
        nRegPorPagina: POR_PAGINA,
        dDtPagtoDe: janelaDaConta(agora),
        cTpLancamento: "CC",
      });
      const { itens, totalDePaginas } = paginaDeMovimentos(corpo);
      cont.paginas++;
      somar("linhas_de_conta", itens.length);

      const baixas: BaixaDoOmie[] = [];
      const avulsos: LancamentoDeContaDoOmie[] = [];
      for (const item of itens) {
        const r = mapearLinhaDeConta(item);
        if ("fora" in r) somar(`conta_fora_${r.fora}`);
        else if (r.tipo === "baixa") baixas.push(r);
        else avulsos.push(r);
      }

      // ─── baixas ──────────────────────────────────────────────────────────
      const porTitulo = juntarBaixas(baixas);
      const lancamentos = await prisma.financeEntry.findMany({
        where: { tenantId, companyId, omieTitleId: { in: porTitulo.map((b) => b.omieTitleId) } },
        select: { id: true, omieTitleId: true, omieAccountId: true, omieBaixaId: true, omiePaidAmount: true, omieReconciledAt: true },
      });
      const porId = new Map(lancamentos.map((l) => [l.omieTitleId!, l]));
      for (const b of porTitulo) {
        const l = porId.get(b.omieTitleId);
        if (!l) {
          // Título fora da janela (vencido antes dela) ou ainda não lido.
          somar("baixas_sem_titulo_no_connect");
          continue;
        }
        somar(b.conciliadoEm ? "baixas_conciliadas" : "baixas_nao_conciliadas");
        const mudou =
          l.omieAccountId !== b.contaId ||
          l.omieBaixaId !== b.baixaId ||
          (l.omiePaidAmount?.toFixed(2) ?? null) !== b.valor.toFixed(2) ||
          (l.omieReconciledAt?.getTime() ?? null) !== (b.conciliadoEm?.getTime() ?? null);
        if (!mudou) continue;
        somar("baixas_atualizadas");
        if (opcoes.gravar) {
          await prisma.financeEntry.update({
            where: { id: l.id },
            data: {
              omieAccountId: b.contaId,
              omieBaixaId: b.baixaId,
              omiePaidAmount: b.valor.toFixed(2),
              omieReconciledAt: b.conciliadoEm,
            },
          });
        }
      }

      // ─── lançamentos de conta sem título ─────────────────────────────────
      const jaLancados = await prisma.financeEntry.findMany({
        where: { tenantId, companyId, omieMovementId: { in: avulsos.map((t) => t.movimentoId) } },
        select: {
          id: true, omieMovementId: true, paidAt: true, amount: true, competence: true,
          categoryId: true, omieAccountId: true, omieReconciledAt: true, bankAccountId: true,
        },
      });
      const porMovimento = new Map(jaLancados.map((e) => [e.omieMovementId!, e]));
      for (const t of avulsos) {
        const categoryId = await categoriaDo(t);
        const dados = {
          status: "PAGO",
          paidAt: t.pagamento,
          dueDate: t.pagamento,
          amount: t.valor.toFixed(2),
          competence: t.competencia,
          categoryId: categoryId && !categoryId.startsWith("previa:") ? categoryId : null,
          omieAccountId: t.contaId,
          omiePaidAmount: t.valor.toFixed(2),
          omieReconciledAt: t.conciliadoEm,
          // A conta prevista é a conta em que o movimento passou: a edição a
          // trava como a do título (20/10), e a leitura a mantém.
          bankAccountId: contaPrevista(t.contaId),
        } as const;
        const atual = porMovimento.get(t.movimentoId);
        if (!atual) {
          somar(t.transferencia ? "transferencias_novas" : "lancamentos_de_conta_novos");
          if (opcoes.gravar) {
            const counterpartyId = t.transferencia
              ? await contraparteChamada(NOME_DA_TRANSFERENCIA)
              : t.contraparteCodigo || t.contraparteDocumento
                ? await contraparteDo(t)
                : await contraparteChamada(NOME_DO_LANCAMENTO_DE_CONTA);
            await prisma.$transaction(async (tx) => {
              const criado = await tx.financeEntry.create({
                data: {
                  tenantId,
                  companyId,
                  kind: t.kind,
                  counterpartyId,
                  description: `${t.transferencia ? NOME_DA_TRANSFERENCIA : NOME_DO_LANCAMENTO_DE_CONTA} (Omie)`,
                  omieMovementId: t.movimentoId,
                  ...dados,
                },
                select: { id: true },
              });
              // Movimento de conta é sempre dinheiro que andou: nasce com a baixa.
              await espelharEFechar(tx, criado.id, { pagoCentavos: centavosDeDecimal(dados.amount), paidAtMs: dados.paidAt.getTime() });
            });
          }
          continue;
        }
        const mudou =
          (atual.paidAt?.getTime() ?? null) !== t.pagamento.getTime() ||
          atual.amount.toFixed(2) !== dados.amount ||
          atual.competence !== dados.competence ||
          atual.omieAccountId !== dados.omieAccountId ||
          atual.bankAccountId !== dados.bankAccountId ||
          (atual.omieReconciledAt?.getTime() ?? null) !== (t.conciliadoEm?.getTime() ?? null) ||
          (dados.categoryId !== null && atual.categoryId !== dados.categoryId);
        if (!mudou) continue;
        somar("lancamentos_de_conta_atualizados");
        if (opcoes.gravar) {
          await prisma.$transaction(async (tx) => {
            await tx.financeEntry.update({
              where: { id: atual.id },
              data: { ...dados, categoryId: dados.categoryId ?? atual.categoryId },
            });
            await espelharEFechar(tx, atual.id, { pagoCentavos: centavosDeDecimal(dados.amount), paidAtMs: dados.paidAt.getTime() });
          });
        }
      }

      return n >= totalDePaginas || itens.length === 0;
    }
  };

  emAndamento.add(chave);
  try {
    if (!opcoes.gravar || !progresso) {
      const { cont } = await ler();
      return { companyId, ok: true, gravou: false, counters: cont };
    }
    const counters = await executar({ tenantId, integrationId: progresso.id, trigger }, async () => {
      const { cont, proxima } = await ler();
      return { resultado: cont, counters: cont, cursor: proxima };
    });
    return { companyId, ok: true, gravou: true, counters };
  } catch (err) {
    return { companyId, ok: false, erro: err instanceof Error ? err.message : "Falha ao ler as contas do Omie." };
  } finally {
    emAndamento.delete(chave);
  }
}

/**
 * As empresas que já importaram as contas uma vez (têm a linha de progresso) —
 * só essas o cron atualiza, e no máximo a cada 6 horas (ou de novo logo, se a
 * leitura anterior parou no meio). A primeira importação é sempre de uma
 * pessoa, depois da prévia.
 */
export async function sincronizarTodoOFinanceiroOmie(agora = new Date()): Promise<ResumoDoFinanceiro[]> {
  // A cada 6 horas por empresa: a leitura relê a janela inteira, e o cron das
  // notas roda a cada 30 minutos.
  const antesDe = new Date(agora.getTime() - 6 * 60 * 60 * 1000);
  const linhas = await getPrisma().tenantIntegration.findMany({
    where: {
      integrationCode: "omie",
      enabled: true,
      instanceKey: { startsWith: PREFIXO_DO_FINANCEIRO },
      OR: [{ lastRunAt: null }, { lastRunAt: { lt: antesDe } }, { cursor: { not: null } }],
    },
    select: { tenantId: true, instanceKey: true },
    orderBy: { lastRunAt: "asc" },
  });
  const resumos: ResumoDoFinanceiro[] = [];
  for (const l of linhas) {
    resumos.push(
      await sincronizarFinanceiroDaEmpresa(l.tenantId, l.instanceKey.slice(PREFIXO_DO_FINANCEIRO.length), "CRON", { gravar: true })
    );
  }
  return resumos;
}
