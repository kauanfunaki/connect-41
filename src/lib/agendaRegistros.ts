// O registro da Agenda (04/12/2026, FUN-1039, pedido do Kauan): compromisso ou
// anotação marcado à mão — a visita, o plantão, a consulta —, sem convite nem
// link de chamada. Não é a reunião (Meeting): ela exige provedor, link e evento
// do Google/Microsoft, e é lida no Início, nos alertas, na IA da empresa e nas
// vagas.
//
// Dois jeitos de ver:
// - "setor" (público para o setor): as pessoas do setor veem, pela MESMA régua
//   de setor dos prazos da Agenda (`scopedSectors`): com setor ativo, só os
//   dele; o administrador sem setor ativo vê todos; os demais, os setores dele.
// - "privado": só quem criou vê, em qualquer setor ativo.
// Só quem criou muda ou apaga, e só o público entra na auditoria.
//
// Aqui só as regras puras (sem Prisma), para os componentes de cliente e os
// testes. A busca está em agendaRegistrosServidor.ts; as ações, em
// src/app/(app)/agenda/registros-actions.ts.

import { addDaysToKey, saoPauloDateTimeToUtc, saoPauloParts } from "@/lib/agenda";
import { parseSaoPauloDateTimeLocal } from "@/lib/datetime";
import { canAct, isFullWrite } from "@/lib/auth/papeis";
import type { UserRole } from "@/generated/prisma/enums";
import type { PrazoBruto } from "@/lib/prazosDaAgendaRegras";

export type VisibilidadeDoRegistro = "setor" | "privado";

export const TITULO_MAX = 180;
export const ANOTACAO_MAX = 5000;

export function ehVisibilidade(valor: unknown): valor is VisibilidadeDoRegistro {
  return valor === "setor" || valor === "privado";
}

// ─── Quem vê ────────────────────────────────────────────────────────────────

/**
 * Quem está olhando: `setores` é o recorte de leitura do setor
 * (`scopedSectors(ctx)`) — `null` vê todos os setores (administrador sem setor
 * ativo), `[]` não vê setor nenhum.
 */
export type QuemVeORegistro = { tenantId: string; userId: string; setores: readonly string[] | null };

type RegistroParaVer = { visibilidade: string; sectorCode: string | null; createdByUserId: string };

/** O privado só para quem criou; o público, para quem alcança o setor dele. */
export function podeVerRegistro(r: RegistroParaVer, q: Omit<QuemVeORegistro, "tenantId">): boolean {
  if (r.visibilidade === "privado") return r.createdByUserId === q.userId;
  if (r.visibilidade !== "setor" || !r.sectorCode) return false;
  return q.setores === null || q.setores.includes(r.sectorCode);
}

/** A mesma regra de `podeVerRegistro`, como filtro do Prisma. */
export function ondeOsRegistrosVisiveis(q: QuemVeORegistro) {
  const meusPrivados = { visibilidade: "privado", createdByUserId: q.userId };
  if (q.setores === null) return { tenantId: q.tenantId, OR: [meusPrivados, { visibilidade: "setor", sectorCode: { not: null } }] };
  if (q.setores.length === 0) return { tenantId: q.tenantId, ...meusPrivados };
  return { tenantId: q.tenantId, OR: [meusPrivados, { visibilidade: "setor", sectorCode: { in: [...q.setores] } }] };
}

// ─── Quem registra ──────────────────────────────────────────────────────────

type QuemRegistra = { role: UserRole; sectors: readonly string[]; subscriptionReadOnly: boolean };

/**
 * Quem cria registro: quem age no Connect (a Diretoria, só leitura, não) e com
 * a assinatura em dia — o privado não mexe em ninguém, mas é escrita.
 */
export function podeRegistrar(q: Pick<QuemRegistra, "role" | "subscriptionReadOnly">): boolean {
  return !q.subscriptionReadOnly && canAct(q.role);
}

/**
 * Os setores para os quais a pessoa marca um registro público: os dela, entre
 * os ativos do escritório (a régua do `canActOnSector`); o administrador, todos
 * os ativos. Na ordem dos ativos.
 */
export function setoresParaRegistrar(q: QuemRegistra, ativos: readonly string[]): string[] {
  if (!podeRegistrar(q)) return [];
  if (isFullWrite(q.role)) return [...ativos];
  return ativos.filter((s) => q.sectors.includes(s));
}

/** O setor que a janela traz marcado: o ativo, se a pessoa registra nele; senão o primeiro. */
export function setorPadraoDoRegistro(setores: readonly string[], ativo: string | null): string | null {
  if (ativo && setores.includes(ativo)) return ativo;
  return setores[0] ?? null;
}

// ─── O formulário ───────────────────────────────────────────────────────────

export type CamposDoRegistro = {
  titulo?: string | null;
  /** "on" quando marcado. */
  diaInteiro?: string | null;
  /** "AAAA-MM-DD" — só no dia inteiro. */
  dia?: string | null;
  /** "AAAA-MM-DDTHH:mm", horário de Brasília. */
  inicio?: string | null;
  fim?: string | null;
  visibilidade?: string | null;
  setor?: string | null;
  anotacao?: string | null;
  companyId?: string | null;
};

export type DadosDoRegistro = {
  titulo: string;
  anotacao: string | null;
  inicio: Date;
  fim: Date | null;
  diaInteiro: boolean;
  visibilidade: VisibilidadeDoRegistro;
  sectorCode: string | null;
  companyId: string | null;
};

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const DIA_E_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/**
 * Lê e valida o formulário do registro — o servidor confere tudo de novo,
 * mesmo o que a janela já barra. `setoresPermitidos` são os de
 * `setoresParaRegistrar`.
 */
