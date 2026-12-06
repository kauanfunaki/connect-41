// Carga dos contratos do honorário a partir da auditoria de hoje (06/12/2026, MEL-1149).
//
// Para cada empresa da tela Honorários cujo valor a auditoria já dá por conferido (situação
// Lido ou Informado, igual ao do Acessórias), cria o contrato do honorário e a primeira
// vigência ("Valor conferido na auditoria"). A data-base sai do mês do documento do valor (ou
// da data em que foi informado à mão); o índice começa IPCA e o vencimento fica em branco —
// os dois para conferir na tela. Regras em src/lib/honorarios/contrato/regras.ts (planejarCarga).
//
// Nada do Acessórias é lido ao vivo, apagado ou mudado: a carga usa a última conferência
// guardada no Connect. Rode "Conferir no Acessórias" na tela antes, para ela estar em dia.
// Empresa que já tem contrato fica como está: a carga pode ser repetida. Sem `--gravar`, só
// simula.
//
// Opções:
//   --gravar               grava (sem ela, só simula e escreve o relatório)
//   --incluir-diferentes   carrega também o valor do Connect que difere do Acessórias ou não
//                          foi conferido (ele passa a valer e vai para o Acessórias no envio)
//   --relatorio=<arquivo>  onde escrever o relatório (padrão: pasta temporária)
//
// Variáveis de ambiente (nunca por argumento, para não ficarem no histórico do terminal):
//   CARGA_TENANT_ID    o escritório do Connect
//   DATABASE_URL       o banco do Connect (o mesmo do app)
//
// Uso:
//   npx prisma generate
//   npx tsx --env-file=.env scripts/honorarios/carga-dos-contratos.ts [--incluir-diferentes] [--gravar]
//
// O terminal mostra só contagens. O que identifica empresa ou valor vai para o relatório, um
// arquivo local, que não deve ir para o git. Montar a tela Honorários atualiza as leituras
// antigas dos documentos, como abrir a tela faz.

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Prisma } from "../../src/generated/prisma/client";
import { getPrisma } from "../../src/lib/prisma";
import { noEscritorio } from "../../src/lib/honorarios/servidor/contexto";
import { montarRelatorioHonorarios } from "../../src/lib/honorarios/servidor/honorariosService";
import { hojeEmBrasilia, planejarCarga, type MotivoForaDaCarga } from "../../src/lib/honorarios/contrato/regras";

const gravar = process.argv.includes("--gravar");
const incluirDiferentes = process.argv.includes("--incluir-diferentes");
const relatorioArg = process.argv.find((a) => a.startsWith("--relatorio="))?.slice("--relatorio=".length);
// Sem --relatorio, numa pasta temporária própria (mkdtemp: nome imprevisível, só do usuário).
const caminhoDoRelatorio = relatorioArg || join(mkdtempSync(join(tmpdir(), "carga-contratos-honorario-")), "relatorio.json");

const tenantDoAmbiente = process.env.CARGA_TENANT_ID;
if (!tenantDoAmbiente) throw new Error("Defina CARGA_TENANT_ID (o escritório do Connect).");
const tenantId: string = tenantDoAmbiente;
const prisma = getPrisma();
const QUEM = "Carga dos contratos (MEL-1149)";

async function main() {
  if (!(await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } }))) {
    throw new Error("CARGA_TENANT_ID não é um escritório do Connect.");
  }
  const hoje = hojeEmBrasilia();
  const relatorio = await noEscritorio(tenantId, () => montarRelatorioHonorarios());
  if (!relatorio.job) throw new Error("A auditoria ainda não tem varredura concluída: não há valor para carregar.");

  const comContrato = new Set(
    (await prisma.honorarioContrato.findMany({ where: { tenantId }, select: { companyId: true } })).map((c) => c.companyId),
  );

  const planos = relatorio.empresas.map((l) => ({
    linha: l,
    plano: planejarCarga(
      {
        companyId: l.empresa.id,
        situacao: l.situacao,
        valor: l.valor,
        fonte: l.fonte,
        dataDoDocumento: l.documento?.data ?? null,
        caminhoDoDocumento: l.documento ? `${l.documento.nomePasta}/${l.documento.caminhoRelativo}` : null,
        informadoEm: l.manual?.informadoEm ?? null,
        comparacao: l.acessorias.comparacao,
      },
      { jaTemContrato: comContrato.has(l.empresa.id), incluirDiferentes, hoje },
    ),
  }));

  const fora: Record<MotivoForaDaCarga, number> = {
    ja_tem_contrato: 0, sem_valor: 0, pede_acao: 0, distrato: 0, diferente_do_acessorias: 0, nao_conferido: 0,
  };
  const detalhe: { empresa: string; cnpj: string; resultado: string; valor: number | null; desde?: string; mesDataBase?: number }[] = [];
  let gravados = 0;

  for (const { linha, plano } of planos) {
    if (!plano.entra) {
      fora[plano.motivo]++;
      detalhe.push({ empresa: linha.empresa.razaoSocial, cnpj: linha.empresa.cnpj, resultado: `fora: ${plano.motivo}`, valor: linha.valor });
      continue;
    }
    detalhe.push({
      empresa: linha.empresa.razaoSocial, cnpj: linha.empresa.cnpj, resultado: gravar ? "gravado" : "entraria",
      valor: plano.valor, desde: plano.desde, mesDataBase: plano.mesDataBase,
    });
    if (!gravar) continue;
    await prisma.$transaction(async (tx) => {
      // Outra carga ou alguém na tela pode ter criado o contrato no meio: não sobrescreve.
      if (await tx.honorarioContrato.findUnique({ where: { companyId: plano.companyId }, select: { id: true } })) return;
      await tx.honorarioContrato.create({
        data: {
          tenantId,
          companyId: plano.companyId,
          mesDataBase: plano.mesDataBase,
          indice: "IPCA",
          diaVencimento: null,
          decimoTerceiro: false,
          servicos: [],
          observacao: plano.observacao,
          atualizadoPor: QUEM,
          vigencias: {
            create: {
              tenantId,
              valor: new Prisma.Decimal(plano.valor.toFixed(2)),
              desde: new Date(`${plano.desde}T00:00:00Z`),
              motivo: "carga",
              documento: plano.documento?.slice(0, 1000) ?? null,
              registradoPor: QUEM,
            },
          },
        },
      });
      gravados++;
    });
  }

  const entram = planos.filter((p) => p.plano.entra).length;
  writeFileSync(
    caminhoDoRelatorio,
    JSON.stringify({ modo: gravar ? "gravar" : "simular", incluirDiferentes, hoje, contagens: { empresas: planos.length, entram, gravados, fora }, detalhe }, null, 2),
  );

  console.log(`Modo: ${gravar ? "GRAVAR" : "simular"}${incluirDiferentes ? " (incluindo os diferentes do Acessórias)" : ""}`);
  console.log(`Empresas na tela Honorários: ${planos.length}`);
  console.log(`Entram na carga: ${entram}${gravar ? ` (gravados: ${gravados})` : ""}`);
  console.log(
    `Fora: já têm contrato ${fora.ja_tem_contrato} · pedem ação ${fora.pede_acao} · distrato ${fora.distrato} · sem valor ${fora.sem_valor} · diferente do Acessórias ${fora.diferente_do_acessorias} · não conferido ${fora.nao_conferido}`,
  );
  console.log(`Relatório (local, fora do git): ${caminhoDoRelatorio}`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
