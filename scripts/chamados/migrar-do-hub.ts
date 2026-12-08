// Traz os chamados do 41 Hub para os chamados do Connect (07/12/2026,
// MIG-1189, Notion 07/12 ponto 9): o histórico deixa de morar em
// /chamados/configuracoes/historico (casos para a triagem) e passa a ser a
// lista normal de /chamados, com a marca "Hub". Plano, riscos e o que sai
// depois: docs/CHAMADOS-MIGRACAO-DO-HUB.md.
//
//   1. No banco do Hub, numa pasta vazia fora do repositório:
//        psql "<url do Hub>" -f scripts/chamados/exportar-do-hub.sql
//      (gera chamados-do-hub.json)
//   2. Os arquivos dos anexos: uma cópia da pasta <UPLOAD_DIR do Hub>/tickets.
//   3. Prévia (o padrão; só lê):
//        npx tsx --env-file=.env scripts/chamados/migrar-do-hub.ts --arquivo=C:\pasta\chamados-do-hub.json --anexos=C:\pasta\tickets
//   4. Depois do backup do banco, grava:
//        npx tsx --env-file=.env scripts/chamados/migrar-do-hub.ts --arquivo=… --anexos=… --executar --quem=<seu e-mail no Connect>
//
// Opções:
//   --escritorio=<slug>  o escritório que recebe; sem ela, o de HUB_CHAMADOS_ESCRITORIO.
//   --anexos=<pasta>     a cópia da pasta de anexos do Hub. Sem ela, a execução
//                        pede --sem-anexos (os chamados vêm sem os arquivos).
//   --quem=<e-mail>      quem roda: vai na Auditoria. Obrigatório com --executar.
//
// - Idempotente: cada chamado trazido leva origin "hub" e o id de lá
//   (únicos no escritório). Rodar de novo pula o que já veio; o que falhou
//   (um por vez, cada um na sua transação) vem na próxima.
// - Nada avisa ninguém: os eventos já nascem despachados, sem prazo (SLA) e
//   sem régua. O número (CHA-N) segue o contador do escritório, na ordem de
//   abertura no Hub.
// - Os arquivos dos anexos vão para storage/helpdesk/<escritório>/ da pasta de
//   onde o script roda. Se não for a do servidor, copie essa pasta para o
//   volume do app logo depois (o passo a passo está no documento).

import { readFile, stat } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { Prisma } from "../../src/generated/prisma/client";
import { getPrisma } from "../../src/lib/prisma";
import { configDoHelpdesk } from "../../src/lib/chamados/contexto";
import { prepararCatalogo } from "../../src/lib/chamados/catalogo-servidor";
import { A_CLASSIFICAR, caminhoDaCategoria, categoriasClassificaveis } from "../../src/lib/chamados/catalogo";
import { anexosDoChamado } from "../../src/lib/chamados/armazenamento";
import { ORIGEM_HUB } from "../../src/lib/chamados/historico";
import { ORIGEM_DO_HUB, encerradaNoConnect, lerExportacaoDoHub, planejarMigracao, type ChamadoPlanejado, type PlanoDaMigracao } from "../../src/lib/chamados/migracaoDoHub";
import { proximoNumero } from "../../src/lib/enderecoCurtoNumeracao";
import { isPrismaUniqueError } from "../../src/lib/prismaErrors";
import { logAudit } from "../../src/lib/audit";
import type { AnexoGravado } from "../../src/lib/financeiro/pendencias/armazenamento";

function argumento(nome: string): string | null {
  const achado = process.argv.find((a) => a.startsWith(`--${nome}=`));
  return achado ? achado.slice(nome.length + 3).trim() || null : null;
}
const tem = (flag: string) => process.argv.includes(`--${flag}`);
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

type AnexoNaPasta = { achados: number; faltando: { chamado: string; nome: string }[] };

async function conferirAnexos(plano: PlanoDaMigracao, pasta: string): Promise<AnexoNaPasta> {
  const faltando: AnexoNaPasta["faltando"] = [];
  let achados = 0;
  for (const c of plano.aImportar) {
    for (const a of c.anexos) {
      const ok = await stat(path.join(pasta, a.arquivo)).then((s) => s.isFile()).catch(() => false);
      if (ok) achados++;
      else faltando.push({ chamado: c.hubId, nome: a.nome });
    }
  }
  return { achados, faltando };
}

