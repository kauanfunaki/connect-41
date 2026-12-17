// Unifica os escritórios da 41 no Connect (Notion 07/12, pontos 18 e 19.18, MIG-1195):
//   1. apaga o tenant "41 Contábil" e todos os dados dele;
//   2. o tenant "41 Tech" passa a se chamar "41 Contábil" e troca também o
//      slug e o CNPJ (escolha do Kauan, 19.18), pelos valores das opções.
// Ficam dois tenants: o "41 Contábil" (o antigo 41 Tech, com o mesmo id) e o de teste.
//
// Passo a passo, com o backup antes: docs/TENANTS-UNIFICAR-41.md.
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/tenants/unificar-41.ts --apagar <id> --renomear <id> --novo-slug <slug> --novo-cnpj <cnpj>   # prévia (padrão): só lê
//   npx tsx --env-file=.env scripts/tenants/unificar-41.ts --apagar <id> --renomear <id> --novo-slug <slug> --novo-cnpj <cnpj> --executar --confirmo-backup
//
// Opções:
//   --apagar <id>          o tenant que sai (precisa se chamar "41 Contábil")
//   --renomear <id>        o tenant que fica e muda de nome (precisa se chamar "41 Tech")
//   --novo-slug <slug>     o slug que o tenant que fica passa a ter (obrigatório no --executar)
//   --novo-cnpj <cnpj>     o CNPJ que ele passa a ter, com ou sem máscara (obrigatório no --executar)
//   --previa               só lê e lista (o padrão)
//   --executar             apaga e renomeia; exige --confirmo-backup
//   --confirmo-backup      o backup do banco foi feito e conferido antes
//   --storage <pasta>      a pasta `storage` do app, para contar os arquivos do tenant (padrão: ./storage)
//   --procurar-no-banco    só na prévia: varre as colunas de texto atrás de links com o slug antigo (lento)
//
// Nenhum slug nem CNPJ fica escrito aqui: o repositório é público.
//
// Os tenants vão por id, nunca pelo nome: o nome só confere. A prévia lista,
// por tabela, as linhas de cada um, os usuários que só existem no apagado, o
// que aponta de fora (linhas de outro tenant, colunas sem chave, arquivos,
// integrações) e o que depende do slug e do CNPJ (variáveis de ambiente,
// links, código, autorizações, certificado, eSocial). Com qualquer linha de
// fora apontando para o apagado, ou com o slug/CNPJ novo de outro tenant, o
// --executar recusa.
//
// O --executar apaga tabela por tabela, a filha antes da mãe, cada uma na sua
// transação e com a contagem conferida (contou N, apagou N). Se parar no meio,
// as tabelas já apagadas ficam apagadas e as outras intactas: rodar de novo
// continua de onde parou. Os arquivos em disco NÃO são apagados — a prévia diz
// onde estão.
//
// A troca do slug guarda o antigo em `tenant_slugs_anteriores`, na mesma
// transação (08/12/2026, MIG-1195): os links /carreiras/<antigo>/… e
// /pedido/<antigo>/… redirecionam (308) para o novo. Sem a tabela no banco
// (migration 20261208030000 pendente), o --executar recusa antes de apagar.

import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import path from "path";
import { PrismaClient, type Prisma } from "../../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { lerEsquema } from "../../src/lib/exclusao/lerEsquema";
import { COLUNAS_SOLTAS, type Entidade } from "../../src/lib/exclusao/registro";
import { SLUG_PADRAO_DA_41 } from "../../src/lib/carreiras/enderecoDeCarreiras";
import {
  NOME_NOVO,
  PARECE_INTEGRACAO,
  TABELA_DO_TENANT,
  TIPOS_DE_TEXTO,
  bloqueioDosSlugsAnteriores,
  checagemDeColunaSolta,
  checagensDeFora,
  conferirNovosDados,
  conferirTenants,
  dependenciasDoCnpj,
  dependenciasDoSlug,
  formatarCnpj,
  grafoDoEsquema,
  juntarComOBanco,
  lerArgumentos,
  linhasComOSlug,
  oQueMuda,
  planoDaExclusao,
  sqlDeAnular,
  sqlDeApagar,
  sqlDeContar,
  sqlDeProcurarTexto,
  slugsAnterioresDaTroca,
  trechosDeLinkComOSlug,
  usuariosDoApagado,
  type Banco,
  type Pendencia,
  type Sql,
  type TenantLido,
} from "../../src/lib/tenants/unificar";

