import type { Prisma } from "@/generated/prisma/client";
import type { HandoffPriority } from "@/generated/prisma/enums";
import type { AuthContext } from "@/lib/auth/context";
import { sectorScope } from "@/lib/auth/activeSector";
import { isFullAccess, isFullWrite } from "@/lib/auth/papeis";
import { SITUACOES_COM_O_SETOR, whereDaSituacao } from "@/lib/handoffs";

// A caixa de entrada de /transferencias (10/11/2026, escolha "B · Caixa de
// entrada em tabela" do Kauan). Os recortes — "Para o meu setor", "A
// distribuir", "Comigo" e "Enviadas" — e "Finalizadas" são abas, com a
// contagem no ícone, como as situações dos Chamados (04/12/2026, Ajustes
// Gerais 2, ponto 12, alternativa A). Entre 02/12 e 04/12 (melhoria-958) foram
// um seletor na barra da tabela, abaixo de duas abas ("Em aberto" e
// "Finalizadas"); o Kauan achou confuso o recorte ao lado da busca e dos
// filtros, e eles voltaram a ser abas.
//
// Cada recorte é um filtro do banco, sempre somado ao `scopedHandoffWhere` de
// quem olha — o recorte corta o que a pessoa já podia ver, nunca alarga. As
// regras moram aqui, sem Prisma de verdade (só os tipos), para o teste conferir
// cada filtro e a Home contar exatamente o que o recorte "Para o meu setor"
// conta.

/** As abas da tela (04/12/2026): os recortes do que está em aberto e, por último, Finalizadas. */
export type AbaDaTransferencia = RecorteDaTransferencia | "finalizadas";

/** Os recortes do que ainda tem setor trabalhando — cada um é uma aba. */
export type RecorteDaTransferencia = "setor" | "distribuir" | "comigo" | "enviadas";

export const RECORTES_DA_TRANSFERENCIA: { chave: RecorteDaTransferencia; rotulo: string }[] = [
  { chave: "setor", rotulo: "Para o meu setor" },
  { chave: "distribuir", rotulo: "A distribuir" },
  { chave: "comigo", rotulo: "Comigo" },
  { chave: "enviadas", rotulo: "Enviadas" },
];

/** O que a tela mostra: Finalizadas, ou o que está em aberto num recorte (a aba). */
export type VisaoDaTransferencia = { aba: "aberto"; recorte: RecorteDaTransferencia } | { aba: "finalizadas"; recorte: null };

/** O que os recortes precisam saber de quem olha — tirado do AuthContext. */
export type QuemVeAsTransferencias = {
  userId: string;
  /** Os setores da pessoa (UserSector). */
  setores: string[];
  /** O setor ativo (subworkspace); null em "Todos os setores". */
  setorAtivo: string | null;
  /** Papel com visão do escritório inteiro (ADMIN, SUPER_ADMIN, READONLY). */
  visaoGeral: boolean;
  /**
   * Os setores que a pessoa coordena, onde escolhe quem cuida da parte
   * (17/11/2026, melhoria-705): os dela, para a coordenação; null (todos) para o
   * administrador; vazio para os outros. Sem o campo, vale vazio.
   */
  coordena?: string[] | null;
};

/** Quem olha, a partir do AuthContext — o mesmo para a lista e para o Início. */
export function quemVeAsTransferencias(ctx: Pick<AuthContext, "userId" | "sectors" | "activeSector" | "role">): QuemVeAsTransferencias {
  return {
    userId: ctx.userId,
    setores: ctx.sectors,
    setorAtivo: ctx.activeSector,
    visaoGeral: isFullAccess(ctx.role),
    coordena: isFullWrite(ctx.role) ? null : ctx.role === "SECTOR_ADMIN" ? ctx.sectors : [],
  };
}

/**
 * Os setores do recorte "A distribuir" (17/11/2026, melhoria-705): os que a
 * pessoa coordena, recortados pelo setor ativo quando ele é um deles; null =
 * todos (administrador em "Todos os setores"); vazio = o recorte não aparece.
 */
export function setoresADistribuir(q: QuemVeAsTransferencias): string[] | null {
  const coordena = q.coordena === undefined ? [] : q.coordena;
  if (coordena === null) return q.setorAtivo ? [q.setorAtivo] : null;
  if (q.setorAtivo && coordena.includes(q.setorAtivo)) return [q.setorAtivo];
  return coordena;
}

/**
 * Os setores de destino que o recorte "Para o meu setor" olha: o setor ativo,
 * quando há um; senão os setores da pessoa; e null (todos) para quem tem visão
 * geral e está em "Todos os setores". É a mesma regra do escopo de leitura do
 * resto do app (`sectorScope`).
 *
 * O `scopedHandoffWhere` ignora o setor ativo de propósito (a transferência não
 * pode sumir ao trocar de setor). O recorte pode usá-lo porque é só um pedaço
 * da caixa: "Comigo", "Enviadas" e os outros setores continuam a um clique.
 */