function imprimirPlano(plano: PlanoDaMigracao, anexos: AnexoNaPasta | null) {
  const linha = (rotulo: string, valor: string | number) => console.log(`  ${rotulo.padEnd(42)} ${valor}`);
  console.log("\nChamados");
  linha("no arquivo", plano.totalNoArquivo);
  linha("cópias que o Connect mandou (ficam fora)", plano.doConnect);
  linha("já importados antes (ficam fora)", plano.jaImportados);
  linha("a importar", plano.aImportar.length);
  for (const [situacao, n] of Object.entries(plano.porSituacao).sort((a, b) => b[1] - a[1])) linha(`  · ${situacao}`, n);
  if (plano.aindaAbertos) linha("ainda abertos no Hub", `${plano.aindaAbertos} (entram abertos, sem prazo; ver o documento)`);
  if (plano.situacoesDesconhecidas.length) linha("situações que o Connect não conhece", `${plano.situacoesDesconhecidas.join(", ")} (entram como Aberto)`);
  if (plano.invalidas) linha("linhas fora da forma (ficam fora)", plano.invalidas);
  console.log("\nCategoria");
  linha("a revisada no histórico da triagem", plano.categorias.revisada);
  linha("a de mesmo caminho do Hub", plano.categorias.pelo_nome);
  linha("A classificar", plano.categorias.a_classificar);
  console.log("\nMensagens e anexos");
  linha("mensagens", `${plano.mensagens.total} (${plano.mensagens.internas} internas)`);
  if (plano.mensagens.semChamado) linha("mensagens de chamado que não veio", plano.mensagens.semChamado);
  linha("anexos", `${plano.anexos.total} (${mb(plano.anexos.bytes)})`);
  if (anexos) {
    linha("  · arquivos achados na pasta", anexos.achados);
    linha("  · arquivos que faltam na pasta", anexos.faltando.length);
    for (const f of anexos.faltando.slice(0, 20)) console.log(`      ${f.chamado}  ${f.nome}`);
    if (anexos.faltando.length > 20) console.log(`      … e mais ${anexos.faltando.length - 20}`);
  } else if (plano.anexos.total) console.log("  (sem --anexos: os arquivos não foram conferidos)");
  console.log(`\nPessoas do Hub sem usuário no Connect: ${plano.pessoasSemUsuario.length}`);
  console.log("  (o nome entra como texto no chamado; responsável sem usuário fica de fora)");
  for (const p of plano.pessoasSemUsuario) {
    const onde = [p.chamados && `${p.chamados} chamado(s)`, p.mensagens && `${p.mensagens} mensagem(ns)`, p.responsavel && `responsável em ${p.responsavel}`, p.anexos && `${p.anexos} anexo(s)`].filter(Boolean).join(", ");
    console.log(`  · ${p.nome} — ${onde}`);
  }
  if (plano.setoresSemPar.length) {
    console.log("\nSetores do Hub sem setor de mesmo nome no Connect (o chamado fica com o nome do Hub):");
    for (const s of plano.setoresSemPar) console.log(`  · ${s.nome} — ${s.chamados} chamado(s)`);
  }
}