type Db = PrismaClient;
type Tx = Prisma.TransactionClient;

const numero = (v: unknown) => Number(v ?? 0);
const fmt = (n: number) => n.toLocaleString("pt-BR");
const titulo = (t: string) => console.log(`\n── ${t} ${"─".repeat(Math.max(0, 70 - t.length))}`);

async function contar(db: Db | Tx, s: Sql): Promise<number> {
  const linhas = await db.$queryRawUnsafe<{ n: unknown }[]>(s.sql, ...s.params);
  return numero(linhas[0]?.n);
}

async function lerTenant(db: Db, id: string): Promise<TenantLido | null> {
  return db.tenant.findUnique({ where: { id }, select: { id: true, name: true, slug: true, cnpj: true, active: true, logoUrl: true, plan: true } });
}

async function lerBanco(db: Db): Promise<Banco> {
  const tabelas = await db.$queryRawUnsafe<{ t: string }[]>(
    "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
  );
  const todasAsColunas = await db.$queryRawUnsafe<{ t: string; c: string }[]>(
    "SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()",
  );
  const colunas = new Map<string, Set<string>>();
  for (const l of todasAsColunas) colunas.set(l.t, (colunas.get(l.t) ?? new Set()).add(l.c));
  const comTenant = [...colunas].filter(([, cols]) => cols.has("tenantId")).map(([t]) => ({ t }));
  const chaves = await db.$queryRawUnsafe<{ nome: string; tabela: string; coluna: string; alvo: string; colunaAlvo: string; nula: string; posicao: unknown }[]>(
    `SELECT k.CONSTRAINT_NAME AS nome, k.TABLE_NAME AS tabela, k.COLUMN_NAME AS coluna, k.REFERENCED_TABLE_NAME AS alvo,
            k.REFERENCED_COLUMN_NAME AS colunaAlvo, c.IS_NULLABLE AS nula, k.ORDINAL_POSITION AS posicao
       FROM information_schema.KEY_COLUMN_USAGE k
       JOIN information_schema.COLUMNS c ON c.TABLE_SCHEMA = k.TABLE_SCHEMA AND c.TABLE_NAME = k.TABLE_NAME AND c.COLUMN_NAME = k.COLUMN_NAME
      WHERE k.TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL`,
  );
  return {
    tabelas: tabelas.map((l) => l.t),
    comTenant: comTenant.map((l) => l.t),
    chaves: chaves.map((c) => ({ ...c, nula: c.nula === "YES", posicao: numero(c.posicao) })),
    colunas,
  };
}

/** As pastas `<tenantId>` dentro de storage (até três níveis: storage/contabil-core/financeiro/<id>) e quantos arquivos cada uma tem. */
function pastasDoTenant(raiz: string, tenantId: string): { pasta: string; arquivos: number }[] {
  const achadas: { pasta: string; arquivos: number }[] = [];
  const contarArquivos = (dir: string): number => {
    let total = 0;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (total > 1_000_000) break;
      total += e.isDirectory() ? contarArquivos(path.join(dir, e.name)) : 1;
    }
    return total;
  };
  const descer = (dir: string, nivel: number) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const caminho = path.join(dir, e.name);
      if (e.name === tenantId) achadas.push({ pasta: caminho, arquivos: contarArquivos(caminho) });
      else if (nivel < 3) descer(caminho, nivel + 1);
    }
  };
  descer(raiz, 1);
  return achadas;
}

