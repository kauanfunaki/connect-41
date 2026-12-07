// Leitura e escrita das integrações do cliente.
//
// Separado de `catalogo.ts` (declaração) e `execucao.ts` (regra pura). Aqui só
// o que toca banco e cifra — e a única porta que encerra uma execução.

import { getPrisma } from "@/lib/prisma";
import { encryptSecret, decryptSecret, VARIAVEL_DA_CHAVE } from "@/lib/crypto";
import {
  INTEGRATION_CATALOG,
  integracaoDoCatalogo,
  camposFaltando,
  mesclarConfig,
  configParaTela,
  segredosPreenchidos,
  type IntegracaoDef,
} from "./catalogo";
import {
  finalizarExecucao,
  saudeDaIntegracao,
  type ContadoresDaExecucao,
  type DesfechoDaExecucao,
  type Saude,
} from "./execucao";

/**
 * A configuração guardada não abre com a chave dos segredos (MEL-1157,
 * 07/12/2026). Até aqui `lerConfig` devolvia `{}` em silêncio: a integração
 * aparecia "incompleta", e um "Salvar" mesclava com `{}` e apagava a
 * configuração antiga, que voltaria a abrir com a chave certa.
 */
export class ConfigIlegivel extends Error {
  constructor() {
    super(`A configuração guardada desta integração não abre com a chave atual (${VARIAVEL_DA_CHAVE}). Nada foi apagado: confira a chave no servidor antes de salvar de novo.`);
    this.name = "ConfigIlegivel";
  }
}

/**
 * A configuração decifrada.
 *
 * **Só chamada no servidor, e o retorno não vai para a tela.** Quem desenha a
 * tela usa `listarIntegracoes`, que já devolve a versão sem segredo.
 *
 * Lança `ConfigIlegivel` quando o valor não abre (chave errada ou trocada sem a
 * anterior): quem lê falha à vista, e ninguém grava por cima. JSON que abre mas
 * não é objeto continua valendo como vazio.
 */
export function lerConfig(configEnc: string): Record<string, string> {
  if (!configEnc) return {};
  let texto: string;
  try {
    texto = decryptSecret(configEnc);
  } catch (err) {
    console.error("[integracoes] configuração que não abre:", err instanceof Error ? err.message : err);
    throw new ConfigIlegivel();
  }
  let objeto: unknown;
  try {
    objeto = JSON.parse(texto);
  } catch {
    return {};
  }
  if (objeto === null || typeof objeto !== "object") return {};
  const saida: Record<string, string> = {};
  for (const [k, v] of Object.entries(objeto as Record<string, unknown>)) {
    if (typeof v === "string") saida[k] = v;
  }
  return saida;
}

/**
 * Para as telas que listam: a configuração, ou o erro de chave no lugar dela
 * (MEL-1157). A lista abre, com o erro à vista na linha; só quem grava recusa.
 */
export function lerConfigParaATela(configEnc: string): { config: Record<string, string>; erro: string | null } {
  try {
    return { config: lerConfig(configEnc), erro: null };
  } catch (err) {
    if (err instanceof ConfigIlegivel) return { config: {}, erro: err.message };
    throw err;
  }
}

export type IntegracaoNaTela = {
  code: string;
  label: string;
  vendor: string;
  natureza: IntegracaoDef["natureza"];
  sectorCode: string | null;
  description: string;
  campos: IntegracaoDef["campos"];
  /** Existe conexão gravada para este código? */
  conectada: boolean;
  id: string | null;
  instanceKey: string;
  nomeDoCliente: string | null;
  enabled: boolean;
  saude: Saude;
  lastRunAt: Date | null;
  lastError: string | null;
  /** Valores para o formulário — segredo sempre vazio. */
  valores: Record<string, string>;
  /** Quais segredos já estão guardados, para a tela escrever "preenchido". */
  segredosGuardados: string[];
  faltando: string[];
  /** Caminho do webhook desta conexão, já com o id. Nulo sem conexão ou sem webhook. */
  caminhoDoWebhook: string | null;
  /** A configuração guardada não abre com a chave atual (MEL-1157): a mensagem, ou null. */
  erroDaConfig: string | null;
};

/**
 * O catálogo inteiro com o estado de cada um no tenant.
 *
 * Devolve **todas** as integrações do catálogo, conectadas ou não — é o que
 * permite a mesma consulta servir a vitrine ("o que dá para ligar") e a lista
 * de conexões ("o que está ligado"). Duas consultas para isso discordariam no
 * instante em que alguém conectasse algo entre as duas.
 */
