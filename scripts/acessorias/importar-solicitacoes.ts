// As solicitações finalizadas do Acessórias nas Transferências (17/12/2026, MIG-1440).
//
// Por enquanto, só a MEDIÇÃO: lê as finalizadas pela API e conta quantas são, por ano e por
// departamento, quantas têm empresa no Connect e quanto pesam os anexos. Não grava nada, nem
// no Connect nem no Acessórias (só GET).
//
// A conexão é a do escritório em Administração › Integrações ("Acessórias — honorários"): o
// token sai do banco, decifrado com SECRETS_ENCRYPTION_KEY, e nunca aparece na tela.
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/acessorias/importar-solicitacoes.ts
//
// Opções:
//   --escritorio=<slug>  quando mais de um escritório tem a integração ligada
//   --pasta=<pasta>      onde guardar a leitura (padrão: .local/acessorias-solicitacoes)
//   --reler              lê tudo de novo, em vez de continuar a leitura guardada
//   --detalhes           lê também as mensagens e os anexos, que a listagem não traz: uma
//                        chamada por solicitação (cerca de 85 por minuto). Mede cada anexo sem
//                        baixar. Se cair, continua de onde parou
//
// A pasta guarda dado de cliente: fica fora do git. O medicao.json tem só contagens, e é o que
// o terminal mostra.

import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { getPrisma } from "../../src/lib/prisma";
import { conexaoDoEscritorio, INTEGRACAO_ACESSORIAS, buscarSolicitacao, listarSolicitacoesFinalizadas, type ConexaoAcessorias } from "../../src/lib/honorarios/servidor/acessoriasClient";
import { lerSolicitacao, medir, type Recorte, type SolicitacaoDeLa } from "../../src/lib/transferencias/acessorias/solicitacoes";

const COM_DETALHES = process.argv.includes("--detalhes");
const argumento = (nome: string) => process.argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3).trim() || null;
/** 20 por página: 5 mil páginas são 100 mil solicitações. */
const PAGINAS_NO_MAXIMO = 5000;

async function escritorio(): Promise<{ id: string; slug: string }> {
  const slug = argumento("escritorio");
  const lista = await getPrisma().tenant.findMany({
    where: slug ? { slug } : { integrations: { some: { integrationCode: INTEGRACAO_ACESSORIAS, enabled: true } } },
    select: { id: true, slug: true },
  });
  if (lista.length === 1) return lista[0];
  throw new Error(lista.length === 0 ? "Nenhum escritório com a integração do Acessórias ligada." : `Mais de um escritório: use --escritorio=<${lista.map((t) => t.slug).join(" | ")}>.`);
}

type Linha = { pagina: number; itens: unknown[] };

/** Lê página a página para o arquivo; se cair, a próxima execução continua da última página guardada. */
async function ler(conexao: ConexaoAcessorias, pasta: string): Promise<SolicitacaoDeLa[]> {
  const arquivo = join(pasta, "leitura.jsonl");
  const pronta = join(pasta, "leitura-completa.txt");
  if (process.argv.includes("--reler")) for (const f of [arquivo, pronta, join(pasta, "detalhes.jsonl")]) rmSync(f, { force: true });
  const guardadas = (): Linha[] => (existsSync(arquivo) ? readFileSync(arquivo, "utf8").split("\n").flatMap((l) => {
    try {
      return l ? [JSON.parse(l) as Linha] : [];
    } catch {
      return []; // linha cortada por uma queda: a página é lida de novo
    }
  }) : []);

  if (!existsSync(pronta)) {
    let pagina = Math.max(0, ...guardadas().map((l) => l.pagina)) + 1;
    if (pagina > 1) console.log(`Continuando da página ${pagina}.`);
    else appendFileSync(arquivo, "");
    let anterior = "";
    for (; ; pagina++) {
      if (pagina > PAGINAS_NO_MAXIMO) throw new Error(`Passou de ${PAGINAS_NO_MAXIMO} páginas. A leitura parou.`);
      const itens = await listarSolicitacoesFinalizadas(conexao, pagina);
      if (itens.length === 0) break;
      const ids = itens.map((i) => lerSolicitacao(i)?.id ?? "?").join();
      if (ids === anterior) throw new Error(`A página ${pagina} repetiu a anterior: a API não está paginando. A leitura parou.`);
      anterior = ids;
      // A quebra de linha vem antes: se a última linha ficou cortada, esta não gruda nela.
      appendFileSync(arquivo, `\n${JSON.stringify({ pagina, itens } satisfies Linha)}`);
      if (pagina % 25 === 0) console.log(`  ${pagina} páginas lidas (${pagina * 20} solicitações)`);
    }
    writeFileSync(pronta, new Date().toISOString());
  } else console.log(`Usando a leitura de ${readFileSync(pronta, "utf8").slice(0, 10)} (--reler lê de novo).`);

  // O que muda lá durante a leitura empurra itens de uma página para outra: fica um por id.
  const porId = new Map<string, SolicitacaoDeLa>();
  let ilegiveis = 0;
  for (const l of guardadas()) for (const item of l.itens) {
    const s = lerSolicitacao(item);
    if (s) porId.set(s.id, s);
    else ilegiveis++;
  }
  if (ilegiveis) console.log(`${ilegiveis} itens vieram sem id e ficaram fora da conta.`);
  return [...porId.values()];
}

