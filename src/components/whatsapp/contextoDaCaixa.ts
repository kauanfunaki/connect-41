// O que a caixa do WhatsApp (o layout de /whatsapp) reparte entre a lista da
// esquerda e o painel da direita — ver `CaixaDoWhatsapp`.

import { createContext, useContext } from "react";
import type { RecorteDaLista } from "@/lib/whatsapp/conversas";
import type { LinhaDeConversa } from "@/lib/whatsapp/data";
import type { PessoaDoAtendimento } from "@/lib/whatsapp/equipe";
import type { OpcaoDeDesfecho } from "@/lib/whatsapp/atendimentos";

export type DadosDaCaixa = {
  /** Todas as conversas, na ordem da fila — sem recorte. */
  conversas: LinhaDeConversa[];
  /** Agora, do servidor — o relógio do navegador pode estar noutro fuso. */
  agora: Date;
  /** Quem está olhando. */
  userId: string;
  /** Para quem dá para transferir — quem atende o WhatsApp do setor. */
  pessoas: PessoaDoAtendimento[];
  /**
   * As opções do "Encerrar": os desfechos ligados do canal do Recrutamento, em
   * Configurações › Atendimento (08/12/2026, MEL-1211). Eram fixos no código.
   */
  desfechos: OpcaoDeDesfecho[];
  /** As mensagens prontas do canal do Recrutamento, no "Mensagens padrão" da resposta. */
  mensagensProntas: { id: string; titulo: string; texto: string }[];
  /** O nome de quem está olhando, para o {seu nome} das mensagens prontas. */
  meuNome: string;
};

export type ContextoDaCaixa = DadosDaCaixa & {
  recorte: RecorteDaLista;
  /** O recorte da URL, já aplicado. */
  doRecorte: LinhaDeConversa[];
  busca: string;
  setBusca: (busca: string) => void;
  /** O que está à esquerda agora: o recorte e a busca. É por aqui que o ↑↓ anda. */
  visiveis: LinhaDeConversa[];
  /** A conversa aberta no painel (da URL), ou nenhuma. */
  abertaId: string | null;
};

export const ContextoDaCaixaDoWhatsapp = createContext<ContextoDaCaixa | null>(null);

export function useCaixaDoWhatsapp(): ContextoDaCaixa {
  const c = useContext(ContextoDaCaixaDoWhatsapp);
  if (!c) throw new Error("useCaixaDoWhatsapp fora da CaixaDoWhatsapp (o layout de /whatsapp).");
  return c;
}