export async function listarIntegracoes(
  tenantId: string,
  agora: Date
): Promise<IntegracaoNaTela[]> {
  const prisma = getPrisma();
  const conexoes = await prisma.tenantIntegration.findMany({
    where: { tenantId },
    orderBy: [{ integrationCode: "asc" }, { instanceKey: "asc" }],
  });

  const porCodigo = new Map<string, (typeof conexoes)[number]>();
  for (const c of conexoes) {
    // A primeira instância representa o código na vitrine; as demais aparecem
    // na tela de conexões, quando ela existir. Conta **de empresa**
    // (`empresa:{id}`, o Omie por cliente do BPO) tem seção própria: se ela
    // representasse o código aqui, salvar o card genérico sobrescreveria a
    // chave daquela empresa.
    if (c.instanceKey.startsWith("empresa:")) continue;
    if (!porCodigo.has(c.integrationCode)) porCodigo.set(c.integrationCode, c);
  }

  return INTEGRATION_CATALOG.map((def) => integracaoParaTela(def, porCodigo.get(def.code) ?? null, agora));
}

/** As colunas de `TenantIntegration` que a tela lê. */
type ConexaoGravada = {
  id: string;
  instanceKey: string;
  label: string | null;
  enabled: boolean;
  configEnc: string;
  lastRunAt: Date | null;
  lastError: string | null;
};

/** Uma conexão (ou a falta dela) na forma da tela, sem segredo. */
function integracaoParaTela(def: IntegracaoDef, conexao: ConexaoGravada | null, agora: Date): IntegracaoNaTela {
  // A configuração que não abre aparece como erro na tela, e não como "falta
  // preencher" (MEL-1157): a tela abre, e o salvar recusa (salvarIntegracao).
  const { config, erro: erroDaConfig } = conexao ? lerConfigParaATela(conexao.configEnc) : { config: {}, erro: null };
  return {
    code: def.code,
    label: def.label,
    vendor: def.vendor,
    natureza: def.natureza,
    sectorCode: def.sectorCode,
    description: def.description,
    campos: def.campos,
    conectada: conexao !== null,
    id: conexao?.id ?? null,
    instanceKey: conexao?.instanceKey ?? "default",
    nomeDoCliente: conexao?.label ?? null,
    enabled: conexao?.enabled ?? false,
    saude: saudeDaIntegracao(
      {
        enabled: conexao?.enabled ?? false,
        lastRunAt: conexao?.lastRunAt ?? null,
        lastError: conexao?.lastError ?? null,
      },
      agora
    ),
    lastRunAt: conexao?.lastRunAt ?? null,
    lastError: conexao?.lastError ?? null,
    valores: configParaTela(def, config),
    segredosGuardados: segredosPreenchidos(def, config),
    faltando: erroDaConfig ? [] : camposFaltando(def, config),
    caminhoDoWebhook:
      conexao && def.caminhoDoWebhook ? def.caminhoDoWebhook.replace("{id}", conexao.id) : null,
    erroDaConfig,
  };
}

/**
 * Uma conexão pelo id, na forma da tela — a página de um número do WhatsApp
 * (02/12/2026, FUN-966), que pode ter mais de uma conexão do mesmo código.
 * `null` = não existe, é de outro escritório ou o código saiu do catálogo.
 */
export async function integracaoDaConexao(tenantId: string, id: string, agora: Date): Promise<IntegracaoNaTela | null> {
  const conexao = await getPrisma().tenantIntegration.findFirst({ where: { id, tenantId } });
  const def = conexao ? integracaoDoCatalogo(conexao.integrationCode) : null;
  return conexao && def ? integracaoParaTela(def, conexao, agora) : null;
}

/**
 * Um código ainda sem conexão gravada, na forma da tela: o "Conectar". Se a
 * conexão padrão do código já existe, devolve ela — salvar grava na mesma.
 */
export async function integracaoDoCodigo(tenantId: string, code: string, agora: Date): Promise<IntegracaoNaTela | null> {
  const def = integracaoDoCatalogo(code);
  if (!def) return null;
  const conexao = await getPrisma().tenantIntegration.findUnique({
    where: { tenantId_integrationCode_instanceKey: { tenantId, integrationCode: code, instanceKey: "default" } },
  });
  return integracaoParaTela(def, conexao, agora);
}

export type ResultadoDeSalvar = { ok: true; id: string } | { ok: false; erro: string };

/**
 * Cria ou atualiza uma conexão.
 *
 * A mescla com o que já estava salvo acontece **antes** de cifrar — é ela que
 * impede que editar o rótulo apague a senha (ver `mesclarConfig`).
 */