/** O tamanho do arquivo sem baixar. O token do Acessórias não vai neste pedido: o link já vem assinado. */
async function tamanho(url: string): Promise<number | null> {
  try {
    if (!/^https:\/\//i.test(url)) return null;
    const r = await fetch(url, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
    await r.body?.cancel();
    if (!r.ok) return null;
    const n = Number(r.headers.get("content-range")?.split("/")[1] ?? r.headers.get("content-length"));
    return Number.isFinite(n) && n > 1 ? n : null;
  } catch {
    return null;
  }
}

type Detalhe = { id: string; item: unknown; pesos: (number | null)[] };
const anexosDe = (s: SolicitacaoDeLa) => s.interacoes.flatMap((i) => i.anexos);

/**
 * O detalhe de cada solicitação, guardado um por linha. O tamanho dos anexos é
 * pedido na hora, porque o link deles vence.
 */
async function lerDetalhes(conexao: ConexaoAcessorias, lista: readonly SolicitacaoDeLa[], pasta: string): Promise<Map<string, Detalhe>> {
  const arquivo = join(pasta, "detalhes.jsonl");
  const lidos = new Map<string, Detalhe>();
  for (const l of existsSync(arquivo) ? readFileSync(arquivo, "utf8").split("\n") : []) {
    try {
      if (l) {
        const d = JSON.parse(l) as Detalhe;
        lidos.set(d.id, d);
      }
    } catch {
      // linha cortada por uma queda: a solicitação é lida de novo
    }
  }
  if (!COM_DETALHES) return lidos;
  const faltam = lista.filter((s) => !lidos.has(s.id));
  if (faltam.length) console.log(`Lendo o detalhe de ${faltam.length} solicitações, cerca de ${Math.ceil((faltam.length * 0.75) / 60)} min…`);
  let falhas = 0;
  let seguidas = 0;
  for (const [n, s] of faltam.entries()) {
    let item: unknown;
    try {
      item = await buscarSolicitacao(conexao, s.id);
      seguidas = 0;
    } catch (e) {
      // Uma que o Acessórias não entrega não segura as outras; várias seguidas são queda.
      falhas++;
      if (++seguidas >= 5) throw e;
      continue;
    }
    const lida = lerSolicitacao(item);
    if (item && lida?.id !== s.id) throw new Error(`O detalhe da solicitação ${s.id} veio em outro formato. A leitura parou.`);
    const d: Detalhe = { id: s.id, item, pesos: lida ? await Promise.all(anexosDe(lida).map((a) => tamanho(a.url))) : [] };
    appendFileSync(arquivo, `\n${JSON.stringify(d)}`);
    lidos.set(s.id, d);
    if ((n + 1) % 100 === 0) console.log(`  ${n + 1} de ${faltam.length}`);
  }
  if (falhas) console.log(`${falhas} não responderam. Rode de novo para tentar só essas.`);
  return lidos;
}

function pesar(detalhes: Iterable<Detalhe>) {
  const pesos = [...detalhes].flatMap((d) => d.pesos);
  const medidos = pesos.filter((n): n is number => n !== null);
  const mb = (n: number) => Math.round((n / 1024 / 1024) * 10) / 10;
  return { total: pesos.length, medidos: medidos.length, totalMB: mb(medidos.reduce((a, b) => a + b, 0)), maiorMB: mb(medidos.reduce((a, b) => Math.max(a, b), 0)) };
}

function tabela(titulo: string, recortes: Record<string, Recorte>, ordem: (a: [string, Recorte], b: [string, Recorte]) => number) {
  console.log(`\n${titulo}`);
  console.table(Object.fromEntries(Object.entries(recortes).sort(ordem).map(([k, r]) => [k, {
    total: r.total, "com empresa": r.comEmpresa, "sem empresa": r.total - r.comEmpresa, internas: r.internas, externas: r.externas, "parece transferência": r.parecemTransferencia, anexos: r.anexos,
  }])));
}

async function main() {
  const pasta = resolve(argumento("pasta") ?? ".local/acessorias-solicitacoes");
  mkdirSync(pasta, { recursive: true });
  const prisma = getPrisma();
  const tenant = await escritorio();
  const conexao = await conexaoDoEscritorio(tenant.id);
  if (!conexao.pronta) throw new Error(conexao.motivo);

  console.log(`Escritório ${tenant.slug}. Lendo as solicitações finalizadas (só leitura)…`);
  const inicio = Date.now();
  const lista = await ler(conexao.conexao, pasta);
  const detalhes = await lerDetalhes(conexao.conexao, lista, pasta);
  const completas = lista.map((s) => lerSolicitacao(detalhes.get(s.id)?.item) ?? s);
  const segundos = Math.round((Date.now() - inicio) / 1000);
  const [empresas, usuarios] = await Promise.all([
    prisma.company.findMany({ where: { tenantId: tenant.id }, select: { id: true, cnpj: true, externalId: true } }),
    prisma.user.findMany({ where: { tenantId: tenant.id }, select: { email: true } }),
  ]);
  const m = medir(completas, empresas, new Set(usuarios.map((u) => u.email.trim().toLowerCase())));
  const anexos = pesar(detalhes.values());

  tabela("Total", { todas: m.geral }, () => 0);
  tabela("Por ano da finalização", m.porAno, (a, b) => a[0].localeCompare(b[0]));
  tabela("Por departamento", m.porDepartamento, (a, b) => b[1].total - a[1].total);
  if (detalhes.size === 0) console.log("\nMensagens e anexos: a listagem não traz. Rode com --detalhes para contar.");
  else {
    console.log(`\nDetalhe lido de ${detalhes.size} de ${lista.length}`);
    console.log(`Mensagens: ${m.mensagens} (${m.mensagensPrivadas} privadas), em ${m.comInteracoes} solicitações`);
    console.log(`Anexos: ${anexos.total}, ${anexos.totalMB} MB no total, o maior com ${anexos.maiorMB} MB (tamanho conhecido de ${anexos.medidos})`);
  }
  console.log(`Empresas que não estão no Connect: ${m.empresasForaDoConnect}`);
  console.log(`Pessoas que abriram ou finalizaram: ${m.pessoas.total} (${m.pessoas.comUsuario} com usuário no Connect)`);
  console.log(`Sem data de finalização: ${m.semFinalizacao} · sem data de abertura: ${m.semAbertura}`);
  console.log(`Leitura: ${segundos} s`);
  writeFileSync(join(pasta, "medicao.json"), JSON.stringify({ em: new Date().toISOString(), ...m, detalhes: detalhes.size, anexos, segundos }, null, 2));
  console.log(`\nNada foi gravado no Connect. A contagem está em ${join(pasta, "medicao.json")}`);
}

main()
  .then(() => process.exit(0))
  .catch((e: unknown) => {
    // O erro de conexão do banco pode trazer o endereço com a senha.
    console.error((e instanceof Error ? e.message : String(e)).replace(/(mysql|mariadb):\/\/\S+/gi, "$1://…"));
    process.exit(1);
  });
