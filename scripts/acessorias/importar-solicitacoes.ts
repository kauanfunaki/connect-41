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
//   --amostra-anexos=N   de quantos anexos pedir o tamanho (padrão 200; 0 pula)
//
// A pasta guarda dado de cliente: fica fora do git. O medicao.json tem só contagens, e é o que
// o terminal mostra.

import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { getPrisma } from "../../src/lib/prisma";
import { conexaoDoEscritorio, INTEGRACAO_ACESSORIAS, listarSolicitacoesFinalizadas, type ConexaoAcessorias } from "../../src/lib/honorarios/servidor/acessoriasClient";
import { espalhar, lerSolicitacao, medir, type Recorte, type SolicitacaoDeLa } from "../../src/lib/transferencias/acessorias/solicitacoes";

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
  if (process.argv.includes("--reler")) for (const f of [arquivo, pronta]) rmSync(f, { force: true });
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

async function pesar(lista: readonly SolicitacaoDeLa[], quantos: number) {
  const todos = lista.flatMap((s) => s.interacoes.flatMap((i) => i.anexos.map((a) => a.url)));
  const amostra = espalhar(todos, quantos);
  const pesos: number[] = [];
  for (let i = 0; i < amostra.length; i += 5) {
    pesos.push(...(await Promise.all(amostra.slice(i, i + 5).map(tamanho))).filter((n): n is number => n !== null));
  }
  const media = pesos.length ? pesos.reduce((a, b) => a + b, 0) / pesos.length : null;
  return { total: todos.length, pedidos: amostra.length, responderam: pesos.length, mediaKB: media && Math.round(media / 1024), estimativaMB: media && Math.round((media * todos.length) / 1024 / 1024) };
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
  const segundos = Math.round((Date.now() - inicio) / 1000);
  const [empresas, usuarios] = await Promise.all([
    prisma.company.findMany({ where: { tenantId: tenant.id }, select: { id: true, cnpj: true, externalId: true } }),
    prisma.user.findMany({ where: { tenantId: tenant.id }, select: { email: true } }),
  ]);
  const m = medir(lista, empresas, new Set(usuarios.map((u) => u.email.trim().toLowerCase())));
  const anexos = await pesar(lista, Number(argumento("amostra-anexos") ?? 200));

  tabela("Total", { todas: m.geral }, () => 0);
  tabela("Por ano da finalização", m.porAno, (a, b) => a[0].localeCompare(b[0]));
  tabela("Por departamento", m.porDepartamento, (a, b) => b[1].total - a[1].total);
  console.log(`\nMensagens: ${m.mensagens} (${m.mensagensPrivadas} privadas), em ${m.comInteracoes} solicitações`);
  console.log(`Empresas que não estão no Connect: ${m.empresasForaDoConnect}`);
  console.log(`Pessoas que abriram ou finalizaram: ${m.pessoas.total} (${m.pessoas.comUsuario} com usuário no Connect)`);
  console.log(`Sem data de finalização: ${m.semFinalizacao} · sem data de abertura: ${m.semAbertura}`);
  console.log(`Anexos: ${anexos.total}; tamanho medido em ${anexos.responderam} de ${anexos.pedidos}; média ${anexos.mediaKB ?? "?"} KB; estimativa do total ${anexos.estimativaMB ?? "?"} MB`);
  console.log(`Leitura: ${segundos} s`);
  writeFileSync(join(pasta, "medicao.json"), JSON.stringify({ em: new Date().toISOString(), ...m, anexos, segundos }, null, 2));
  console.log(`\nNada foi gravado no Connect. A contagem está em ${join(pasta, "medicao.json")}`);
}

main()
  .then(() => process.exit(0))
  .catch((e: unknown) => {
    // O erro de conexão do banco pode trazer o endereço com a senha.
    console.error((e instanceof Error ? e.message : String(e)).replace(/(mysql|mariadb):\/\/\S+/gi, "$1://…"));
    process.exit(1);
  });