export function lerRegistro(c: CamposDoRegistro, setoresPermitidos: readonly string[]): { dados: DadosDoRegistro } | { erro: string } {
  const titulo = (c.titulo ?? "").trim();
  if (!titulo) return { erro: "Dê um título ao registro." };
  if (titulo.length > TITULO_MAX) return { erro: `O título passa de ${TITULO_MAX} caracteres.` };

  const anotacao = (c.anotacao ?? "").trim();
  if (anotacao.length > ANOTACAO_MAX) return { erro: `A anotação passa de ${ANOTACAO_MAX} caracteres.` };

  const diaInteiro = c.diaInteiro === "on" || c.diaInteiro === "true";
  let inicio: Date;
  let fim: Date | null = null;
  if (diaInteiro) {
    const dia = (c.dia ?? "").trim();
    if (!DIA.test(dia)) return { erro: "Escolha o dia." };
    inicio = saoPauloDateTimeToUtc(dia, 0, 0);
  } else {
    const ini = (c.inicio ?? "").trim();
    const fi = (c.fim ?? "").trim();
    if (!DIA_E_HORA.test(ini)) return { erro: "Escolha a data e a hora do início." };
    if (!DIA_E_HORA.test(fi)) return { erro: "Escolha a data e a hora do fim." };
    inicio = parseSaoPauloDateTimeLocal(ini);
    fim = parseSaoPauloDateTimeLocal(fi);
    if (Number.isNaN(fim.getTime())) return { erro: "Data ou hora inválida." };
    if (fim <= inicio) return { erro: "O fim precisa ser depois do início." };
  }
  if (Number.isNaN(inicio.getTime())) return { erro: "Data ou hora inválida." };

  const visibilidade = c.visibilidade;
  if (!ehVisibilidade(visibilidade)) return { erro: "Escolha quem vê: o setor ou só você." };
  let sectorCode: string | null = null;
  if (visibilidade === "setor") {
    const setor = (c.setor ?? "").trim();
    if (!setor) return { erro: "Escolha o setor que vê o registro." };
    if (!setoresPermitidos.includes(setor)) return { erro: "Você não registra para esse setor." };
    sectorCode = setor;
  }

  const companyId = (c.companyId ?? "").trim() || null;
  return { dados: { titulo, anotacao: anotacao || null, inicio, fim, diaInteiro, visibilidade, sectorCode, companyId } };
}

// ─── Na Agenda e no Meu dia ─────────────────────────────────────────────────

/** O registro como a tela recebe: o bastante para mostrar, abrir e editar. */
export type RegistroDaAgenda = {
  id: string;
  titulo: string;
  anotacao: string | null;
  /** ISO, instante. */
  inicio: string;
  /** ISO, instante; nulo no dia inteiro. */
  fim: string | null;
  diaInteiro: boolean;
  visibilidade: VisibilidadeDoRegistro;
  sectorCode: string | null;
  empresa: { id: string; nome: string } | null;
  /** Quem criou. */
  autor: string;
  /** Foi quem está olhando que criou: pode mudar e apagar. */
  meu: boolean;
};

/** "10:00" de um instante, no horário de Brasília. */
export function horaDoInstante(iso: string): string {
  const { hour, minute } = saoPauloParts(new Date(iso));
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** "10:00–11:30", ou "Dia inteiro". */
export function horarioDoRegistro(r: Pick<RegistroDaAgenda, "inicio" | "fim" | "diaInteiro">): string {
  if (r.diaInteiro) return "Dia inteiro";
  return r.fim ? `${horaDoInstante(r.inicio)}–${horaDoInstante(r.fim)}` : horaDoInstante(r.inicio);
}

/** "AAAA-MM-DD" do começo, no calendário de Brasília. */
export function diaDoRegistro(r: Pick<RegistroDaAgenda, "inicio">): string {
  return saoPauloParts(new Date(r.inicio)).dateKey;
}

/** A janela de busca dos registros de `de` a `ate` (dias de Brasília, inclusive). */
export function janelaDosRegistros(de: string, ate: string): { gte: Date; lt: Date } {
  return { gte: saoPauloDateTimeToUtc(de, 0, 0), lt: saoPauloDateTimeToUtc(addDaysToKey(ate, 1), 0, 0) };
}

/** "Só você vê" no privado; "Setor · Quem criou" no público. */
export function quemDoRegistro(r: Pick<RegistroDaAgenda, "visibilidade" | "autor">, rotuloDoSetor?: string): string {
  if (r.visibilidade === "privado") return "Só você vê";
  return [rotuloDoSetor, r.autor].filter(Boolean).join(" · ");
}

/**
 * O registro como um prazo da fonte "Agenda": no dia em que começa, com o
 * horário, a empresa e quem criou na segunda linha. O link leva ao dia na
 * Agenda (o Meu dia não abre a janela do registro).
 */
export function prazoDoRegistro(r: RegistroDaAgenda): PrazoBruto {
  const dia = diaDoRegistro(r);
  return {
    chave: `registro-${r.id}`,
    dia,
    tipo: "registro",
    titulo: r.titulo,
    detalhe: [horarioDoRegistro(r), r.empresa?.nome, quemDoRegistro(r)].filter(Boolean).join(" · "),
    setor: r.sectorCode ?? "",
    href: `/agenda?view=dia&date=${dia}`,
    registro: r,
  };
}

/** Para a janela de edição: "AAAA-MM-DDTHH:mm" de Brasília. */
export function dataHoraLocal(iso: string): string {
  const { dateKey, hour, minute } = saoPauloParts(new Date(iso));
  return `${dateKey}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