export async function salvarIntegracao(params: {
  tenantId: string;
  code: string;
  instanceKey?: string;
  label?: string | null;
  enabled?: boolean;
  campos: Record<string, unknown>;
  /**
   * Conferência própria da integração, sobre a configuração já mesclada (o
   * certificado novo com a senha guardada, por exemplo). Devolve o erro, ou null.
   * Pode devolver também a configuração ajustada, que é a que se grava: o
   * e-CNPJ em formato antigo, convertido para o moderno (20/10/2026).
   */
  validar?: (config: Record<string, string>) => string | null | { config: Record<string, string> };
}): Promise<ResultadoDeSalvar> {
  const def = integracaoDoCatalogo(params.code);
  if (!def) return { ok: false, erro: "Integração desconhecida." };

  const prisma = getPrisma();
  const instanceKey = params.instanceKey?.trim() || "default";

  const existente = await prisma.tenantIntegration.findUnique({
    where: {
      tenantId_integrationCode_instanceKey: {
        tenantId: params.tenantId,
        integrationCode: params.code,
        instanceKey,
      },
    },
    select: { id: true, configEnc: true },
  });

  // Configuração que não abre: recusa, em vez de mesclar com {} e gravar por
  // cima da antiga (MEL-1157).
  let atual: Record<string, string>;
  try {
    atual = existente ? lerConfig(existente.configEnc) : {};
  } catch (err) {
    if (err instanceof ConfigIlegivel) return { ok: false, erro: err.message };
    throw err;
  }
  let config = mesclarConfig(def, atual, params.campos);
  const conferido = params.validar?.(config);
  if (typeof conferido === "string") return { ok: false, erro: conferido };
  if (conferido) config = conferido.config;

  const faltando = camposFaltando(def, config);
  // Ligar com credencial faltando produziria um 401 que parece problema do
  // terceiro. Guardar desligada é permitido — é o rascunho.
  if (params.enabled && faltando.length > 0) {
    return { ok: false, erro: `Preencha antes de ligar: ${faltando.join(", ")}` };
  }

  const configEnc = encryptSecret(JSON.stringify(config));

  const gravado = await prisma.tenantIntegration.upsert({
    where: {
      tenantId_integrationCode_instanceKey: {
        tenantId: params.tenantId,
        integrationCode: params.code,
        instanceKey,
      },
    },
    create: {
      tenantId: params.tenantId,
      integrationCode: params.code,
      instanceKey,
      label: params.label ?? null,
      enabled: params.enabled ?? false,
      configEnc,
    },
    update: {
      label: params.label ?? null,
      ...(params.enabled === undefined ? {} : { enabled: params.enabled }),
      configEnc,
    },
    select: { id: true },
  });

  return { ok: true, id: gravado.id };
}

/** Abre uma execução. O par obrigatório é `encerrarExecucao`. */
export async function abrirExecucao(params: {
  tenantId: string;
  integrationId: string;
  trigger?: "CRON" | "MANUAL" | "WEBHOOK";
}): Promise<string> {
  const prisma = getPrisma();
  const run = await prisma.integrationRun.create({
    data: {
      tenantId: params.tenantId,
      integrationId: params.integrationId,
      trigger: params.trigger ?? "CRON",
    },
    select: { id: true },
  });
  return run.id;
}

/**
 * Encerra uma execução — **o único caminho**.
 *
 * Grava a linha da execução e o espelho da integração na mesma transação. É
 * aqui que mora a regra que já custou um dia: sucesso limpa `lastError`,
 * inclusive quando a rodada não encontrou nada para fazer.
 *
 * Ter uma função só é o que torna a regra verdadeira sem depender de ninguém
 * lembrar dela no cron seguinte.
 */
export async function encerrarExecucao(params: {
  runId: string;
  integrationId: string;
  desfecho: DesfechoDaExecucao;
  avanco?: { cursor?: string | null; watermark?: string | null };
  agora?: Date;
}): Promise<void> {
  const prisma = getPrisma();
  const gravacao = finalizarExecucao(
    params.desfecho,
    params.agora ?? new Date(),
    params.avanco
  );

  await prisma.$transaction(async (tx) => {
    await tx.integrationRun.update({
      where: { id: params.runId },
      data: {
        finishedAt: gravacao.run.finishedAt,
        ok: gravacao.run.ok,
        error: gravacao.run.error,
        counters: gravacao.run.counters ?? undefined,
      },
    });
    await tx.tenantIntegration.update({
      where: { id: params.integrationId },
      data: gravacao.integracao,
    });
  });
}

/**
 * Roda uma função dentro de uma execução, encerrando dos dois jeitos.
 *
 * É o açúcar que faz o caminho certo ser o mais curto: quem chama não tem como
 * esquecer de encerrar, nem de limpar o erro no sucesso. Exceção vira falha
 * gravada e é re-lançada, para o chamador decidir se o laço continua.
 */
export async function executar<T>(
  params: {
    tenantId: string;
    integrationId: string;
    trigger?: "CRON" | "MANUAL" | "WEBHOOK";
  },
  corpo: () => Promise<{ resultado: T; counters?: ContadoresDaExecucao; cursor?: string | null; watermark?: string | null }>
): Promise<T> {
  const runId = await abrirExecucao(params);
  try {
    const { resultado, counters, cursor, watermark } = await corpo();
    await encerrarExecucao({
      runId,
      integrationId: params.integrationId,
      desfecho: { ok: true, counters },
      avanco: { cursor, watermark },
    });
    return resultado;
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : "falha desconhecida";
    await encerrarExecucao({
      runId,
      integrationId: params.integrationId,
      desfecho: { ok: false, erro: mensagem },
    });
    throw err;
  }
}
