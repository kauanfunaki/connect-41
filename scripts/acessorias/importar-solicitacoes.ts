// As solicitações finalizadas do Acessórias nas Transferências (17/12/2026, MIG-1440).
//
// Entram como histórico concluído, com as datas de lá e a marca de que vieram do Acessórias:
// sem notificação, e-mail, tarefa aberta nem prazo. Cada uma guarda o id de origem (único no
// escritório), então rodar de novo pula o que já veio. O que fica de fora sai no relatório, com
// o motivo. Regras: src/lib/transferencias/acessorias/plano.ts. Passo a passo:
// docs/ACESSORIAS-SOLICITACOES.md.
//
// A conexão é a do escritório em Administração › Integrações ("Acessórias — honorários"): o
// token sai do banco, decifrado com SECRETS_ENCRYPTION_KEY, e nunca aparece na tela. No
// Acessórias, só leitura (GET).
//
//   npx prisma generate
//   npx tsx --env-file=.env scripts/acessorias/importar-solicitacoes.ts                (simula)
//   npx tsx --env-file=.env scripts/acessorias/importar-solicitacoes.ts --gravar --quem=<e-mail> --limite=10
//   npx tsx --env-file=.env scripts/acessorias/importar-solicitacoes.ts --gravar --quem=<e-mail>
//
// Opções:
//   --gravar             grava; sem ela, só mede e simula
//   --quem=<e-mail>      quem roda, no Connect (obrigatório com --gravar; vai na Auditoria)
//   --limite=N           grava só N, espalhadas pela lista: a amostra
//   --pular=1,2,3        solicitações que não devem entrar (o número no Acessórias)
//   --setor=<departamento>:<código>   troca o setor de um departamento; pode repetir
//   --aceitar-sem-anexo  entra mesmo que um anexo não baixe, e o relatório diz qual
//   --escritorio=<slug>  quando mais de um escritório tem a integração ligada
//   --pasta=<pasta>      onde guardar a leitura e os relatórios (padrão: .local/acessorias-solicitacoes)
//   --reler              lê tudo de novo, em vez de continuar a leitura guardada
//   --detalhes           na simulação, lê também as mensagens e os anexos, que a listagem não
//                        traz: uma chamada por solicitação (cerca de 85 por minuto). Se cair,
//                        continua de onde parou. A gravação sempre lê o detalhe na hora, porque
//                        o link dos anexos vence
//
// A pasta guarda dado de cliente: fica fora do git. O medicao.json tem só contagens.
//
// Os arquivos vão para o bucket, com as variáveis ARQUIVOS_S3_*, ou para storage/drive da pasta
// de onde o script roda. No segundo caso, copie para o volume do app logo depois.

import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Prisma } from "../../src/generated/prisma/client";
import { logAudit } from "../../src/lib/audit";
import { configDoS3DosArquivos } from "../../src/lib/arquivos/s3.mjs";
import { TAMANHO_MAXIMO_NO_BUCKET, validarArquivoDoDrive } from "../../src/lib/drive/tipoDoArquivo";
import { criarComNumero } from "../../src/lib/enderecoCurtoNumeracao";
import { criarArmazenamento, type AnexoGravado } from "../../src/lib/financeiro/pendencias/armazenamento";
import { ORIGEM_ACESSORIAS } from "../../src/lib/handoffs";
import { normalizarTexto } from "../../src/lib/handoffTemplates";
import { getPrisma } from "../../src/lib/prisma";
import { isPrismaUniqueError } from "../../src/lib/prismaErrors";
import { conexaoDoEscritorio, INTEGRACAO_ACESSORIAS, buscarSolicitacao, listarSolicitacoesFinalizadas, type ConexaoAcessorias } from "../../src/lib/honorarios/servidor/acessoriasClient";
import { criarPlanejador, separar, type AnexoPlanejado, type Autor, type Planejada, type TransferenciaPlanejada } from "../../src/lib/transferencias/acessorias/plano";
import { espalhar, lerSolicitacao, medir, type Recorte, type SolicitacaoDeLa } from "../../src/lib/transferencias/acessorias/solicitacoes";

