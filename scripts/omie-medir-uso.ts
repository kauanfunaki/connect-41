// Medição do uso do Omie pela carteira do BPO — SÓ LEITURA (Fase 0 do plano do BPO, 03/12/2026;
// contratos, projeto, baixas, bancos e boletos em 08/12/2026, MEL-1150).
//
// ── Como rodar (da pasta do connect-41, no PowerShell) ──────────────────────
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/omie-medir-uso.ts --saida .local/medicao-omie
//
//   --saida <pasta>   grava na pasta o relatório em texto (.txt), uma linha por
//                     conta (.csv, separador ";", abre no Excel) e tudo em .json.
//                     A pasta tem de ficar FORA do repositório ou dentro de
//                     .local/ (que o git ignora); o script recusa outro lugar.
//                     Sem --saida, o relatório só sai na tela.
//   --empresa <id>    mede uma empresa só (mesmo com a conta desligada) — bom
//                     para conferir antes de rodar a carteira inteira.
//   --json <arquivo>  grava só o JSON (o mesmo da --saida), com a mesma regra
//                     de lugar.
//
// Sem --empresa, mede todas as empresas com a conta do Omie LIGADA no Connect.
// Tempo: as chamadas vão uma por vez, com 0,35 s entre uma e outra. Uma conta
// leva de 15 a 40 chamadas (~20–60 s); se a listagem de OS vier sem os blocos,
// mais um ConsultarOS por OS (até 100, ~1 min a mais). A tela mostra o
// andamento ("medindo 3 de 40") e o tempo de cada conta.
//
// ── Por que isto existe ─────────────────────────────────────────────────────
//
// Antes de decidir o que o Connect leva do Omie para o BPO, a pergunta é o que
// a carteira usa de verdade. Por conta do Omie, o script responde:
//
//   B1  NFS-e — nas últimas ~100 OS (ListarOS, a mais nova primeiro), em
//       quantas aparece preenchido cada campo do IncluirOS que o Connect hoje
//       não manda (src/lib/integracoes/omie/emissao.ts, parametrosDoIncluirOS),
//       e quantas têm o dDataRps em mês diferente do faturamento.
//   B2  NF-e de produto — total de pedidos de venda (e as etapas dos mais
//       recentes) e de NF-e de saída emitidas nos últimos 90 dias.
//   B3  Compras e estoque — total de pedidos de compra, de recebimentos de
//       NF-e e de produtos na posição de estoque (e quantos com saldo).
//   B4  Produção — total de ordens de produção e de estruturas de produto.
//   B5  Contratos de serviço — total, por situação, ativos, frequência e dia
//       de faturamento dos ativos, quantos enviam boleto e têm projeto.
//   B6  Títulos com vencimento nos últimos 90 dias (amostra de até 500):
//       quantos vêm de contrato, quantos têm projeto, quantos a receber têm
//       número de boleto, tipo de documento e origem. E as baixas dos últimos
//       90 dias (amostra de até 300): quantas, quantas conciliadas, origem.
//   B7  Bancos e boletos — as contas correntes por banco, quais fazem cobrança
//       / emitem boleto / têm espécie CNAB, e, nas contas a receber emitidas
//       nos últimos 90 dias (amostra de até 500), quantas têm boleto gerado e
//       por qual banco.
//
// A contagem é feita pelas funções puras de
// src/lib/integracoes/omie/medicaoDeUso.ts (com testes).
//
// ── O que ele NÃO faz ───────────────────────────────────────────────────────
//
// Não cria, não altera, não fatura, não cancela: só os métodos de leitura de
// `SO_LEITURA` abaixo, e o script se recusa a chamar qualquer outro. Não grava
// no banco do Connect (só lê a conta da empresa). Não imprime dado de cliente:
// nem o nome da empresa (sai o id do Connect e a letra da conta), nem CNPJ,
// valor, descrição, agência ou número de conta — só contagens, percentuais,
// nomes de campo e códigos (de etapa, situação, tipo de documento, origem e o
// número público do banco). As chaves do Omie nunca aparecem.
//
// Uma chamada por vez, pela fila do Omie (`chamarOmieNaFila`), com um intervalo
// mínimo entre elas. Se o Omie pedir pausa curta (429 ou consulta repetida),
// o script espera e tenta aquela chamada mais uma vez; se bloquear a chave
// (425 / "consumo indevido"), para de chamar aquela conta — erro seguido
// aumenta o bloqueio — e segue para a próxima. Empresas com a mesma App Key
// são medidas uma vez só (a conta é a mesma).

import { mkdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { getPrisma } from "@/lib/prisma";
import { lerConfig } from "@/lib/integracoes/data";
import { ErroDoOmie, type CredencialOmie } from "@/lib/integracoes/omie/cliente";
import { PREFIXO_DA_EMPRESA } from "@/lib/integracoes/omie/contas";
import { dataDoOmie } from "@/lib/integracoes/omie/emissao";
import { chamarOmieNaFila, idDaConta, pausaAte, pausaPedidaPeloOmie } from "@/lib/integracoes/omie/fila";
import {
  bancoPorConta,
  codigosParaConsultar,
  contarPorEtapa,
  csvDaCarteira,
  ehListaVazia,
  estoqueDaPagina,
  etapasDosPedidos,
  janelaDeDias,
  juntarOS,
  medirBaixas,
  medirContasAReceber,
  medirContasCorrentes,
  medirContratos,
  medirOS,
  medirTitulos,
  notasDeSaidaDesde,
  paginaDaListagem,
  paginaDeOS,
  resultadoVazio,
  resumoDaCarteira,
  resumoEmTexto,
  semDados,
  tabelaDaEmpresa,
  totalDaListagem,
  trazOsBlocos,
  type ResultadoDaEmpresa,
} from "@/lib/integracoes/omie/medicaoDeUso";

/** Os únicos métodos que o script chama, cada um no seu módulo. Todos de leitura. */
const SO_LEITURA: Record<string, string> = {
  ListarOS: "servicos/os",
  ConsultarOS: "servicos/os",
  ListarPedidos: "produtos/pedido",
  ListarNF: "produtos/nfconsultar",
  PesquisarPedCompra: "produtos/pedidocompra",
  ListarRecebimentos: "produtos/recebimentonfe",
  ListarPosEstoque: "estoque/consulta",
  ListarOrdemProducao: "produtos/op",
  ListarEstruturas: "geral/malha",
  ListarContratos: "servicos/contrato",
  ListarMovimentos: "financas/mf",
  ListarContasReceber: "financas/contareceber",
  ListarContasCorrentes: "geral/contacorrente",
};

/** As últimas ~100 OS: duas páginas de 50. */
const OS_A_MEDIR = 100;
const OS_POR_PAGINA = 50;
/** Pedidos de venda lidos para a distribuição por etapa: até 3 páginas de 100 (o máximo do Omie). */
const PAGINAS_DE_PEDIDOS = 3;
const DIAS_DE_NFE = 90;
/** Janela dos títulos, das baixas e das contas a receber. */
const DIAS_DO_FINANCEIRO = 90;
/** Amostras: páginas × registros. O total vem do Omie; a amostra dá as frações. */
const CONTRATOS = { paginas: 10, porPagina: 50 };
const TITULOS = { paginas: 5, porPagina: 100 };
const BAIXAS = { paginas: 3, porPagina: 100 };
const CONTAS_A_RECEBER = { paginas: 5, porPagina: 100 };
const CONTAS_CORRENTES = { paginas: 10, porPagina: 100 };

/** Intervalo mínimo entre duas chamadas — bem abaixo do limite do Omie por método. */
const INTERVALO_MS = 350;
/** Pausa que vale esperar para tentar de novo (429, consulta repetida); a de 30 min, não. */
const PAUSA_QUE_SE_ESPERA_MS = 2.5 * 60_000;

function argumento(nome: string): string | undefined {
  const i = process.argv.indexOf(nome);
  if (i >= 0) return process.argv[i + 1];
  return process.argv.find((a) => a.startsWith(`${nome}=`))?.split("=")[1];
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
let ultimaChamada = 0;

type Leitura = { ok: true; corpo: unknown } | { ok: true; vazia: true } | { ok: false; erro: string };

/** A conta parou: o Omie bloqueou a chave (insistir aumenta o bloqueio). */
const contasBloqueadas = new Set<string>();

/**
 * Chama um método de leitura. Lista vazia ("Não existem registros…") volta
 * como `vazia`; outro erro, com a mensagem sem dados — nunca derruba a medição.
 */
async function ler(cred: CredencialOmie, call: string, param: Record<string, unknown>): Promise<Leitura> {
  const modulo = SO_LEITURA[call];
  if (!modulo) throw new Error(`A medição só lê: ${call} não está na lista.`);
  const conta = idDaConta(cred);
  for (let tentativa = 1; ; tentativa++) {
    if (contasBloqueadas.has(conta)) return { ok: false, erro: "não chamado: o Omie bloqueou a chave desta conta durante a medição" };
    const falta = ultimaChamada + INTERVALO_MS - Date.now();
    if (falta > 0) await esperar(falta);
    ultimaChamada = Date.now();
    try {
      return { ok: true, corpo: await chamarOmieNaFila(cred, modulo, call, param) };
    } catch (err) {
      if (ehListaVazia(err)) return { ok: true, vazia: true };
      const erro = semDados(err instanceof Error ? err.message : String(err));
      const pausa = pausaPedidaPeloOmie(err);
      const ate = pausaAte(cred, call);
      const bloqueio = (err instanceof ErroDoOmie && err.http === 425) || (pausa !== null && pausa > PAUSA_QUE_SE_ESPERA_MS) || (ate !== null && ate - Date.now() > PAUSA_QUE_SE_ESPERA_MS);
      if (bloqueio) {
        contasBloqueadas.add(conta);
        console.log(`   ! O Omie bloqueou a chave em ${call}; esta conta para aqui, e a medição segue para a próxima.`);
        return { ok: false, erro };
      }
      if (ate !== null && tentativa === 1) {
        const ms = ate - Date.now() + 2_000;
        console.log(`   … o Omie pediu pausa em ${call}; esperando ${Math.ceil(ms / 1000)} s para tentar de novo.`);
        await esperar(ms);
        continue;
      }
      return { ok: false, erro };
    }
  }
}

/**
 * Lê até `maxPaginas` páginas de uma listagem. Lista vazia na 1ª página dá
 * zero; erro na 1ª, `null` (o motivo vai em `erros[chave]`); erro depois,
 * fica o que foi lido.
 */
async function lerPaginas(
  cred: CredencialOmie,
  r: ResultadoDaEmpresa,
  chave: string,
  call: string,
  param: (pagina: number) => Record<string, unknown>,
  maxPaginas: number,
  forma: { lista: string; paginas: string[]; total: string[] }
): Promise<{ itens: unknown[]; total: number | null } | null> {
  const itens: unknown[] = [];
  let total: number | null = null;
  for (let pagina = 1; pagina <= maxPaginas; pagina++) {
    const l = await ler(cred, call, param(pagina));
    if (!l.ok) {
      r.erros[chave] = l.erro;
      return pagina === 1 ? null : { itens, total };
    }
    if ("vazia" in l) return { itens, total: pagina === 1 ? 0 : total };
    const p = paginaDaListagem(l.corpo, forma.lista, forma.paginas, forma.total);
    if (pagina === 1) total = p.total;
    itens.push(...p.itens);
    if (pagina >= p.totalDePaginas || p.itens.length === 0) break;
  }
  return { itens, total };
}

async function medirConta(cred: CredencialOmie, r: ResultadoDaEmpresa): Promise<void> {
  const agora = new Date();
  const anotar = (call: string, l: Leitura) => {
    if (!l.ok) r.erros[call] = l.erro;
  };

  // B1 · NFS-e: as últimas OS, a mais nova primeiro.
  const paginas: Record<string, unknown>[][] = [];
  let falhou = false;
  for (let pagina = 1; pagina <= OS_A_MEDIR / OS_POR_PAGINA; pagina++) {
    const l = await ler(cred, "ListarOS", { pagina, registros_por_pagina: OS_POR_PAGINA, apenas_importado_api: "N", ordem_decrescente: "S" });
    anotar("ListarOS", l);
    if (!l.ok) {
      falhou = pagina === 1;
      break;
    }
    if ("vazia" in l) break;
    const p = paginaDeOS(l.corpo);
    paginas.push(p.oss);
    if (pagina >= p.totalDePaginas) break;
  }
  if (!falhou) {
    const oss = juntarOS(paginas, OS_A_MEDIR);
    if (trazOsBlocos(oss)) {
      r.nfse = medirOS(oss, "ListarOS");
    } else {
      // A listagem veio sem os blocos: um ConsultarOS por OS.
      const consultadas: unknown[] = [];
      for (const nCodOS of codigosParaConsultar(oss)) {
        const l = await ler(cred, "ConsultarOS", { nCodOS });
        anotar("ConsultarOS", l);
        if (l.ok && "corpo" in l) consultadas.push(l.corpo);
      }
      r.nfse = medirOS(consultadas, "ConsultarOS");
    }
  }

  // B2 · Pedidos de venda: o total e as etapas dos mais recentes.
  const etapas: string[] = [];
  for (let pagina = 1; pagina <= PAGINAS_DE_PEDIDOS; pagina++) {
    const l = await ler(cred, "ListarPedidos", { pagina, registros_por_pagina: 100, apenas_importado_api: "N", ordem_descrescente: "S" });
    anotar("ListarPedidos", l);
    if (!l.ok) break;
    if ("vazia" in l) {
      if (pagina === 1) r.pedidosDeVenda.total = 0;
      break;
    }
    if (pagina === 1) r.pedidosDeVenda.total = totalDaListagem(l.corpo, ["total_de_registros"], "pedido_venda_produto").total;
    etapas.push(...etapasDosPedidos(l.corpo));
    const totalDePaginas = Number((l.corpo as Record<string, unknown> | null)?.total_de_paginas ?? 1);
    if (!Number.isFinite(totalDePaginas) || pagina >= totalDePaginas) break;
  }
  r.pedidosDeVenda.lidos = etapas.length;
  r.pedidosDeVenda.porEtapa = contarPorEtapa(etapas);

  // B2 · NF-e de saída dos últimos 90 dias: pelo filtro de emissão; se o Omie
  // recusar o filtro, a 1ª página sem ele (piso).
  const janela = janelaDeDias(agora, DIAS_DE_NFE);
  const nf = await ler(cred, "ListarNF", {
    pagina: 1,
    registros_por_pagina: 20,
    apenas_importado_api: "N",
    dEmiInicial: janela.de,
    dEmiFinal: janela.ate,
    tpNF: "1",
    cApenasResumo: "S",
  });
  if (nf.ok) {
    r.nfeDeSaida90Dias.total = "vazia" in nf ? 0 : totalDaListagem(nf.corpo, ["total_de_registros"], "nfCadastro").total;
  } else {
    const semFiltro = await ler(cred, "ListarNF", { pagina: 1, registros_por_pagina: 100, apenas_importado_api: "N", ordem_decrescente: "S" });
    if (semFiltro.ok) {
      r.nfeDeSaida90Dias = { total: "vazia" in semFiltro ? 0 : notasDeSaidaDesde(semFiltro.corpo, janela.desde), soPrimeiraPagina: true };
    } else {
      r.erros.ListarNF = `com filtro: ${nf.erro} · sem filtro: ${semFiltro.erro}`;
    }
  }

  // B3 · Compras e estoque: só os totais.
  const compras = await ler(cred, "PesquisarPedCompra", {
    nPagina: 1,
    nRegsPorPagina: 20,
    lApenasImportadoApi: "F",
    lExibirPedidosPendentes: "T",
    lExibirPedidosFaturados: "T",
    lExibirPedidosRecebidos: "T",
    lExibirPedidosCancelados: "T",
    lExibirPedidosEncerrados: "T",
    lExibirPedidosRecParciais: "T",
    lExibirPedidosFatParciais: "T",
  });
  anotar("PesquisarPedCompra", compras);
  if (compras.ok) r.pedidosDeCompra = "vazia" in compras ? 0 : totalDaListagem(compras.corpo, ["nTotalRegistros"], "pedidos_pesquisa").total;

  const recebimentos = await ler(cred, "ListarRecebimentos", { nPagina: 1, nRegistrosPorPagina: 20 });
  anotar("ListarRecebimentos", recebimentos);
  if (recebimentos.ok) r.recebimentosDeNfe = "vazia" in recebimentos ? 0 : totalDaListagem(recebimentos.corpo, ["nTotalRegistros"], "recebimentos").total;

  const estoque = await ler(cred, "ListarPosEstoque", { nPagina: 1, nRegPorPagina: 50, dDataPosicao: dataDoOmie(agora), cExibeTodos: "N" });
  anotar("ListarPosEstoque", estoque);
  if (estoque.ok) r.estoque = "vazia" in estoque ? { total: 0, lidosNaPagina: 0, comSaldoNaPagina: 0 } : estoqueDaPagina(estoque.corpo);

  // B4 · Produção: ordens e estruturas (a "malha" do produto).
  const ops = await ler(cred, "ListarOrdemProducao", { pagina: 1, registros_por_pagina: 20, apenas_importado_api: "N" });
  anotar("ListarOrdemProducao", ops);
  if (ops.ok) r.ordensDeProducao = "vazia" in ops ? 0 : totalDaListagem(ops.corpo, ["total_de_registros"], "cadastros").total;

  const estruturas = await ler(cred, "ListarEstruturas", { nPagina: 1, nRegPorPagina: 20 });
  anotar("ListarEstruturas", estruturas);
  if (estruturas.ok) r.estruturas = "vazia" in estruturas ? 0 : totalDaListagem(estruturas.corpo, ["nTotRegistros"], "produtosEncontrados").total;

  // B5 · Contratos de serviço.
  const contratos = await lerPaginas(
    cred,
    r,
    "ListarContratos",
    "ListarContratos",
    (pagina) => ({ pagina, registros_por_pagina: CONTRATOS.porPagina, apenas_importado_api: "N" }),
    CONTRATOS.paginas,
    { lista: "contratoCadastro", paginas: ["total_de_paginas"], total: ["total_de_registros"] }
  );
  if (contratos) r.contratos = medirContratos(contratos.itens, contratos.total, janelaDeDias(agora, 0).desde);

  // B6 · Títulos com vencimento na janela: contrato, projeto, boleto.
  const fin = janelaDeDias(agora, DIAS_DO_FINANCEIRO);
  const formaMf = { lista: "movimentos", paginas: ["nTotPaginas", "total_de_paginas"], total: ["nTotRegistros", "total_de_registros"] };
  const titulos = await lerPaginas(
    cred,
    r,
    "ListarMovimentos",
    "ListarMovimentos",
    (nPagina) => ({ nPagina, nRegPorPagina: TITULOS.porPagina, dDtVencDe: fin.de, dDtVencAte: fin.ate }),
    TITULOS.paginas,
    formaMf
  );
  if (titulos) r.titulos = medirTitulos(titulos.itens, titulos.total);

  // B6 · Baixas com pagamento na janela.
  const baixas = await lerPaginas(
    cred,
    r,
    "ListarMovimentos BX",
    "ListarMovimentos",
    (nPagina) => ({ nPagina, nRegPorPagina: BAIXAS.porPagina, cTpLancamento: "BX", dDtPagtoDe: fin.de, dDtPagtoAte: fin.ate }),
    BAIXAS.paginas,
    formaMf
  );
  if (baixas) r.baixas = medirBaixas(baixas.itens, baixas.total);

  // B7 · Contas correntes (bancos, cobrança, CNAB).
  const contas = await lerPaginas(
    cred,
    r,
    "ListarContasCorrentes",
    "ListarContasCorrentes",
    (pagina) => ({ pagina, registros_por_pagina: CONTAS_CORRENTES.porPagina }),
    CONTAS_CORRENTES.paginas,
    { lista: "ListarContasCorrentes", paginas: ["total_de_paginas"], total: ["total_de_registros"] }
  );
  if (contas) r.contasCorrentes = medirContasCorrentes(contas.itens);

  // B7 · Contas a receber emitidas na janela: boleto gerado e banco.
  const aReceber = await lerPaginas(
    cred,
    r,
    "ListarContasReceber",
    "ListarContasReceber",
    (pagina) => ({
      pagina,
      registros_por_pagina: CONTAS_A_RECEBER.porPagina,
      apenas_importado_api: "N",
      filtrar_por_emissao_de: fin.de,
      filtrar_por_emissao_ate: fin.ate,
    }),
    CONTAS_A_RECEBER.paginas,
    { lista: "conta_receber_cadastro", paginas: ["total_de_paginas"], total: ["total_de_registros"] }
  );
  if (aReceber) r.contasAReceber = medirContasAReceber(aReceber.itens, aReceber.total, bancoPorConta(contas?.itens ?? []));
}

/** Arquivo de saída: fora do repositório ou dentro de .local/ (ignorado pelo git). */
function conferirDestino(caminho: string): string {
  const absoluto = resolve(caminho);
  const raiz = resolve(__dirname, "..");
  const rel = relative(raiz, absoluto);
  const dentroDoRepo = !rel.startsWith("..") && !isAbsolute(rel);
  if (dentroDoRepo && rel !== ".local" && !rel.startsWith(`.local${sep}`)) {
    throw new Error(`Não gravo o resultado dentro do repositório (${rel || "."}): use uma pasta em .local/ ou fora do connect-41.`);
  }
  return absoluto;
}

async function main() {
  const companyId = argumento("--empresa");
  const arquivoJson = argumento("--json");
  const pastaDeSaida = argumento("--saida");
  // Confere os destinos antes de qualquer chamada ao Omie.
  const destinoJson = arquivoJson ? conferirDestino(arquivoJson) : null;
  const destinoPasta = pastaDeSaida ? conferirDestino(pastaDeSaida) : null;
  const prisma = getPrisma();
  const inicio = Date.now();

  const relatorio: string[] = [];
  const escrever = (texto = "") => {
    console.log(texto);
    relatorio.push(texto);
  };

  const conexoes = await prisma.tenantIntegration.findMany({
    where: {
      integrationCode: "omie",
      instanceKey: companyId ? `${PREFIXO_DA_EMPRESA}${companyId}` : { startsWith: PREFIXO_DA_EMPRESA },
    },
    select: { instanceKey: true, enabled: true, configEnc: true },
    orderBy: { instanceKey: "asc" },
  });
  if (companyId && conexoes.length === 0) throw new Error("Esta empresa não tem conta do Omie cadastrada.");

  escrever(`Medição do uso do Omie — só leitura (${new Date().toISOString()})\n`);

  // Uma medição por App Key; a mesma letra para a mesma conta.
  const letras = new Map<string, string>();
  const porConta = new Map<string, { cred: CredencialOmie; resultado: ResultadoDaEmpresa }>();
  const ignoradas: string[] = [];
  for (const c of conexoes) {
    const id = c.instanceKey.slice(PREFIXO_DA_EMPRESA.length);
    const config = lerConfig(c.configEnc);
    if (!config.appKey || !config.appSecret) {
      ignoradas.push(`${id} (sem App Key ou App Secret)`);
      continue;
    }
    // Sem --empresa, só as contas ligadas: a desligada pode ter chave vencida, e erro seguido bloqueia a chave.
    if (!companyId && !c.enabled) {
      ignoradas.push(`${id} (conta DESLIGADA no Connect)`);
      continue;
    }
    const conta = idDaConta({ appKey: config.appKey });
    if (!letras.has(conta)) letras.set(conta, letras.size < 26 ? String.fromCharCode(65 + letras.size) : `#${letras.size + 1}`);
    const existente = porConta.get(conta);
    if (existente) {
      existente.resultado.mesmaContaQue.push(id);
      continue;
    }
    porConta.set(conta, { cred: { appKey: config.appKey, appSecret: config.appSecret }, resultado: resultadoVazio(id, letras.get(conta)!, c.enabled) });
  }

  const resultados: ResultadoDaEmpresa[] = [];
  let n = 0;
  for (const { cred, resultado } of porConta.values()) {
    n++;
    const comeco = Date.now();
    console.log(`… medindo ${n} de ${porConta.size}`);
    await medirConta(cred, resultado);
    resultados.push(resultado);
    escrever(`\n${tabelaDaEmpresa(resultado).join("\n")}`);
    console.log(`  (${Math.round((Date.now() - comeco) / 1000)} s)\n`);
    relatorio.push("");
  }

  if (ignoradas.length > 0) escrever(`Fora da medição: ${ignoradas.join("; ")}\n`);
  const resumo = resumoDaCarteira(resultados);
  escrever(resumoEmTexto(resumo).join("\n"));
  escrever(
    "\nObservações:\n" +
      "- O item da OS assume tributação, retenções, alíquota, CST e NBS do cadastro do serviço no Omie —\n" +
      "  campo desses preenchido em toda OS pode vir do cadastro, e não de quem emitiu.\n" +
      "- Títulos, baixas e contas a receber são amostras dos últimos 90 dias (até 500, 300 e 500 por conta):\n" +
      "  o total vem do Omie; as frações, da amostra.\n" +
      "- cnab_esp pode vir preenchida por padrão do Omie; o sinal de cobrança bancária é cobr_sn/bol_sn e o boleto gerado."
  );

  const json = JSON.stringify({ geradoEm: new Date().toISOString(), resultados, resumo, ignoradas }, null, 2);
  if (destinoJson) {
    writeFileSync(destinoJson, json, "utf8");
    escrever(`\nResultado gravado em ${destinoJson}.`);
  }
  const segundos = Math.round((Date.now() - inicio) / 1000);
  escrever(`\nTempo total: ${Math.floor(segundos / 60)} min ${segundos % 60} s.`);
  escrever("Fim da medição. Nada foi criado nem alterado no Omie, e nada foi gravado no Connect.");
  if (destinoPasta) {
    mkdirSync(destinoPasta, { recursive: true });
    const carimbo = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const base = join(destinoPasta, `medicao-omie-${carimbo}`);
    writeFileSync(`${base}.txt`, `${relatorio.join("\n")}\n`, "utf8");
    writeFileSync(`${base}.csv`, csvDaCarteira(resultados), "utf8");
    writeFileSync(`${base}.json`, json, "utf8");
    console.log(`\nGravados: ${base}.txt, .csv e .json`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPrisma().$disconnect();
  });
