// O envio dos eventos do DP 2 ao eSocial pelo Assinador do Connect
// (07/12/2026, funcionalidade-668). MEDIDA TEMPORÁRIA, como o Assinador: o
// navegador pede o lote ao servidor, o Assinador (neste computador, com o
// certificado ligado no CertDigital) assina e envia, e o protocolo e o retorno
// voltam para a fila.
//
// AMBIENTE POR EMPRESA (15/12/2026, FUN-1353): até 14/12 só a produção
// restrita; agora cada empresa escolhe na Configuração do DP (ou no primeiro
// envio) e o Assinador confere que todo evento do lote traz o tpAmb pedido.
// Regras em ambiente.ts.

import { getPrisma } from "@/lib/prisma";
import { EVENTOS_POR_LOTE, GRUPO_DO_EVENTO, type TipoDeEvento } from "./leiaute";
import { documentoDoEmpregador } from "./documentos";
import { registrarRecibo } from "./servidor";
import { ambienteDoXml, NOME_DO_AMBIENTE } from "./ambiente";
import { ambienteDaEmpresa } from "./ambienteServidor";
import type { SaidaPeloEsocial } from "./saidaSemVinculo";

export type Grupo = "1" | "2" | "3";

export type Ocorrencia = { codigo: string | null; descricao: string | null; tipo: string | null; localizacao: string | null };

/** O que fica gravado no evento: o último retorno do eSocial sobre ele. */
export type RetornoGravado = { cdResposta: number; descResposta: string; ocorrencias: Ocorrencia[]; quando: string; doLote?: boolean };

/** totalizadores: o XML de cada S-50xx que voltou com o evento (Assinador 0.2.1, funcionalidade-755). */
export type RetornoDoEvento = { id: string; cdResposta: number; descResposta: string; nrRecibo: string | null; ocorrencias: Ocorrencia[]; totalizadores?: string[] };

export const NOME_DO_GRUPO: Record<Grupo, string> = { "1": "Tabelas", "2": "Não periódicos", "3": "Periódicos" };

/** A ordem das tabelas no envio: o empregador antes de tudo, depois o que depende dele. */
const ORDEM: Partial<Record<TipoDeEvento, number>> = { "S-1000": 0, "S-1005": 1, "S-1020": 2, "S-1070": 3, "S-1010": 4 };

type EventoDaFila = { id: string; tipo: string; idEvento: string; xml: string; situacao: string; createdAt: Date };

/**
 * Os eventos do próximo lote do grupo: os prontos, na ordem do envio, até 50.
 * Enquanto o S-1000 da empresa não foi aceito, ele vai sozinho (o eSocial
 * recusa qualquer outro evento de empregador que ainda não existe).
 */
export function escolherLote(eventos: readonly EventoDaFila[], grupo: Grupo, s1000Aceito: boolean): { ok: true; eventos: EventoDaFila[] } | { ok: false; erro: string } {
  const prontos = eventos
    .filter((e) => e.situacao === "PRONTO" && GRUPO_DO_EVENTO[e.tipo as TipoDeEvento] === grupo)
    .sort((a, b) => (ORDEM[a.tipo as TipoDeEvento] ?? 9) - (ORDEM[b.tipo as TipoDeEvento] ?? 9) || a.createdAt.getTime() - b.createdAt.getTime());
  if (!s1000Aceito) {
    const s1000 = prontos.find((e) => e.tipo === "S-1000");
    if (s1000) return { ok: true, eventos: [s1000] };
    return { ok: false, erro: "Envie primeiro o S-1000 da empresa (nas tabelas) e espere o eSocial aceitar: sem ele, o eSocial recusa os outros eventos." };
  }
  if (!prontos.length) return { ok: false, erro: `Nenhum evento pronto em ${NOME_DO_GRUPO[grupo].toLowerCase()}.` };
  if (grupo === "3") {
    // A ordem dos periódicos (funcionalidade-769, 989): o S-3000 que tira um
    // S-1210 do caminho vai antes (nos não periódicos); depois os S-1200; o
    // S-1210 só com eles aceitos, porque o eSocial confere o pagamento contra o
    // demonstrativo; e o S-1299 junto do S-1210, que seria recusado com o
    // período fechado.
    const emAndamento = (e: EventoDaFila) => e.situacao === "PRONTO" || e.situacao === "ENVIADO";
    if (eventos.some((e) => e.tipo === "S-3000" && emAndamento(e))) {
      return { ok: false, erro: "Envie primeiro as exclusões (S-3000) em não periódicos e consulte o retorno: os periódicos dependem delas." };
    }
    const comRemuneracao = prontos.some((e) => e.tipo === "S-1200");
    const comPagamento = prontos.some((e) => e.tipo === "S-1210");
    const segura = (t: string) => t === "S-1210" || (t === "S-1299" && comPagamento);
    const doLote = comRemuneracao ? prontos.filter((e) => !segura(e.tipo)) : prontos;
    return { ok: true, eventos: doLote.slice(0, EVENTOS_POR_LOTE) };
  }
  return { ok: true, eventos: prontos.slice(0, EVENTOS_POR_LOTE) };
}

