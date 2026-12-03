// Prévia do recebimento de NF-e pelo Omie — SÓ LEITURA (FUN-1019, 03/12/2026).
//
//   npx tsx --env-file=.env scripts/omie-previa-recebimento-nfe.ts                       # todas as empresas com conta do Omie ligada
//   npx tsx --env-file=.env scripts/omie-previa-recebimento-nfe.ts --empresa <id>        # uma empresa (mesmo com a conta desligada)
//   npx tsx --env-file=.env scripts/omie-previa-recebimento-nfe.ts --json previa.json    # grava também o resultado em JSON
//
// ── Por que isto existe ─────────────────────────────────────────────────────
//
// O BPO vai conferir no Connect a NF-e de compra antes de ela virar conta a
// pagar, e a conferência vai gravar no Omie pelo `produtos/recebimentonfe`
// (AlterarRecebimento / ConcluirRecebimento). A regra do projeto: adaptador só
// vai para produção depois de ver resposta real. Esta prévia lê, por conta do
// Omie, e imprime:
//
//   1. o total de recebimentos, por modelo (NF-e/CT-e) e por etapa (a coluna
//      do Omie), e — pelas bandeiras do `infoCadastro` — em que situação está
//      cada etapa: pendente, concluído, cancelado, devolvido. O nome das
//      colunas é configurado na conta; é a amostra que diz qual é a dos
//      pendentes;
//   2. quantos pendentes de conferência e há quantos dias foi emitido o mais
//      antigo;
//   3. para até 3 pendentes (NF-e antes de CT-e, o mais novo primeiro), a FORMA
//      mascarada do `ConsultarRecebimento` inteiro — cabeçalho, itens (com
//      CFOP, NCM, unidade, local de estoque, IBS/CBS), parcelas, categorias,
//      informações adicionais — e, por item, se está associado a produto do
//      Omie;
//   4. os campos que a conferência terá de preencher (os dela que vêm vazios
//      nos pendentes).
//
// Como a etapa é lida: a listagem leve (`cExibirDetalhes` "N", páginas de 100,
// até MAX_PAGINAS) dá o total e as etapas; depois, uma página por etapa com
// `cExibirDetalhes` "S" (que traz o `infoCadastro`) dá a amostra das
// bandeiras. Se a listagem leve já vier com o `infoCadastro`, a amostra não é
// pedida. Funções puras em src/lib/integracoes/omie/previaRecebimento.ts.
//
// ── O que ela NÃO faz ───────────────────────────────────────────────────────
//
// Não cria, não altera, não conclui, não reverte, não manifesta: só os métodos
// de leitura de `SO_LEITURA` abaixo, e o script se recusa a chamar qualquer
// outro. Não grava no banco do Connect (só lê a conta da empresa). Não imprime
// dado de cliente: nem o nome da empresa (sai o id do Connect), nem CNPJ,
// fornecedor, chave, número ou valor — a forma sai mascarada (letra vira "x",
// dígito vira "9"); ficam abertos só paginação, códigos de etapa/situação e as
// bandeiras S/N. As chaves do Omie nunca aparecem.
//
// Uma chamada por vez, pela fila do Omie (`chamarOmieNaFila`). Empresas com a
// mesma App Key são lidas uma vez só (a conta é a mesma).

import { writeFileSync } from "node:fs";
import { getPrisma } from "@/lib/prisma";
import { lerConfig } from "@/lib/integracoes/data";
import type { CredencialOmie } from "@/lib/integracoes/omie/cliente";
import { PREFIXO_DA_EMPRESA } from "@/lib/integracoes/omie/contas";
import { chamarOmieNaFila, idDaConta } from "@/lib/integracoes/omie/fila";
import { ehListaVazia, semDados } from "@/lib/integracoes/omie/medicaoDeUso";
import {
  camposDaConferencia,
  contar,
  contarPendentes,
  formaDaResposta,
  itensDoRecebimento,
  paginaDeRecebimentos,
  porEtapa,
  relatorioDaConta,
  resultadoVazio,
  resumirEtapas,
  resumoDaCarteira,
  SEM_ETAPA,
  trazSituacao,
  type RecebimentoDaLista,
  type ResultadoDaConta,
} from "@/lib/integracoes/omie/previaRecebimento";

/** Os únicos métodos que o script chama, cada um no seu módulo. Todos de leitura. */
const SO_LEITURA: Record<string, string> = {
  ListarRecebimentos: "produtos/recebimentonfe",
  ConsultarRecebimento: "produtos/recebimentonfe",
};

/** Listagem leve: páginas de 100 (o máximo do Omie), até 50 páginas — 5.000 recebimentos. */
const POR_PAGINA = 100;
const MAX_PAGINAS = 50;
/** A amostra das bandeiras: uma página de 50 por etapa. */
const AMOSTRA_POR_ETAPA = 50;
/** Quantos pendentes consultar inteiros. */
const PENDENTES_A_CONSULTAR = 3;

function argumento(nome: string): string | undefined {
  const i = process.argv.indexOf(nome);
  if (i >= 0) return process.argv[i + 1];
  return process.argv.find((a) => a.startsWith(`${nome}=`))?.split("=")[1];
}

type Leitura = { ok: true; corpo: unknown } | { ok: true; vazia: true } | { ok: false; erro: string };