/** Onde o código e a documentação citam o slug (19.18): arquivo e linhas. */
const PASTAS_DO_CODIGO = ["src", "scripts", "prisma", "e2e", "docs"];
const ARQUIVOS_SOLTOS = [".env.example", "Dockerfile", "docker-compose.yml", "next.config.ts", "package.json"];
const PULAR = new Set(["node_modules", "generated", ".next", "__telas__", "migrations"]);
const EXTENSOES = /\.(ts|tsx|js|mjs|cjs|json|md|prisma|sql|ya?ml|sh|ps1)$/i;

function codigoComOSlug(raiz: string, slug: string): { arquivo: string; linhas: number[] }[] {
  const achados: { arquivo: string; linhas: number[] }[] = [];
  const ler = (arquivo: string) => {
    const linhas = linhasComOSlug(readFileSync(arquivo, "utf8"), slug);
    if (linhas.length) achados.push({ arquivo: path.relative(raiz, arquivo).replace(/\\/g, "/"), linhas });
  };
  const descer = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const caminho = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!PULAR.has(e.name)) descer(caminho);
      } else if (EXTENSOES.test(e.name)) ler(caminho);
    }
  };
  for (const p of PASTAS_DO_CODIGO) {
    const dir = path.join(raiz, p);
    if (existsSync(dir) && statSync(dir).isDirectory()) descer(dir);
  }
  for (const a of ARQUIVOS_SOLTOS) {
    const arquivo = path.join(raiz, a);
    if (existsSync(arquivo) && statSync(arquivo).isFile()) ler(arquivo);
  }
  return achados.sort((a, b) => a.arquivo.localeCompare(b.arquivo));
}

/** Uma leitura que não derruba a prévia (tabela de migration pendente, por exemplo). */
async function semCair<T>(ler: Promise<T>, vazio: T, oQue: string): Promise<T> {
  try {
    return await ler;
  } catch (e) {
    console.log(`  (não deu para ler ${oQue}: ${e instanceof Error ? e.message.split("\n")[0] : String(e)})`);
    return vazio;
  }
}

function mostrar(pendencias: Pendencia[]) {
  for (const p of pendencias) {
    console.log(`  ${p.acao ? "✗" : "✓"} ${p.onde}: ${p.situacao}`);
    if (p.acao) console.log(`      → ${p.acao}`);
  }
}

