// Medição do uso do Omie pela carteira do BPO — SÓ LEITURA (Fase 0 do plano do BPO, 03/12/2026).
//
//   npx tsx --env-file=.env scripts/omie-medir-uso.ts                         # todas as empresas com conta do Omie ligada
//   npx tsx --env-file=.env scripts/omie-medir-uso.ts --empresa <id>          # uma empresa (mesmo com a conta desligada)
//   npx tsx --env-file=.env scripts/omie-medir-uso.ts --json medicao.json     # grava também o resultado em JSON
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
//   B4  Produção — total de ordens de produção.
//
// A contagem é feita pelas funções puras de
// src/lib/integracoes/omie/medicaoDeUso.ts (com testes).
//
// ── O que ele NÃO faz ───────────────────────────────────────────────────────
//
// Não cria, não altera, não fatura, não cancela: só os métodos de leitura de
// `SO_LEITURA` abaixo, e o script se recusa a chamar qualquer outro. Não grava
// no banco do Connect (só lê a conta da empresa). Não imprime dado de cliente:
// nem o nome da empresa (sai o id do Connect), nem CNPJ, valor ou descrição —
// só contagens, percentuais, nomes de campo e códigos de etapa. As chaves do
// Omie nunca aparecem.
//
// Uma chamada por vez, pela fila do Omie (`chamarOmieNaFila`). Empresas com a
// mesma App Key são medidas uma vez só (a conta é a mesma).

import { writeFileSync } from "node:fs";
import { getPrisma } from "@/lib/prisma";
import { lerConfig } from "@/lib/integracoes/data";
import type { CredencialOmie } from "@/lib/integracoes/omie/cliente";
import { PREFIXO_DA_EMPRESA } from "@/lib/integracoes/omie/contas";
import { dataDoOmie } from "@/lib/integracoes/omie/emissao";
import { chamarOmieNaFila, idDaConta } from "@/lib/integracoes/omie/fila";
import {
  codigosParaConsultar,
  contarPorEtapa,
  ehListaVazia,
  estoqueDaPagina,
  etapasDosPedidos,
  janelaDeDias,
  juntarOS,
  medirOS,
  notasDeSaidaDesde,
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
};

/** As últimas ~100 OS: duas páginas de 50. */
const OS_A_MEDIR = 100;
const OS_POR_PAGINA = 50;
/** Pedidos de venda lidos para a distribuição por etapa: até 3 páginas de 100 (o máximo do Omie). */
const PAGINAS_DE_PEDIDOS = 3;
const DIAS_DE_NFE = 90;

function argumento(nome: string): string | undefined {
  const i = process.argv.indexOf(nome);
  if (i >= 0) return process.argv[i + 1];
  return process.argv.find((a) => a.startsWith(`${nome}=`))?.split("=")[1];
}

type Leitura = { ok: true; corpo: unknown } | { ok: true; vazia: true } | { ok: false; erro: string };

/**
 * Chama um método de leitura. Lista vazia ("Não existem registros…") volta
 * como `vazia`; outro erro, com a mensagem sem dados — nunca derruba a medição.
 */
async function ler(cred: CredencialOmie, call: string, param: Record<string, unknown>): Promise<Leitura> {
  const modulo = SO_LEITURA[call];
  if (!modulo) throw new Error(`A medição só lê: ${call} não está na lista.`);
  try {
    return { ok: true, corpo: await chamarOmieNaFila(cred, modulo, call, param) };
  } catch (err) {
    if (ehListaVazia(err)) return { ok: true, vazia: true };
    return { ok: false, erro: semDados(err instanceof Error ? err.message : String(err)) };
  }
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

  // B4 · Produção.
  const ops = await ler(cred, "ListarOrdemProducao", { pagina: 1, registros_por_pagina: 20, apenas_importado_api: "N" });
  anotar("ListarOrdemProducao", ops);
  if (ops.ok) r.ordensDeProducao = "vazia" in ops ? 0 : totalDaListagem(ops.corpo, ["total_de_registros"], "cadastros").total;
}

async function main() {
  const companyId = argumento("--empresa");
  const arquivoJson = argumento("--json");
  const prisma = getPrisma();

  const conexoes = await prisma.tenantIntegration.findMany({
    where: {
      integrationCode: "omie",
      instanceKey: companyId ? `${PREFIXO_DA_EMPRESA}${companyId}` : { startsWith: PREFIXO_DA_EMPRESA },
    },
    select: { instanceKey: true, enabled: true, configEnc: true },
    orderBy: { instanceKey: "asc" },
  });
  if (companyId && conexoes.length === 0) throw new Error("Esta empresa não tem conta do Omie cadastrada.");

  console.log("Medição do uso do Omie — só leitura\n");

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
    console.log(`… medindo ${n} de ${porConta.size}`);
    await medirConta(cred, resultado);
    resultados.push(resultado);
    console.log(`\n${tabelaDaEmpresa(resultado).join("\n")}\n`);
  }

  if (ignoradas.length > 0) console.log(`Fora da medição: ${ignoradas.join("; ")}\n`);
  const resumo = resumoDaCarteira(resultados);
  console.log(resumoEmTexto(resumo).join("\n"));
  console.log(
    "\nObservação: o item da OS assume tributação, retenções, alíquota, CST e NBS do cadastro do serviço no Omie —\n" +
      "campo desses preenchido em toda OS pode vir do cadastro, e não de quem emitiu."
  );

  if (arquivoJson) {
    writeFileSync(arquivoJson, JSON.stringify({ geradoEm: new Date().toISOString(), resultados, resumo, ignoradas }, null, 2), "utf8");
    console.log(`\nResultado gravado em ${arquivoJson}.`);
  }
  console.log("\nFim da medição. Nada foi criado nem alterado no Omie, e nada foi gravado no Connect.");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPrisma().$disconnect();
  });