/**
 * Chama um método de leitura. Lista vazia ("Não existem registros…") volta
 * como `vazia`; outro erro, com a mensagem sem dados — nunca derruba a prévia.
 */
async function ler(cred: CredencialOmie, call: string, param: Record<string, unknown>): Promise<Leitura> {
  const modulo = SO_LEITURA[call];
  if (!modulo) throw new Error(`A prévia só lê: ${call} não está na lista.`);
  try {
    return { ok: true, corpo: await chamarOmieNaFila(cred, modulo, call, param) };
  } catch (err) {
    if (ehListaVazia(err)) return { ok: true, vazia: true };
    return { ok: false, erro: semDados(err instanceof Error ? err.message : String(err)) };
  }
}

async function lerConta(cred: CredencialOmie, r: ResultadoDaConta): Promise<void> {
  const agora = new Date();

  // 1. A listagem leve: o total e as etapas.
  const leves: RecebimentoDaLista[] = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const l = await ler(cred, "ListarRecebimentos", { nPagina: pagina, nRegistrosPorPagina: POR_PAGINA, cExibirDetalhes: "N" });
    if (!l.ok) {
      r.erros.ListarRecebimentos = l.erro;
      if (pagina === 1) return;
      r.listagemCompleta = false;
      break;
    }
    if ("vazia" in l) {
      if (pagina === 1) r.total = 0;
      break;
    }
    const p = paginaDeRecebimentos(l.corpo);
    if (pagina === 1) r.total = p.total ?? p.recebimentos.length;
    leves.push(...p.recebimentos);
    if (pagina >= p.totalDePaginas) break;
    if (pagina === MAX_PAGINAS) r.listagemCompleta = false;
  }
  r.lidos = leves.length;
  if (r.total === null) r.total = leves.length;
  if (leves.length === 0) return;
  r.porModelo = contar(leves.map((x) => x.modelo));

  // 2. As bandeiras: da própria listagem, se vieram; senão, uma página por etapa com os detalhes.
  let amostras: Map<string, RecebimentoDaLista[]>;
  if (trazSituacao(leves)) {
    r.fonteDaSituacao = "listagem";
    amostras = porEtapa(leves);
  } else {
    r.fonteDaSituacao = "amostra por etapa";
    amostras = new Map();
    for (const etapa of porEtapa(leves).keys()) {
      if (etapa === SEM_ETAPA) continue;
      const l = await ler(cred, "ListarRecebimentos", {
        nPagina: 1,
        nRegistrosPorPagina: AMOSTRA_POR_ETAPA,
        cEtapa: etapa,
        cExibirDetalhes: "S",
      });
      if (!l.ok) {
        r.erros[`ListarRecebimentos (etapa ${etapa}, com detalhes)`] = l.erro;
        continue;
      }
      if ("vazia" in l) continue;
      amostras.set(etapa, paginaDeRecebimentos(l.corpo).recebimentos);
    }
  }
  r.etapas = resumirEtapas(leves, amostras);

  // 3. Os pendentes, e a consulta inteira de até 3.
  const { paraConsultar, ...pendentes } = contarPendentes({
    etapas: r.etapas,
    leves,
    amostras,
    listagemCompleta: r.listagemCompleta,
    agora,
    quantos: PENDENTES_A_CONSULTAR,
  });
  r.pendentes = pendentes;

  const consultados: unknown[] = [];
  for (const nIdReceb of paraConsultar) {
    const l = await ler(cred, "ConsultarRecebimento", { nIdReceb: Number(nIdReceb) });
    if (!l.ok) {
      r.erros.ConsultarRecebimento = l.erro;
      continue;
    }
    if ("vazia" in l) continue;
    consultados.push(l.corpo);
    r.consultas.push({ forma: formaDaResposta(l.corpo), itens: itensDoRecebimento(l.corpo) });
  }
  r.conferencia = camposDaConferencia(consultados);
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

  console.log("Prévia do recebimento de NF-e do Omie — só leitura\n");

  // Uma leitura por App Key; a mesma letra para a mesma conta.
  const letras = new Map<string, string>();
  const porConta = new Map<string, { cred: CredencialOmie; resultado: ResultadoDaConta }>();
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

  const resultados: ResultadoDaConta[] = [];
  let n = 0;
  for (const { cred, resultado } of porConta.values()) {
    n++;
    console.log(`… lendo ${n} de ${porConta.size}`);
    await lerConta(cred, resultado);
    resultados.push(resultado);
    console.log(`\n${relatorioDaConta(resultado).join("\n")}\n`);
  }

  if (ignoradas.length > 0) console.log(`Fora da prévia: ${ignoradas.join("; ")}\n`);
  console.log(resumoDaCarteira(resultados).join("\n"));
  console.log(
    "\nObservação: o Omie não tem bandeira de \"conferido\". Pendente é o recebimento não concluído (cRecebido diferente de S),\n" +
      "nem cancelado, nem denegado, nem devolvido; a etapa (40 a 80) é a coluna onde ele está, com o nome que a conta deu."
  );

  if (arquivoJson) {
    writeFileSync(arquivoJson, JSON.stringify({ geradoEm: new Date().toISOString(), resultados, ignoradas }, null, 2), "utf8");
    console.log(`\nResultado gravado em ${arquivoJson}.`);
  }
  console.log("\nFim da prévia. Nada foi criado nem alterado no Omie, e nada foi gravado no Connect.");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPrisma().$disconnect();
  });
