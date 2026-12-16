// O que a página do Repositório de fluxos entrega às telas de cliente
// (10/11/2026, pedido do Kauan). Só tipos: a tela de cliente importa daqui sem
// puxar o Prisma.

import type { Etapa } from "./etapas";

/** `daCeci`: rascunho gerado pela Ceci, ainda em versão 0 (02/12/2026, funcionalidade-983). */
export type FluxoNaArvore = { id: string; titulo: string; versao: number; daCeci?: boolean };
/** `setor`: o dono da pasta — outro que não o da tela quando ela veio compartilhada (16/12/2026, FUN-1369). */
export type PastaDaArvore = { id: string; titulo: string; icone: string | null; setor: string; compartilhadaCom: string[]; fluxos: FluxoNaArvore[] };

export type AnexoDoFluxo = {
  id: string;
  nome: string;
  mime: string;
  tamanho: number;
  /** Imagem e PDF abrem no navegador; o .drawio só baixa. */
  previa: boolean;
  /** ISO. */
  enviadoEm: string;
  enviadoPor: string | null;
};

export type VersaoNoHistorico = { versao: number; salvaEm: string; salvaPor: string };

export type FluxoAberto = {
  id: string;
  pastaId: string;
  titulo: string;
  donoId: string | null;
  /** Nulo com dono: a pessoa saiu do escritório. */
  donoNome: string | null;
  /** "AAAA-MM-DD". */
  revisadoEm: string | null;
  /** 0: criado e ainda sem "Salvar versão". */
  versao: number;
  metodologia: string | null;
  etapas: Etapa[];
  anexos: AnexoDoFluxo[];
  versoes: VersaoNoHistorico[];
  /** Quem criou: o autor exclui o próprio fluxo em versão 0 (decisão 31, 02/12/2026). */
  criadoPorId: string | null;
  /** Rascunho da Ceci ainda sem versão salva: o selo, a fonte e o que conferir. */
  rascunhoDaCeci: { fonte: string; avisos: string[] } | null;
};

/** Uma versão antiga, aberta em "Ver esta versão" — só leitura. */
export type VersaoAberta = {
  versao: number;
  titulo: string;
  etapas: Etapa[];
  metodologia: string | null;
  revisadoEm: string | null;
  salvaEm: string;
  salvaPor: string;
};

export type Pessoa = { id: string; nome: string };
export type OpcaoDeSetor = { codigo: string; rotulo: string };
export type OpcaoDeTela = { href: string; rotulo: string };