async function main() {
  const args = lerArgumentos(process.argv.slice(2));
  if ("erro" in args) {
    console.error(
      `${args.erro}\nUso: npx tsx --env-file=.env scripts/tenants/unificar-41.ts --apagar <id> --renomear <id> --novo-slug <slug> --novo-cnpj <cnpj> [--executar --confirmo-backup] [--storage <pasta>] [--procurar-no-banco]`,
    );
    process.exit(1);
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const db = new PrismaClient({ adapter: new PrismaMariaDb(url) });

  try {
    const [onde] = await db.$queryRawUnsafe<{ banco: string; host: string }[]>("SELECT DATABASE() AS banco, @@hostname AS host");
    console.log(`Banco: ${onde?.banco} em ${onde?.host} — modo: ${args.modo === "executar" ? "EXECUTAR" : "prévia (só lê)"}`);

    // ── Os tenants ──
    titulo("Tenants");
    const novo = { slug: args.novoSlug, cnpj: args.novoCnpj };
    const todos = await db.tenant.findMany({ select: { id: true, name: true, slug: true, cnpj: true }, orderBy: { name: "asc" } });
    for (const t of todos) {
      const para = `"${NOME_NOVO}", slug ${novo.slug ?? "?"}, CNPJ ${novo.cnpj ? formatarCnpj(novo.cnpj) : "?"}`;
      const papel = t.id === args.apagar ? "  ← APAGAR" : t.id === args.renomear ? `  ← RENOMEAR para ${para}` : "";
      console.log(`  ${t.id}  ${t.name} (${t.slug}, CNPJ ${t.cnpj ? formatarCnpj(t.cnpj) : "vazio"})${papel}`);
    }
    const [apagar, renomear] = await Promise.all([lerTenant(db, args.apagar), lerTenant(db, args.renomear)]);
    const errosDosNomes = conferirTenants(apagar, renomear);
    if (errosDosNomes.length > 0 || !apagar || !renomear) {
      for (const e of errosDosNomes) console.error(`  ✗ ${e}`);
      process.exit(1);
    }
    // O slug e o CNPJ novos: colidir com outro tenant trava; com o que sai, só avisa (a troca vem depois de apagá-lo).
    const conferencia = conferirNovosDados(novo, { apagar: apagar.id, renomear: renomear.id }, todos);
    for (const a of conferencia.avisos) console.log(`  · ${a}`);
    for (const e of conferencia.erros) console.log(`  ✗ ${e}`);
    if (!novo.slug || !novo.cnpj) console.log("  · Sem --novo-slug e --novo-cnpj, a prévia mostra o que depende deles com o valor em branco; o --executar exige os dois.");

    // ── O plano ──
    const esquema = lerEsquema(readFileSync(path.join(process.cwd(), "prisma", "schema.prisma"), "utf8"));
    const banco = await lerBanco(db);
    const { grafo, soNoEsquema, soNoBanco, chavesSemColuna } = juntarComOBanco(grafoDoEsquema(esquema), banco);
    const plano = planoDaExclusao(grafo);
    const semSlugsAnteriores = bloqueioDosSlugsAnteriores(soNoEsquema);
    const bloqueios: string[] = [...plano.problemas, ...conferencia.erros, ...(semSlugsAnteriores ? [semSlugsAnteriores] : [])];
    titulo("Plano");
    console.log(`  ${plano.passos.length} tabelas do tenant, na ordem de apagar; ${plano.globais.length} globais ficam como estão.`);
    if (soNoEsquema.length) console.log(`  No schema e não no banco (migration pendente?): ${soNoEsquema.join(", ")}`);
    if (chavesSemColuna.length) console.log(`  Chaves do schema com coluna que o banco não tem (migration pendente?): ${chavesSemColuna.join("; ")}`);
    if (soNoBanco.length) console.log(`  Só no banco (fora do schema): ${soNoBanco.join(", ")}`);
    // O plano segue o banco: tabela ou coluna que ele não tem não guarda nada a apagar. Só avisa.
    if (soNoEsquema.length || chavesSemColuna.length) console.log("  (O banco está atrás do schema deste código; o plano segue o que o banco tem.)");
    for (const p of plano.problemas) console.log(`  ✗ ${p}`);

    // ── Linhas por tabela ──
    titulo("Linhas por tabela (apagado | mantido)");
    const linhasDoApagado = new Map<string, number>();
    let total = 0;
    const porTabela: { tabela: string; a: number; b: number }[] = [];
    for (const p of plano.passos) {
      const [a, b] = await Promise.all([contar(db, sqlDeContar(p.tabela, plano, apagar.id)), contar(db, sqlDeContar(p.tabela, plano, renomear.id))]);
      linhasDoApagado.set(p.tabela, a);
      total += a;
      if (a > 0 || b > 0) porTabela.push({ tabela: p.tabela, a, b });
    }
    porTabela.sort((x, y) => y.a - x.a || x.tabela.localeCompare(y.tabela));
    for (const l of porTabela) console.log(`  ${l.tabela.padEnd(44)} ${fmt(l.a).padStart(10)} | ${fmt(l.b).padStart(10)}`);
    console.log(`  Total a apagar: ${fmt(total)} linhas em ${porTabela.filter((l) => l.a > 0).length} tabelas.`);

    // ── Usuários ──
    titulo("Usuários do tenant apagado");
    const [doApagado, doMantido, acessos] = await Promise.all([
      db.user.findMany({ where: { tenantId: apagar.id }, select: { id: true, name: true, email: true, role: true, active: true }, orderBy: { name: "asc" } }),
      db.user.findMany({ where: { tenantId: renomear.id }, select: { email: true } }),
      db.userTenantAccess.findMany({ where: { user: { tenantId: apagar.id }, tenantId: { not: apagar.id } }, select: { userId: true, tenantId: true } }),
    ]);
    const { soNoApagado, tambemNoMantido } = usuariosDoApagado(doApagado, doMantido.map((u) => u.email));
    console.log(`  ${doApagado.length} usuários; ${tambemNoMantido.length} também têm conta no mantido (mesmo e-mail).`);
    if (soNoApagado.length) {
      console.log("  Só existem no apagado — perdem o acesso:");
      for (const u of soNoApagado) console.log(`    ${u.name} <${u.email}> ${u.role}${u.active ? "" : " (inativo)"}`);
    }
    if (acessos.length) console.log(`  ${acessos.length} acesso(s) de usuário do apagado a outro tenant (user_tenant_access) saem junto.`);

    // ── O que aponta de fora ──
    titulo("O que aponta de fora para o tenant apagado");
    let deFora = 0;
    for (const c of checagensDeFora(grafo, plano, apagar.id)) {
      const n = await contar(db, c.sql);
      if (n === 0) continue;
      deFora += n;
      console.log(`  ✗ ${c.aresta.de}.${c.aresta.colunas.join(",")} → ${c.aresta.para}: ${fmt(n)} linha(s) que ficam (chave do ${c.aresta.origem})`);
    }
    if (deFora > 0) bloqueios.push(`${fmt(deFora)} linha(s) de fora apontam para o tenant apagado (ver acima): reatribua ou apague antes.`);
    else console.log("  Nenhuma chave estrangeira de fora.");

    // Colunas que guardam o id sem chave (o registro da exclusão): ficam soltas, não travam.
    const tabelaDoModelo = new Map([...esquema.modelos.values()].map((m) => [m.nome, m.tabela]));
    const cadastro: Record<Entidade, string> = { Company: "companies", Person: "people", User: "users" };
    for (const entidade of Object.keys(COLUNAS_SOLTAS) as Entidade[]) {
      for (const col of COLUNAS_SOLTAS[entidade]) {
        const tabela = tabelaDoModelo.get(col.modelo);
        if (!tabela || !grafo.tabelas.get(tabela)?.temTenant || !banco.colunas?.get(tabela)?.has(col.coluna)) continue;
        const n = await contar(db, checagemDeColunaSolta(tabela, col.coluna, cadastro[entidade], apagar.id));
        if (n > 0) console.log(`  · ${tabela}.${col.coluna} (sem chave) em outro tenant guarda ${fmt(n)} id(s) do apagado: fica o id solto.`);
      }
    }

    // ── Integrações, tokens e arquivos ──
    titulo("Integrações e tokens do tenant apagado (saem com ele)");
    const integracoes = porTabela.filter((l) => l.a > 0 && PARECE_INTEGRACAO.test(l.tabela));
    if (integracoes.length) for (const l of integracoes) console.log(`  ${l.tabela}: ${fmt(l.a)}`);
    else console.log("  Nenhuma.");
    // As variáveis pelo id (as do slug estão em "O que depende do slug", abaixo).
    const cargaTenant = process.env.CARGA_TENANT_ID?.trim();
    if (cargaTenant) {
      const aponta = cargaTenant === apagar.id ? "  ✗ aponta para o APAGADO" : cargaTenant === renomear.id ? "  ✓ aponta para o mantido (o id não muda)" : "";
      console.log(`  CARGA_TENANT_ID = ${cargaTenant} (id) neste ambiente${aponta}`);
    }

    titulo("Arquivos em disco do tenant apagado (o script não apaga)");
    const raiz = args.storage ?? path.join(process.cwd(), "storage");
    if (existsSync(raiz) && statSync(raiz).isDirectory()) {
      const pastas = pastasDoTenant(raiz, apagar.id);
      if (pastas.length) for (const p of pastas) console.log(`  ${p.pasta}: ${fmt(p.arquivos)} arquivo(s)`);
      else console.log(`  Nenhuma pasta ${apagar.id} em ${raiz}.`);
    } else {
      console.log(`  ${raiz} não existe aqui — rode a prévia onde o volume do app está montado, ou passe --storage <pasta>.`);
    }
    const noBucket = await db.driveFile.count({ where: { tenantId: apagar.id } });
    console.log(noBucket ? `  Arquivos (bucket do R2, ou disco): ${fmt(noBucket)} em drive/${apagar.id}/ — apagar à mão depois.` : "  Arquivos: nenhum guardado neste tenant.");
    const [logos, fotos] = await Promise.all([
      db.company.count({ where: { tenantId: apagar.id, logoUrl: { not: null } } }),
      db.user.count({ where: { tenantId: apagar.id, photoUrl: { not: null } } }),
    ]);
    if (logos || fotos) console.log(`  public/uploads: ${logos} logo(s) de empresa e ${fotos} foto(s) de usuário, pelo id do cadastro.`);

    // ── O que muda no mantido ──
    titulo(`Renomear "${renomear.name}" → "${NOME_NOVO}"`);
    const { muda, naoMuda } = oQueMuda(renomear, novo);
    for (const m of muda) console.log(`  Muda: ${m}`);
    for (const m of naoMuda) console.log(`  Não muda: ${m}`);

    // ── O que depende do slug (19.18) ──
    titulo(`O que depende do slug "${renomear.slug}"`);
    const assuntosComLinkPublico = await semCair(
      db.serviceRequestSubject.count({ where: { tenantId: renomear.id, publicLink: true, active: true } }),
      0,
      "os assuntos do portal do cliente",
    );
    mostrar(
      dependenciasDoSlug({
        antigo: renomear.slug,
        novo: novo.slug,
        slugDoApagado: apagar.slug,
        env: process.env,
        padraoDoCarreiras: SLUG_PADRAO_DA_41,
        assuntosComLinkPublico,
      }),
    );
    console.log("  As variáveis acima são as deste terminal: confira as do app no EasyPanel, que podem ser outras.");

    titulo(`O slug "${renomear.slug}" no código e na documentação`);
    const noCodigo = codigoComOSlug(process.cwd(), renomear.slug);
    if (noCodigo.length === 0) console.log(`  Nenhuma ocorrência em ${PASTAS_DO_CODIGO.join(", ")} (rode a prévia na pasta do repositório).`);
    for (const a of noCodigo.slice(0, 80)) console.log(`  ${a.arquivo}: linha(s) ${a.linhas.slice(0, 12).join(", ")}${a.linhas.length > 12 ? "…" : ""}`);
    if (noCodigo.length > 80) console.log(`  … e mais ${noCodigo.length - 80} arquivo(s).`);
    if (noCodigo.length) console.log("  Padrões, seed, dados de demonstração e textos: trocar num PR à parte, depois da janela (não é preciso para o app no ar, com as variáveis certas).");

    if (args.procurarNoBanco) {
      titulo(`Links com o slug "${renomear.slug}" gravados em texto no banco`);
      const trechos = trechosDeLinkComOSlug(renomear.slug);
      const menor = Math.min(...trechos.map((t) => t.length));
      const colunasDeTexto = await db.$queryRawUnsafe<{ t: string; c: string; tipo: string; tam: unknown }[]>(
        "SELECT TABLE_NAME AS t, COLUMN_NAME AS c, DATA_TYPE AS tipo, CHARACTER_MAXIMUM_LENGTH AS tam FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()",
      );
      const porTabelaDeTexto = new Map<string, string[]>();
      for (const l of colunasDeTexto) {
        if (!TIPOS_DE_TEXTO.has(String(l.tipo).toLowerCase()) || !banco.tabelas.includes(l.t)) continue;
        if (l.tam !== null && numero(l.tam) < menor) continue;
        porTabelaDeTexto.set(l.t, [...(porTabelaDeTexto.get(l.t) ?? []), l.c]);
      }
      let achou = 0;
      for (const [tabela, colunas] of [...porTabelaDeTexto].sort(([a], [b]) => a.localeCompare(b))) {
        try {
          const n = await contar(db, sqlDeProcurarTexto(tabela, colunas, trechos));
          if (n > 0) {
            achou++;
            console.log(`  ${tabela}: ${fmt(n)} linha(s) (colunas: ${colunas.join(", ")})`);
          }
        } catch (e) {
          console.log(`  ${tabela}: não deu para varrer (${e instanceof Error ? e.message.split("\n")[0] : String(e)})`);
        }
      }
      if (achou === 0) console.log(`  Nenhum texto com ${trechos.join(", ")}.`);
    }

    // ── O que depende do CNPJ (19.18) ──
    titulo(`O que depende do CNPJ ${renomear.cnpj ? formatarCnpj(renomear.cnpj) : "(vazio)"}`);
    const documentos = [novo.cnpj, renomear.cnpj?.replace(/\D/g, "")].filter((d): d is string => !!d);
    const [quemRecebe, termo, certificados, empresasDoEscritorio, empresaComONovo, eventosEsocialProntos] = await Promise.all([
      semCair(db.accessAuthorizationGrantee.findUnique({ where: { tenantId: renomear.id }, select: { name: true, cnpj: true } }), null, "quem recebe as autorizações"),
      semCair(db.serproTermo.findUnique({ where: { tenantId: renomear.id }, select: { autor: true, contratante: true } }), null, "o termo do Serpro"),
      semCair(
        db.digitalCertificate.findMany({ where: { tenantId: renomear.id, documento: { in: documentos } }, select: { documento: true, titular: true, expiresAt: true }, orderBy: { expiresAt: "desc" }, take: 20 }),
        [],
        "os certificados",
      ),
      semCair(db.company.findMany({ where: { tenantId: renomear.id, isOfficeCompany: true }, select: { name: true, cnpj: true }, orderBy: { name: "asc" }, take: 20 }), [], "as empresas do escritório"),
      novo.cnpj
        ? semCair(
            db.company.findFirst({ where: { tenantId: renomear.id, cnpj: { in: [novo.cnpj, formatarCnpj(novo.cnpj)] } }, select: { name: true, isOfficeCompany: true } }),
            null,
            "a empresa com o CNPJ novo",
          )
        : Promise.resolve(null),
      semCair(db.dp2EventoEsocial.count({ where: { tenantId: renomear.id, situacao: "PRONTO" } }), 0, "os eventos do eSocial"),
    ]);
    mostrar(
      dependenciasDoCnpj({
        antigo: renomear.cnpj,
        novo: novo.cnpj,
        novoEraDoApagado: !!novo.cnpj && apagar.cnpj?.replace(/\D/g, "") === novo.cnpj,
        quemRecebe: quemRecebe ? { nome: quemRecebe.name, cnpj: quemRecebe.cnpj } : null,
        termo,
        certificados: certificados.map((c) => ({ documento: c.documento, titular: c.titular, validoAte: c.expiresAt.toISOString().slice(0, 10) })),
        empresasDoEscritorio: empresasDoEscritorio.map((e) => ({ nome: e.name, cnpj: e.cnpj })),
        empresaComONovo: empresaComONovo ? { nome: empresaComONovo.name, doEscritorio: empresaComONovo.isOfficeCompany } : null,
        eventosEsocialProntos,
      }),
    );

    if (bloqueios.length) {
      titulo("Não dá para executar");
      for (const b of bloqueios) console.log(`  ✗ ${b}`);
    }
    if (args.modo === "previa") {
      console.log("\nPrévia: nada foi alterado.");
      return;
    }
    if (bloqueios.length) process.exit(1);

    // ── Executar ──
    titulo("Apagando");
    let apagadas = 0;
    for (const p of plano.passos) {
      const feito = await db.$transaction(
        async (tx) => {
          const antes = await contar(tx, sqlDeContar(p.tabela, plano, apagar.id));
          if (antes === 0) return 0;
          for (const coluna of p.anular) {
            const s = sqlDeAnular(p.tabela, coluna, plano, apagar.id);
            await tx.$executeRawUnsafe(s.sql, ...s.params);
          }
          const s = sqlDeApagar(p.tabela, plano, apagar.id);
          const n = await tx.$executeRawUnsafe(s.sql, ...s.params);
          if (n !== antes) throw new Error(`${p.tabela}: contei ${antes} e o DELETE apagou ${n}. Desfeito.`);
          return n;
        },
        { maxWait: 60_000, timeout: 30 * 60_000 },
      );
      if (feito > 0) console.log(`  ${p.tabela.padEnd(44)} ${fmt(feito).padStart(10)}`);
      apagadas += feito;
    }
    console.log(`  ${fmt(apagadas)} linhas apagadas.`);

    // O que sobrou (não deveria nada) antes de tirar o tenant.
    const sobrou: string[] = [];
    for (const p of plano.passos) {
      const n = await contar(db, sqlDeContar(p.tabela, plano, apagar.id));
      if (n > 0) sobrou.push(`${p.tabela}: ${n}`);
    }
    if (sobrou.length) throw new Error(`Sobraram linhas do tenant apagado: ${sobrou.join(", ")}. O tenant não foi apagado nem o outro renomeado.`);

    await db.$transaction(async (tx) => {
      const n = await tx.$executeRawUnsafe(`DELETE FROM \`${TABELA_DO_TENANT}\` WHERE id = ?`, apagar.id);
      if (n !== 1) throw new Error(`O tenant ${apagar.id} não saiu (${n}).`);
    });
    console.log(`  Tenant "${apagar.name}" (${apagar.id}) apagado.`);

    titulo("Renomeando (nome, slug e CNPJ)");
    if (!novo.slug || !novo.cnpj) throw new Error("Sem --novo-slug e --novo-cnpj (o lerArgumentos já devia ter recusado).");
    // De novo, agora sem o tenant apagado: alguém pode ter criado um tenant nesse meio-tempo.
    const restantes = await db.tenant.findMany({ select: { id: true, name: true, slug: true, cnpj: true } });
    const deNovo = conferirNovosDados(novo, { apagar: apagar.id, renomear: renomear.id }, restantes);
    if (deNovo.erros.length) {
      throw new Error(`O tenant ${apagar.id} já saiu, mas o mantido NÃO foi renomeado: ${deNovo.erros.join(" ")} Resolva e faça a troca à mão (docs/TENANTS-UNIFICAR-41.md, "Se der errado").`);
    }
    // O slug antigo fica guardado na mesma transação (08/12/2026, MIG-1195): os
    // links /carreiras/<antigo>/… e /pedido/<antigo>/… redirecionam para o novo.
    const troca = slugsAnterioresDaTroca({ tenantId: renomear.id, antigo: renomear.slug, novo: novo.slug });
    await db.$transaction([
      db.tenantSlugAnterior.deleteMany({ where: { slug: troca.liberar } }),
      ...(troca.guardar
        ? [db.tenantSlugAnterior.upsert({ where: { slug: troca.guardar.slug }, update: { tenantId: troca.guardar.tenantId }, create: troca.guardar })]
        : []),
      db.tenant.update({ where: { id: renomear.id }, data: { name: NOME_NOVO, slug: novo.slug, cnpj: novo.cnpj } }),
    ]);
    const depois = await lerTenant(db, renomear.id);
    console.log(`  ${renomear.id}: "${renomear.name}" → "${depois?.name}"`);
    console.log(`  slug ${renomear.slug} → ${depois?.slug}; CNPJ ${renomear.cnpj ? formatarCnpj(renomear.cnpj) : "vazio"} → ${formatarCnpj(depois?.cnpj)}`);
    if (troca.guardar) console.log(`  Slug anterior guardado: /carreiras/${troca.guardar.slug}/… e /pedido/${troca.guardar.slug}/… redirecionam para ${novo.slug}.`);
    console.log("\nPronto. Agora, na mesma janela: troque as variáveis do slug no EasyPanel e faça o redeploy (docs/TENANTS-UNIFICAR-41.md, seção 5).");
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