/** 201 = sucesso; 202 = sucesso com advertência (Manual do Desenvolvedor, tabela de respostas). */
export const eventoAceito = (r: RetornoDoEvento) => (r.cdResposta === 201 || r.cdResposta === 202) && !!r.nrRecibo;

/** Lote: 101 = aguardando processamento; 201 = processado. O resto é erro do lote inteiro. */
export const LOTE_AGUARDANDO = 101;
export const LOTE_PROCESSADO = 201;
/** Envio: 201 = lote recebido com sucesso. */
export const LOTE_RECEBIDO = 201;

const retornoGravado = (cd: number, desc: string, ocorrencias: Ocorrencia[], doLote = false): RetornoGravado => ({ cdResposta: cd, descResposta: desc, ocorrencias, quando: new Date().toISOString(), ...(doLote ? { doLote } : {}) });

/** Os XML do próximo lote do grupo, para o navegador entregar ao Assinador. */
export async function prepararLote(tenantId: string, companyId: string, grupo: Grupo) {
  const prisma = getPrisma();
  const ambiente = await ambienteDaEmpresa(tenantId, companyId);
  if (!ambiente) return { ok: false as const, erro: "Escolha o ambiente do eSocial desta empresa antes do primeiro envio.", semAmbiente: true as const };
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { kind: true, cnpj: true, cpf: true } });
  // O CNPJ, ou o CPF do empregador pessoa física (doméstico, funcionalidade-777): o Assinador monta o lote com ele.
  const cnpj = empresa ? documentoDoEmpregador(empresa) : null;
  if (!cnpj) return { ok: false as const, erro: "A empresa precisa de CNPJ (ou CPF, se pessoa física) para enviar ao eSocial." };
  const [eventos, s1000] = await Promise.all([
    prisma.dp2EventoEsocial.findMany({ where: { tenantId, companyId, situacao: "PRONTO" }, select: { id: true, tipo: true, idEvento: true, xml: true, situacao: true, createdAt: true } }),
    prisma.dp2EventoEsocial.findFirst({ where: { tenantId, companyId, tipo: "S-1000", situacao: { in: ["ACEITO", "RETIFICADO"] } }, select: { id: true } }),
  ]);
  const lote = escolherLote(eventos, grupo, !!s1000);
  if (!lote.ok) return lote;
  // A troca de ambiente acerta os abertos; um evento de outro ambiente aqui é erro.
  const fora = lote.eventos.find((e) => ambienteDoXml(e.xml) !== ambiente);
  if (fora) return { ok: false as const, erro: `O evento ${fora.tipo} não está no ambiente da empresa (${NOME_DO_AMBIENTE[ambiente]}). Gere de novo ou escolha o ambiente outra vez na Configuração do DP.` };
  // Daqui o lote vai ao Assinador, e a resposta volta pelo navegador: a hora marca
  // que o evento pode já estar no eSocial, e o descarte espera (BUG-1365).
  await prisma.dp2EventoEsocial.updateMany({ where: { tenantId, companyId, id: { in: lote.eventos.map((e) => e.id) }, situacao: "PRONTO" }, data: { enviadoEm: new Date() } });
  return { ok: true as const, cnpj, grupo, ambiente, eventos: lote.eventos.map((e) => ({ eventoId: e.id, id: e.idEvento, tipo: e.tipo, xml: e.xml })) };
}

/** O lote foi recebido: os eventos ficam ENVIADO com o protocolo. */
export async function registrarEnvio(tenantId: string, companyId: string, idsEvento: readonly string[], protocolo: string) {
  const r = await getPrisma().dp2EventoEsocial.updateMany({
    where: { tenantId, companyId, idEvento: { in: [...idsEvento] }, situacao: "PRONTO" },
    data: { situacao: "ENVIADO", protocolo, enviadoEm: new Date(), retorno: retornoGravado(LOTE_RECEBIDO, "Lote recebido. Consulte o retorno em alguns minutos.", []) },
  });
  return r.count;
}