export function setoresDaCaixa(q: QuemVeAsTransferencias): string[] | null {
  return sectorScope(q.setorAtivo, q.setores, q.visaoGeral);
}

/**
 * O rótulo do recorte para quem olha (02/12/2026, melhoria-958): quem tem
 * visão geral e está em "Todos os setores" vê a caixa de todos os setores, e
 * "Para o meu setor" diria uma coisa que não é — vira "Todos os setores". Com
 * um setor ativo, a caixa é a dele, e o rótulo continua o de sempre.
 */
export function rotuloDoRecorte(recorte: RecorteDaTransferencia, q: QuemVeAsTransferencias): string {
  if (recorte === "setor" && setoresDaCaixa(q) === null) return "Todos os setores";
  return RECORTES_DA_TRANSFERENCIA.find((r) => r.chave === recorte)?.rotulo ?? recorte;
}

/**
 * Os recortes que a pessoa vê, na ordem das abas. Sem setor nenhum na caixa
 * (quem não é de setor e não tem visão geral), "Para o meu setor" sairia
 * sempre vazio, então não aparece; "A distribuir" é só de quem coordena.
 */
export function recortesVisiveis(q: QuemVeAsTransferencias): RecorteDaTransferencia[] {
  const setores = setoresDaCaixa(q);
  const temCaixa = setores === null || setores.length > 0;
  const aDistribuir = setoresADistribuir(q);
  const distribui = aDistribuir === null || aDistribuir.length > 0;
  return RECORTES_DA_TRANSFERENCIA.map((r) => r.chave).filter((c) => (c !== "setor" || temCaixa) && (c !== "distribuir" || distribui));
}

/**
 * O recorte em que a tela abre — o mesmo de quando eram abas: "Para o meu
 * setor" (o que chegou e espera alguém) ou, para quem não tem caixa de setor,
 * "Enviadas" (o que ela pediu, o único lugar em que ela aparece).
 */
export function recortePadrao(q: QuemVeAsTransferencias): RecorteDaTransferencia {
  return recortesVisiveis(q)[0] === "setor" ? "setor" : "enviadas";
}

/** As abas que a pessoa vê, na ordem da fileira: os recortes dela e Finalizadas por último. */
export function abasVisiveis(q: QuemVeAsTransferencias): AbaDaTransferencia[] {
  return [...recortesVisiveis(q), "finalizadas"];
}

/** A aba de uma visão: o recorte, ou Finalizadas. */
export function abaDaVisao(visao: VisaoDaTransferencia): AbaDaTransferencia {
  return visao.aba === "finalizadas" ? "finalizadas" : visao.recorte;
}

/** O rótulo da aba para quem olha ("Para o meu setor" vira "Todos os setores" na visão geral). */
export function rotuloDaAba(aba: AbaDaTransferencia, q: QuemVeAsTransferencias): string {
  return aba === "finalizadas" ? "Finalizadas" : rotuloDoRecorte(aba, q);
}

/**
 * O que a tela mostra, a partir da URL:
 * - `?aba=finalizadas` → a aba Finalizadas;
 * - `?aba=setor|distribuir|comigo|enviadas` → a aba do recorte (quando a
 *   pessoa o vê) — o endereço das abas desde 04/12/2026, e o de antes da
 *   melhoria-958 (links salvos, avisos);
 * - `?recorte=comigo` → o endereço de quando o recorte era o seletor da barra
 *   (02/12 a 04/12/2026; o Início ainda usa `?recorte=setor`): abre a aba;
 * - o resto (nada, `?aba=aberto`, valor desconhecido ou recorte escondido) →
 *   a aba padrão de quem olha.
 */
export function lerVisao(
  params: { aba?: string | null; recorte?: string | null },
  q: QuemVeAsTransferencias
): VisaoDaTransferencia {
  if (params.aba === "finalizadas") return { aba: "finalizadas", recorte: null };
  const visiveis = recortesVisiveis(q) as string[];
  const pedido = params.recorte || params.aba;
  if (pedido && visiveis.includes(pedido)) return { aba: "aberto", recorte: pedido as RecorteDaTransferencia };
  return { aba: "aberto", recorte: recortePadrao(q) };
}

/** Sentinela de "não pode ver nada": um `in: []` devolveria zero linhas por acidente. */
const NENHUM = "__none__";

/** Algum setor de destino ainda sem finalizar — devolvido incluído (está com quem pediu). */
const ALGUM_SETOR_ABERTO: Prisma.HandoffWhereInput = { sectors: { some: { status: { not: "DONE" } } } };