const GRAVAR = process.argv.includes("--gravar");
const COM_FALTA_DE_ANEXO = process.argv.includes("--aceitar-sem-anexo");
const COM_DETALHES = process.argv.includes("--detalhes");
const argumentos = (nome: string) => process.argv.filter((a) => a.startsWith(`--${nome}=`)).map((a) => a.slice(nome.length + 3).trim()).filter(Boolean);
const argumento = (nome: string) => argumentos(nome)[0] ?? null;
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

/** O conteúdo do arquivo, ou vazio se ele ainda não existe. */
function lerSeHouver(arquivo: string): string {
  try {
    return readFileSync(arquivo, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw e;
  }
}

type Linha = { pagina: number; itens: unknown[] };

/** Lê página a página para o arquivo; se cair, a próxima execução continua da última página guardada. */
async function ler(conexao: ConexaoAcessorias, pasta: string): Promise<SolicitacaoDeLa[]> {
  const arquivo = join(pasta, "leitura.jsonl");
  const pronta = join(pasta, "leitura-completa.txt");
  if (process.argv.includes("--reler")) for (const f of [arquivo, pronta, join(pasta, "detalhes.jsonl")]) rmSync(f, { force: true });
  const guardadas = (): Linha[] => lerSeHouver(arquivo).split("\n").flatMap((l) => {
    try {
      return l ? [JSON.parse(l) as Linha] : [];
    } catch {
      return []; // linha cortada por uma queda: a página é lida de novo
    }
  });

  const feitaEm = lerSeHouver(pronta);
  if (!feitaEm) {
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
  } else console.log(`Usando a leitura de ${feitaEm.slice(0, 10)} (--reler lê de novo).`);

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
  for (const l of lerSeHouver(arquivo).split("\n")) {
    try {
      if (l) {
        const d = JSON.parse(l) as Detalhe;
        lidos.set(d.id, d);
      }
    } catch {
      // linha cortada por uma queda: a solicitação é lida de novo
    }
  }
  if (!COM_DETALHES || GRAVAR) return lidos;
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

// ─── A gravação ─────────────────────────────────────────────────────────────

/** Os arquivos da transferência ficam com os dos Arquivos, até 100 MB também no disco: aqui não há pedido HTTP no meio. */
const armazenamento = criarArmazenamento("drive", { validar: (nome, bytes) => validarArquivoDoDrive(nome, bytes, TAMANHO_MAXIMO_NO_BUCKET), maximoPorEnvio: 1 });

/** Baixa um anexo. O token do Acessórias não vai neste pedido: o link já vem assinado. */
async function baixar(url: string): Promise<Uint8Array> {
  if (!/^https:\/\//i.test(url)) throw new Error("endereço que não é https");
  for (let tentativa = 1; ; tentativa++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (Number(r.headers.get("content-length") ?? 0) > TAMANHO_MAXIMO_NO_BUCKET) return new Uint8Array(0);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (tentativa >= 3) throw e;
      await new Promise((ok) => setTimeout(ok, 1500 * tentativa));
    }
  }
}

type AnexoNoLugar = { plano: AnexoPlanejado; gravado: AnexoGravado };
class AnexoQueNaoVeio extends Error {}

async function guardarAnexos(tenantId: string, t: TransferenciaPlanejada): Promise<{ guardados: AnexoNoLugar[]; fora: string[] }> {
  const guardados: AnexoNoLugar[] = [];
  const fora: string[] = [];
  try {
    for (const plano of t.anexos) {
      let bytes: Uint8Array;
      try {
        bytes = await baixar(plano.url);
      } catch (e) {
        // Sem o arquivo a transferência não entra, para a próxima rodada tentar de novo.
        const motivo = `${plano.nome}: não baixou (${e instanceof Error ? e.message : "erro"})`;
        if (!COM_FALTA_DE_ANEXO) throw new AnexoQueNaoVeio(motivo);
        fora.push(motivo);
        continue;
      }
      const r = await armazenamento.gravarAnexos(tenantId, [{ name: plano.nome, bytes }]);
      // O formato ou o tamanho recusado não muda na próxima: entra sem ele, e o relatório diz.
      if (r.ok) guardados.push({ plano, gravado: r.anexos[0] });
      else fora.push(r.erro);
    }
  } catch (e) {
    await armazenamento.apagarAnexosGravados(guardados.map((g) => g.gravado));
    throw e;
  }
  return { guardados, fora };
}

/** Grava uma transferência inteira numa transação. Nada aqui avisa ninguém: as notificações moram nas ações da tela. */
function gravarTransferencia(tenantId: string, quemRoda: string, t: TransferenciaPlanejada, anexos: readonly AnexoNoLugar[]): Promise<number> {
  const deFora = (a: Autor) => (a.userId ? null : a.nome);
  return criarComNumero("transferencia", tenantId, async (tx, number) => {
    const h = await tx.handoff.create({
      data: {
        tenantId, number, entityType: "COMPANY", entityId: t.companyId,
        origin: ORIGEM_ACESSORIAS, originId: t.originId, originRequester: deFora(t.quemPediu),
        fromSector: t.deSetor, requestedBy: t.quemPediu.userId ?? quemRoda,
        subject: t.assunto, description: t.descricao, details: t.detalhes as unknown as Prisma.InputJsonValue,
        priority: t.prioridade, createdAt: t.abertaEm, updatedAt: t.finalizadaEm,
        sectors: {
          create: {
            tenantId, sectorCode: t.paraSetor, status: "DONE", resolvedAt: t.finalizadaEm, createdAt: t.abertaEm, updatedAt: t.finalizadaEm,
            assignees: { create: t.responsaveis.map((userId) => ({ userId, createdAt: t.abertaEm })) },
          },
        },
      },
      select: { id: true, sectors: { select: { id: true } } },
    });
    await tx.handoffEvent.createMany({
      data: t.eventos.map((e) => ({
        tenantId, handoffId: h.id, handoffSectorId: e.doSetor ? h.sectors[0].id : null,
        type: e.tipo, userId: e.autor.userId ?? quemRoda, originAuthor: deFora(e.autor), body: e.texto, createdAt: e.em,
      })),
    });
    if (anexos.length > 0) {
      await tx.handoffAttachment.createMany({
        data: anexos.map(({ plano, gravado }) => ({ tenantId, handoffId: h.id, uploadedByUserId: plano.autorId, ...gravado, createdAt: plano.em })),
      });
    }
    return number;
  });
}

type LinhaDoRelatorio = { numero: string; situacao: string; motivo: string; assunto: string; empresa: string; transferencia: string; anexos: number; anexosFora: string };

/** CSV para o Excel: ponto e vírgula, com BOM, e sem deixar texto virar fórmula. */
function gravarRelatorio(pasta: string, linhas: readonly LinhaDoRelatorio[]): string {
  const celula = (v: string | number) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
  const cabecalho = ["Nº no Acessórias", "Situação", "Motivo", "Assunto", "Empresa", "Transferência", "Anexos", "Anexos que não vieram"];
  const corpo = linhas.map((l) => [l.numero, l.situacao, l.motivo, l.assunto, l.empresa, l.transferencia, l.anexos, l.anexosFora]);
  const arquivo = join(pasta, `relatorio-${GRAVAR ? "carga" : "simulacao"}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`);
  writeFileSync(arquivo, "\uFEFF" + [cabecalho, ...corpo].map((l) => l.map(celula).join(";")).join("\r\n"));
  return arquivo;
}

/** As que já vieram. A simulação roda também antes da migration, quando a coluna da origem ainda não existe. */
async function trazidasAntes(tenantId: string): Promise<{ originId: string | null; number: number }[]> {
  try {
    return await getPrisma().handoff.findMany({ where: { tenantId, origin: ORIGEM_ACESSORIAS }, select: { originId: true, number: true } });
  } catch (e) {
    const semColuna = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2022";
    if (!semColuna) throw e;
    if (GRAVAR) throw new Error("Falta a migration 20261217190000_transferencias_origem neste banco: rode npx prisma migrate deploy.");
    console.log("\nA migration 20261217190000_transferencias_origem ainda não rodou neste banco: dá para simular, mas não para gravar.");
    return [];
  }
}

const duracao = (ms: number) => (ms < 90_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);

async function importar(tenant: { id: string }, conexao: ConexaoAcessorias, lista: readonly SolicitacaoDeLa[], pasta: string) {
  const prisma = getPrisma();
  const tenantId = tenant.id;
  const [empresas, usuarios, setores, jaVieram] = await Promise.all([
    prisma.company.findMany({ where: { tenantId }, select: { id: true, cnpj: true, externalId: true } }),
    prisma.user.findMany({ where: { tenantId }, select: { id: true, name: true, email: true, originSectorCode: true, sectors: { select: { sectorCode: true }, orderBy: { sectorCode: "asc" } } } }),
    prisma.sector.findMany({ where: { tenantId }, select: { code: true } }),
    trazidasAntes(tenantId),
  ]);
  const codigos = new Set(setores.map((s) => s.code));
  const trocasDeSetor = new Map(argumentos("setor").map((t) => {
    const corte = t.lastIndexOf(":");
    const codigo = t.slice(corte + 1).trim();
    if (corte < 1 || !codigos.has(codigo)) throw new Error(`--setor=${t}: use <departamento>:<código>, com um destes códigos: ${[...codigos].sort().join(", ")}.`);
    return [normalizarTexto(t.slice(0, corte)), codigo] as const;
  }));
  const planejar = criarPlanejador({
    empresas,
    usuarios: usuarios.map((u) => ({ ...u, setores: u.sectors.map((s) => s.sectorCode) })),
    setores: codigos,
    pessoas: lista.flatMap((s) => [s.quemAbriu, s.quemFinalizou]),
    trocasDeSetor,
    pular: new Set(argumentos("pular").flatMap((p) => p.split(",")).map((p) => p.trim())),
  });

  const numeroDe = new Map(jaVieram.map((h) => [h.originId!, h.number]));
  const linhas: LinhaDoRelatorio[] = [];
  const anotar = (s: SolicitacaoDeLa, situacao: string, motivo = "", resto: Partial<LinhaDoRelatorio> = {}) =>
    void linhas.push({ numero: s.id, situacao, motivo, assunto: s.assunto, empresa: s.empresa.nome ?? "", transferencia: "", anexos: anexosDe(s).length, anexosFora: "", ...resto });

  const separadas = separar(lista, planejar, numeroDe);
  for (const s of separadas.jaEstavam) anotar(s, "Já estava", "", { transferencia: `transferencia-${numeroDe.get(s.id)}` });
  for (const f of separadas.fora) anotar(f.solicitacao, "Fora", f.motivo);
  const entram = separadas.entram.map((e) => e.solicitacao);
  const contar = (chaves: readonly string[]) => {
    const c = new Map<string, number>();
    for (const k of chaves) c.set(k, (c.get(k) ?? 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1]);
  };

  console.log(`\n${GRAVAR ? "CARGA" : "SIMULAÇÃO (nada é gravado)"}`);
  console.log(`  Já estavam no Connect: ${numeroDe.size}`);
  console.log(`  ${GRAVAR ? "Vão entrar" : "Entrariam"}: ${entram.length}`);
  for (const [setor, n] of contar(separadas.entram.map((e) => e.setor))) console.log(`    · ${setor}: ${n}`);
  for (const [motivo, n] of contar(separadas.fora.map((f) => f.motivo))) console.log(`  Fora: ${n} · ${motivo}`);
  const testes = entram.filter((s) => /\bteste\b/i.test(s.assunto));
  if (testes.length) console.log(`  Com "teste" no assunto: ${testes.length}. Confira no relatório; para não trazer: --pular=${testes.map((s) => s.id).join(",")}`);

  if (!GRAVAR) {
    const conferir = new Set(testes.map((s) => s.id));
    for (const s of entram) anotar(s, "Entraria", conferir.has(s.id) ? 'Conferir: "teste" no assunto' : "");
    console.log(`\nRelatório: ${gravarRelatorio(pasta, linhas)}`);
    return;
  }

  const email = argumento("quem");
  if (!email) throw new Error("Com --gravar, diga quem roda: --quem=<seu e-mail no Connect> (vai na Auditoria).");
  const quem = usuarios.find((u) => u.email.trim().toLowerCase() === email.toLowerCase());
  if (!quem) throw new Error(`Não há usuário ${email} neste escritório.`);
  const limite = argumento("limite");
  if (limite !== null && !/^[1-9]\d*$/.test(limite)) throw new Error("--limite= pede um número maior que zero.");
  const leva = limite ? espalhar(entram, Number(limite)) : entram;
  const noBucket = configDoS3DosArquivos(process.env) !== null;

  const inicio = Date.now();
  let entraram = 0, arquivos = 0, bytes = 0, falhas = 0, seguidas = 0;
  try {
    for (const [n, daLista] of leva.entries()) {
      try {
        const s = lerSolicitacao(await buscarSolicitacao(conexao, daLista.id));
        if (!s || s.id !== daLista.id) throw new Error("O Acessórias não devolveu o detalhe.");
        // O que foi reaberto lá depois da leitura não é mais histórico.
        const p: Planejada = s.finalizadaEm ? planejar(s) : { ok: false, motivo: "Não está mais finalizada" };
        if (!p.ok) anotar(s, "Fora", p.motivo);
        else {
          const { guardados, fora } = await guardarAnexos(tenantId, p.transferencia);
          try {
            const numero = await gravarTransferencia(tenantId, quem.id, p.transferencia, guardados);
            anotar(s, "Entrou", "", { transferencia: `transferencia-${numero}`, anexosFora: fora.join(" | ") });
            entraram++;
            arquivos += guardados.length;
            bytes += guardados.reduce((t, g) => t + g.gravado.sizeBytes, 0);
          } catch (e) {
            await armazenamento.apagarAnexosGravados(guardados.map((g) => g.gravado));
            // Outra rodada trouxe esta no meio.
            if (!isPrismaUniqueError(e)) throw e;
            anotar(s, "Já estava");
          }
        }
        seguidas = 0;
      } catch (e) {
        falhas++;
        const motivo = e instanceof Error ? e.message.trim().split("\n").slice(-1)[0].slice(0, 300) : String(e);
        anotar(daLista, "Falhou", motivo);
        // Várias seguidas são queda do banco ou do Acessórias, não da solicitação.
        if (++seguidas >= 10 && !(e instanceof AnexoQueNaoVeio)) throw new Error(`10 falhas seguidas, parei. A última: ${motivo}`);
      }
      if ((n + 1) % 25 === 0) console.log(`  ${n + 1} de ${leva.length}; faltam cerca de ${duracao(((Date.now() - inicio) / (n + 1)) * (leva.length - n - 1))}`);
    }
  } finally {
    const passou = Date.now() - inicio;
    if (entraram > 0) {
      await logAudit({ tenantId, userId: quem.id, origem: null, action: "handoff.importar_acessorias", entityType: "Handoff", metadata: { importadas: entraram, anexos: arquivos, falhas } });
    }
    console.log(`\nEntraram ${entraram} de ${leva.length}, com ${arquivos} arquivos (${(bytes / 1024 / 1024).toFixed(1)} MB), em ${duracao(passou)}.`);
    const semAlgum = linhas.filter((l) => l.anexosFora).length;
    if (semAlgum) console.log(`Sem algum anexo: ${semAlgum}. O relatório diz qual e por quê.`);
    if (falhas) console.log(`Falharam e não entraram: ${falhas}. Rode de novo para tentar só essas.`);
    const restam = entram.length - leva.length;
    if (restam > 0 && leva.length > 0) console.log(`Faltam ${restam}: no ritmo desta amostra, cerca de ${duracao((passou / leva.length) * restam)}.`);
    if (arquivos > 0 && !noBucket) {
      console.log(`\nOs arquivos estão em ${resolve("storage/drive", tenantId)}`);
      console.log("Copie essa pasta para o volume storage/drive do app agora: até lá, o download deles não abre (docs/ACESSORIAS-SOLICITACOES.md).");
    }
    console.log(`Relatório: ${gravarRelatorio(pasta, linhas)}`);
  }
}

async function mostrarMedicao(tenantId: string, completas: readonly SolicitacaoDeLa[], detalhes: ReadonlyMap<string, Detalhe>, pasta: string, levou: number) {
  const prisma = getPrisma();
  const [empresas, usuarios] = await Promise.all([
    prisma.company.findMany({ where: { tenantId }, select: { id: true, cnpj: true, externalId: true } }),
    prisma.user.findMany({ where: { tenantId }, select: { email: true } }),
  ]);
  const m = medir(completas, empresas, new Set(usuarios.map((u) => u.email.trim().toLowerCase())));
  const anexos = pesar(detalhes.values());

  tabela("Total", { todas: m.geral }, () => 0);
  tabela("Por ano da finalização", m.porAno, (a, b) => a[0].localeCompare(b[0]));
  tabela("Por departamento", m.porDepartamento, (a, b) => b[1].total - a[1].total);
  if (detalhes.size === 0) console.log("\nMensagens e anexos: a listagem não traz. Rode com --detalhes para contar.");
  else {
    console.log(`\nDetalhe lido de ${detalhes.size} de ${completas.length}`);
    console.log(`Mensagens: ${m.mensagens} (${m.mensagensPrivadas} privadas), em ${m.comInteracoes} solicitações`);
    console.log(`Anexos: ${anexos.total}, ${anexos.totalMB} MB no total, o maior com ${anexos.maiorMB} MB (tamanho conhecido de ${anexos.medidos})`);
  }
  console.log(`Empresas que não estão no Connect: ${m.empresasForaDoConnect}`);
  console.log(`Pessoas que abriram ou finalizaram: ${m.pessoas.total} (${m.pessoas.comUsuario} com usuário no Connect)`);
  console.log(`Leitura: ${duracao(levou)}`);
  writeFileSync(join(pasta, "medicao.json"), JSON.stringify({ em: new Date().toISOString(), ...m, detalhes: detalhes.size, anexos }, null, 2));
}

async function main() {
  const pasta = resolve(argumento("pasta") ?? ".local/acessorias-solicitacoes");
  mkdirSync(pasta, { recursive: true });
  const tenant = await escritorio();
  const conexao = await conexaoDoEscritorio(tenant.id);
  if (!conexao.pronta) throw new Error(conexao.motivo);

  console.log(`Escritório ${tenant.slug}. Lendo as solicitações finalizadas (só leitura)…`);
  const inicio = Date.now();
  const lista = await ler(conexao.conexao, pasta);
  const detalhes = await lerDetalhes(conexao.conexao, lista, pasta);
  const completas = lista.map((s) => lerSolicitacao(detalhes.get(s.id)?.item) ?? s);
  if (!GRAVAR) await mostrarMedicao(tenant.id, completas, detalhes, pasta, Date.now() - inicio);
  await importar(tenant, conexao.conexao, completas, pasta);
}

main()
  .then(() => process.exit(0))
  .catch((e: unknown) => {
    // O erro de conexão do banco pode trazer o endereço com a senha.
    console.error((e instanceof Error ? e.message : String(e)).replace(/(mysql|mariadb):\/\/\S+/gi, "$1://…"));
    process.exit(1);
  });