/** O eSocial recusou o lote na recepção: os eventos seguem PRONTO, com o motivo. */
export async function registrarRecusaDoEnvio(tenantId: string, companyId: string, idsEvento: readonly string[], cd: number, desc: string, ocorrencias: Ocorrencia[]) {
  await getPrisma().dp2EventoEsocial.updateMany({
    where: { tenantId, companyId, idEvento: { in: [...idsEvento] }, situacao: "PRONTO" },
    data: { enviadoEm: null, retorno: retornoGravado(cd, desc, ocorrencias, true) },
  });
}

export type ResultadoDoRetorno =
  | { ok: true; situacao: "AGUARDANDO" }
  | { ok: true; situacao: "PROCESSADO"; aceitos: number; rejeitados: number; semRetorno: number; saidas: SaidaPeloEsocial[] }
  | { ok: true; situacao: "LOTE_RECUSADO"; devolvidos: number; motivo: string }
  | { ok: false; erro: string };

/** Aplica a consulta do lote: aceito vira ACEITO com o recibo; rejeitado, REJEITADO com as ocorrências. */
export async function aplicarRetorno(
  tenantId: string,
  companyId: string,
  protocolo: string,
  lote: { cdResposta: number; descResposta: string; ocorrencias: Ocorrencia[]; eventos: RetornoDoEvento[] }
): Promise<ResultadoDoRetorno> {
  const prisma = getPrisma();
  const doLote = await prisma.dp2EventoEsocial.findMany({ where: { tenantId, companyId, protocolo, situacao: "ENVIADO" }, select: { id: true, idEvento: true } });
  if (!doLote.length) return { ok: false, erro: "Nenhum evento enviado com este protocolo está esperando retorno." };
  if (lote.cdResposta === LOTE_AGUARDANDO) return { ok: true, situacao: "AGUARDANDO" };
  if (lote.cdResposta !== LOTE_PROCESSADO) {
    // O lote inteiro voltou com erro: os eventos voltam a PRONTO para enviar de novo.
    await prisma.dp2EventoEsocial.updateMany({
      where: { id: { in: doLote.map((e) => e.id) } },
      data: { situacao: "PRONTO", protocolo: null, enviadoEm: null, retorno: retornoGravado(lote.cdResposta, lote.descResposta, lote.ocorrencias, true) },
    });
    return { ok: true, situacao: "LOTE_RECUSADO", devolvidos: doLote.length, motivo: `${lote.cdResposta} ${lote.descResposta}`.trim() };
  }
  const porId = new Map(lote.eventos.map((e) => [e.id, e]));
  let aceitos = 0;
  let rejeitados = 0;
  let semRetorno = 0;
  const saidas: SaidaPeloEsocial[] = [];
  for (const ev of doLote) {
    const r = porId.get(ev.idEvento);
    if (!r) {
      semRetorno++;
      continue;
    }
    const gravado = retornoGravado(r.cdResposta, r.descResposta, r.ocorrencias);
    if (eventoAceito(r)) {
      const ok = await registrarRecibo(tenantId, ev.id, r.nrRecibo!);
      if (ok.ok) {
        await prisma.dp2EventoEsocial.update({ where: { id: ev.id }, data: { retorno: gravado } });
        aceitos++;
        if (ok.saida) saidas.push(ok.saida);
        continue;
      }
    }
    await prisma.dp2EventoEsocial.update({ where: { id: ev.id }, data: { situacao: "REJEITADO", retorno: gravado } });
    rejeitados++;
  }
  return { ok: true, situacao: "PROCESSADO", aceitos, rejeitados, semRetorno, saidas };
}

/** Os protocolos com eventos ainda esperando o retorno. */
export async function lotesEsperandoRetorno(tenantId: string, companyId: string) {
  const enviados = await getPrisma().dp2EventoEsocial.findMany({
    where: { tenantId, companyId, situacao: "ENVIADO", protocolo: { not: null } },
    select: { protocolo: true, enviadoEm: true, tipo: true },
    orderBy: { enviadoEm: "asc" },
  });
  const lotes = new Map<string, { protocolo: string; enviadoEm: Date | null; eventos: number; tipos: Set<string> }>();
  for (const e of enviados) {
    const l = lotes.get(e.protocolo!) ?? { protocolo: e.protocolo!, enviadoEm: e.enviadoEm, eventos: 0, tipos: new Set<string>() };
    l.eventos++;
    l.tipos.add(e.tipo);
    lotes.set(e.protocolo!, l);
  }
  return [...lotes.values()].map((l) => ({ protocolo: l.protocolo, enviadoEm: l.enviadoEm?.toISOString() ?? null, eventos: l.eventos, tipos: [...l.tipos].sort() }));
}