/**
 * A parte que está com o setor de destino: nova ou resolvendo (10/11/2026). A
 * devolvida sai de "Para o meu setor" e de "Comigo" — ela está com quem pediu
 * até ele responder e reenviar — e aparece em "Enviadas".
 */
const COM_O_SETOR = { in: SITUACOES_COM_O_SETOR };

/** O filtro do banco do que a tela mostra — somar sempre ao `scopedHandoffWhere`. */
export function whereDaVisao(visao: VisaoDaTransferencia, q: QuemVeAsTransferencias): Prisma.HandoffWhereInput {
  // Todos os setores finalizaram — a mesma regra da situação "Finalizada".
  if (visao.aba === "finalizadas") return whereDaSituacao("DONE");
  return whereDoRecorte(visao.recorte, q);
}

/**
 * O filtro do banco de cada recorte — somar sempre ao `scopedHandoffWhere`.
 * Nenhum traz transferência finalizada por todos os setores (todos pedem uma
 * parte ainda com o setor ou algum setor em aberto), e por isso cabem na aba
 * "Em aberto".
 */
export function whereDoRecorte(recorte: RecorteDaTransferencia, q: QuemVeAsTransferencias): Prisma.HandoffWhereInput {
  switch (recorte) {
    // Chegou para um setor da caixa e a parte está com ele (nova ou resolvendo).
    case "setor": {
      const setores = setoresDaCaixa(q);
      if (setores === null) return { sectors: { some: { status: COM_O_SETOR } } };
      return { sectors: { some: { sectorCode: { in: setores.length > 0 ? setores : [NENHUM] }, status: COM_O_SETOR } } };
    }
    // A parte sem responsável, com o setor, num setor que a pessoa coordena:
    // "a coordenação do setor decide" quem cuida (17/11/2026, melhoria-705).
    case "distribuir": {
      const setores = setoresADistribuir(q);
      const semResponsavel = { status: COM_O_SETOR, assignees: { none: {} } };
      if (setores === null) return { sectors: { some: semResponsavel } };
      return { sectors: { some: { ...semResponsavel, sectorCode: { in: setores.length > 0 ? setores : [NENHUM] } } } };
    }
    // A fila pessoal: a pessoa é responsável por uma parte que está com o setor.
    case "comigo":
      return { sectors: { some: { status: COM_O_SETOR, assignees: { some: { userId: q.userId || NENHUM } } } } };
    // Pedida pela pessoa ou pelo setor dela (o ativo, quando há; senão os dela —
    // nunca "todos", que para o administrador repetiria a caixa inteira), com
    // algum setor de destino ainda sem finalizar. A devolvida entra aqui: é a
    // vez de quem pediu responder (a lista a marca com o selo "Devolvida").
    case "enviadas": {
      const origem = q.setorAtivo ? [q.setorAtivo] : q.setores;
      return {
        AND: [
          { OR: [{ requestedBy: q.userId || NENHUM }, ...(origem.length > 0 ? [{ fromSector: { in: origem } }] : [])] },
          ALGUM_SETOR_ABERTO,
        ],
      };
    }
  }
}

/** Os filtros do botão "Filtros", já validados pela página. */
export type FiltrosDaCaixa = {
  prioridade?: HandoffPriority | null;
  /** Setor de destino. */
  setor?: string | null;
  /** Responsável por algum setor de destino. */
  responsavel?: string | null;
};

export function whereDosFiltros(f: FiltrosDaCaixa): Prisma.HandoffWhereInput[] {
  const partes: Prisma.HandoffWhereInput[] = [];
  if (f.prioridade) partes.push({ priority: f.prioridade });
  if (f.setor) partes.push({ sectors: { some: { sectorCode: f.setor } } });
  if (f.responsavel) partes.push({ sectors: { some: { assignees: { some: { userId: f.responsavel } } } } });
  return partes;
}

/**
 * A busca: no assunto, ou na empresa/pessoa da transferência — os ids que a
 * página achou pelo nome ou pelo CNPJ/CPF (a transferência guarda só
 * `entityType` + `entityId`, sem relação com Company/Person para o Prisma
 * seguir).
 */
export function whereDaBusca(termo: string, achados: { empresas: string[]; pessoas: string[] }): Prisma.HandoffWhereInput {
  return {
    OR: [
      { subject: { contains: termo } },
      ...(achados.empresas.length > 0 ? [{ entityType: "COMPANY" as const, entityId: { in: achados.empresas } }] : []),
      ...(achados.pessoas.length > 0 ? [{ entityType: "PERSON" as const, entityId: { in: achados.pessoas } }] : []),
    ],
  };
}

/** Só os dígitos da busca, quando ela parece um CNPJ/CPF (3 ou mais dígitos). */
export function digitosDaBusca(termo: string): string | null {
  const digitos = termo.replace(/\D/g, "");
  return digitos.length >= 3 ? digitos : null;
}