async function main() {
  const executar = tem("executar");
  const arquivo = argumento("arquivo");
  const pastaDosAnexos = argumento("anexos");
  const semAnexos = tem("sem-anexos");
  const slug = argumento("escritorio") ?? process.env.HUB_CHAMADOS_ESCRITORIO?.trim() ?? null;
  if (!arquivo) throw new Error("Informe o arquivo exportado: --arquivo=C:\\pasta\\chamados-do-hub.json (gere com scripts/chamados/exportar-do-hub.sql).");
  if (!slug) throw new Error("Informe o escritório: --escritorio=<slug> (ou HUB_CHAMADOS_ESCRITORIO no .env).");

  const exportacao = lerExportacaoDoHub(JSON.parse((await readFile(arquivo, "utf8")).replace(/^\uFEFF/, "")));
  const db = getPrisma();
  try {
    const tenant = await db.tenant.findFirst({ where: { slug }, select: { id: true, name: true } });
    if (!tenant) throw new Error(`Escritório "${slug}" não encontrado.`);
    const tenantId = tenant.id;
    const config = await configDoHelpdesk(tenantId);
    if (!config.enabled) throw new Error("O módulo de chamados está desligado neste escritório.");

    let quem: { id: string } | null = null;
    if (executar) {
      const email = argumento("quem");
      if (!email) throw new Error("Com --executar, diga quem roda: --quem=<seu e-mail no Connect> (vai na Auditoria).");
      quem = await db.user.findFirst({ where: { tenantId, email: email.toLowerCase() }, select: { id: true } });
      if (!quem) throw new Error(`Não há usuário ${email} neste escritório.`);
      // Na execução, o catálogo padrão (com "A classificar") existe antes do plano.
      await prepararCatalogo(tenantId);
    }

    const [usuarios, setores, linhas, revisadas, jaImportados, enviados] = await Promise.all([
      db.user.findMany({ where: { tenantId }, select: { id: true, name: true, email: true, sectors: { select: { sectorCode: true } } } }),
      db.sector.findMany({ where: { tenantId }, select: { code: true, label: true } }),
      db.helpdeskCategory.findMany({ where: { tenantId }, select: { id: true, name: true, parentId: true, active: true } }),
      db.helpdeskHistoricCase.findMany({ where: { tenantId, source: ORIGEM_HUB, status: "CONFIRMADO", finalCategoryId: { not: null } }, select: { externalId: true, finalCategoryId: true } }),
      db.helpdeskTicket.findMany({ where: { tenantId, origin: ORIGEM_DO_HUB, originId: { not: null } }, select: { originId: true } }),
      db.helpdeskTicket.findMany({ where: { tenantId, hubTicketId: { not: null } }, select: { hubTicketId: true } }),
    ]);
    const aClassificar = linhas.find((l) => l.name === A_CLASSIFICAR);
    const plano = planejarMigracao({
      exportacao,
      usuarios: usuarios.map((u) => ({ id: u.id, name: u.name, email: u.email, sectors: u.sectors.map((s) => s.sectorCode).sort() })),
      setores,
      setorDono: config.sectorCode,
      setoresQueAtendem: config.sectorCodes,
      categorias: categoriasClassificaveis(linhas).map((c) => ({ id: c.id, nome: c.name, caminho: caminhoDaCategoria(linhas, c.id) })),
      // Na prévia, num escritório sem o catálogo ainda, o "A classificar" nasce na execução.
      aClassificarId: aClassificar?.id ?? "(A classificar, criada na execução)",
      revisadas: new Map(revisadas.map((r) => [r.externalId, r.finalCategoryId!])),
      jaImportados: new Set(jaImportados.map((t) => t.originId!)),
      enviadosAoHub: new Set(enviados.map((t) => t.hubTicketId!)),
    });

    console.log(`${executar ? "EXECUÇÃO" : "PRÉVIA (nada é gravado)"} — escritório ${tenant.name}`);
    console.log(`Arquivo gerado no Hub em ${exportacao.geradoEm ?? "(sem data)"}`);
    const anexosNaPasta = pastaDosAnexos ? await conferirAnexos(plano, pastaDosAnexos) : null;
    imprimirPlano(plano, anexosNaPasta);

    if (!executar) {
      console.log("\nPara gravar: o mesmo comando com --executar --quem=<seu e-mail no Connect>, depois do backup do banco.");
      return;
    }
    if (!aClassificar) throw new Error("O catálogo dos chamados não tem \"A classificar\". Abra a tela de chamados uma vez e rode de novo.");
    if (plano.anexos.total && !pastaDosAnexos && !semAnexos) {
      throw new Error("Há anexos no arquivo. Informe a pasta com --anexos=<cópia de UPLOAD_DIR/tickets do Hub>, ou confirme sem eles com --sem-anexos.");
    }

    const agora = new Date();
    let importados = 0;
    const repetidos: string[] = [];
    const falhas: { chamado: string; motivo: string }[] = [];
    const anexosFora: { chamado: string; nome: string; motivo: string }[] = [];
    const arquivosGravados: string[] = [];

    for (const c of plano.aImportar) {
      const gravados: { plano: ChamadoPlanejado["anexos"][number]; gravado: AnexoGravado; sha256: string }[] = [];
      if (pastaDosAnexos) {
        for (const a of c.anexos) {
          const bytes = await readFile(path.join(pastaDosAnexos, a.arquivo)).catch(() => null);
          if (!bytes) { anexosFora.push({ chamado: c.hubId, nome: a.nome, motivo: "arquivo não achado na pasta" }); continue; }
          const r = await anexosDoChamado.gravarAnexos(tenantId, [new File([new Uint8Array(bytes)], a.nome, { type: a.tipo || "application/octet-stream" })]);
          if (!r.ok) { anexosFora.push({ chamado: c.hubId, nome: a.nome, motivo: r.erro }); continue; }
          gravados.push({ plano: a, gravado: r.anexos[0], sha256: createHash("sha256").update(bytes).digest("hex") });
        }
      }
      try {
        await db.$transaction(async (tx) => {
          const draftId = randomUUID();
          const ticketId = randomUUID();
          await tx.helpdeskDraft.create({ data: { id: draftId, tenantId, createdById: c.createdById, payload: json({ origem: ORIGEM_DO_HUB, originId: c.hubId }), submittedAt: c.abertoEm, createdAt: c.abertoEm } });
          const number = await proximoNumero(tx, "chamado", tenantId);
          await tx.helpdeskTicket.create({
            data: {
              id: ticketId, tenantId, number, draftId,
              title: c.titulo, description: c.descricao, categoryId: c.categoryId,
              requesterSectorCode: c.requesterSectorCode, handlingSectorCode: c.handlingSectorCode, createdById: c.createdById,
              status: c.status, priority: c.prioridade, requestData: {}, tags: c.tags, approverIds: [], approvalRequired: false, approvalStatus: "NOT_REQUIRED",
              createdAt: c.abertoEm, updatedAt: c.atualizadoEm, closedAt: c.closedAt, finalizedAt: c.finalizedAt, closingCategoryId: c.closingCategoryId,
              origin: ORIGEM_DO_HUB, originId: c.hubId, ...(Object.keys(c.pessoasDoHub).length ? { originPeople: c.pessoasDoHub } : {}),
            },
          });
          if (c.responsaveis.length) {
            await tx.helpdeskAssignee.createMany({ data: c.responsaveis.map((userId) => ({ tenantId, ticketId, userId })) });
            // Visto agora: o chamado antigo não acende o número do menu de quem era responsável.
            await tx.helpdeskTicketView.createMany({ data: c.responsaveis.map((userId) => ({ tenantId, ticketId, userId, viewedAt: agora })) });
          }
          const comentarios = c.mensagens.map((m) => ({ ...m, id: randomUUID() }));
          if (comentarios.length) {
            await tx.helpdeskComment.createMany({ data: comentarios.map((m) => ({ id: m.id, tenantId, ticketId, authorId: m.autorId, requestId: m.requestId, body: m.texto, internal: m.interna, createdAt: m.em })) });
          }
          if (gravados.length) {
            await tx.helpdeskAttachment.createMany({
              data: gravados.map((g) => ({ tenantId, draftId, ticketId, uploadedById: g.plano.autorId, sha256: g.sha256, ...g.gravado, createdAt: g.plano.em })),
            });
          }
          // Os eventos já nascem despachados: nada de aviso nem e-mail pelo que aconteceu no Hub.
          await tx.helpdeskEvent.createMany({
            data: [
              { tenantId, ticketId, actorId: c.createdById, type: "created", data: json({ origem: ORIGEM_DO_HUB }), internal: false, dispatchedAt: agora, createdAt: c.abertoEm },
              ...comentarios.map((m) => ({ tenantId, ticketId, actorId: m.autorId, type: "comment", data: json({ commentId: m.id }), internal: m.interna, dispatchedAt: agora, createdAt: m.em })),
              ...(encerradaNoConnect(c.status) && c.closedAt
                ? [{ tenantId, ticketId, actorId: c.fechadoPorId, type: "status", data: json({ to: c.status, origem: ORIGEM_DO_HUB }), internal: false, dispatchedAt: agora, createdAt: c.closedAt }]
                : []),
            ],
          });
        }, { timeout: 60_000 });
        importados++;
        arquivosGravados.push(...gravados.map((g) => g.gravado.fileUrl));
      } catch (err) {
        await anexosDoChamado.apagarAnexosGravados(gravados.map((g) => g.gravado)).catch(() => {});
        // A unique (escritório, origem, id) recusou: outra rodada trouxe este chamado no meio.
        if (isPrismaUniqueError(err)) repetidos.push(c.hubId);
        else falhas.push({ chamado: c.hubId, motivo: err instanceof Error ? err.message.split("\n").slice(-1)[0].slice(0, 300) : String(err) });
      }
    }

    await logAudit({
      tenantId,
      userId: quem!.id,
      origem: null,
      action: "helpdesk.historico.import",
      entityType: "HelpdeskTicket",
      metadata: { migracao: "chamados do Hub", importados, jaImportados: plano.jaImportados + repetidos.length, falhas: falhas.length, anexosFora: anexosFora.length, arquivo: path.basename(arquivo) },
    });

    console.log(`\nImportados: ${importados} de ${plano.aImportar.length}`);
    if (repetidos.length) console.log(`Já estavam (outra rodada no meio): ${repetidos.length}`);
    if (falhas.length) {
      console.log(`Falharam (rode de novo; os que já vieram são pulados): ${falhas.length}`);
      for (const f of falhas) console.log(`  · ${f.chamado}: ${f.motivo}`);
    }
    if (anexosFora.length) {
      console.log(`Anexos que não vieram: ${anexosFora.length}`);
      for (const a of anexosFora) console.log(`  · ${a.chamado}  ${a.nome}: ${a.motivo}`);
    }
    if (arquivosGravados.length) {
      console.log(`\nArquivos gravados em ${path.join(process.cwd(), "storage", "helpdesk", tenantId)} (${arquivosGravados.length}).`);
      console.log("Se esta não é a pasta do servidor, copie essa pasta para o volume storage/helpdesk do app agora (docs/CHAMADOS-MIGRACAO-DO-HUB.md).");
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
