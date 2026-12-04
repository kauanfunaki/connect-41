// O selo e a frase do número na aba Geral das Configurações do Atendimento
// (04/12/2026, bug-1025). O selo mostrava só a chave de ligar da integração e
// dizia "Ligado" com o número caído; agora usa a situação da tela de WhatsApp,
// quando a página consultou o provedor.

import type { TomDoSelo } from "@/components/ui/Selo";

export type SituacaoDoNumeroNaTela = { tom: TomDoSelo; rotulo: string; motivo: string | null };

export type NumeroDoAtendimento = {
  ligada: boolean;
  erro: string | null;
  situacao?: SituacaoDoNumeroNaTela | null;
};

/** O selo do número em uso e a frase embaixo dele (o porquê da situação, ou o último erro gravado). */
export function seloDoNumero(n: NumeroDoAtendimento): { tom: TomDoSelo; rotulo: string; frase: string | null } {
  if (n.situacao) {
    return {
      tom: n.situacao.tom,
      rotulo: n.situacao.rotulo,
      frase: n.situacao.motivo ?? (n.erro ? `Último erro: ${n.erro}` : null),
    };
  }
  return {
    tom: n.ligada ? "sucesso" : "neutro",
    rotulo: n.ligada ? "Ligado" : "Desligado",
    frase: n.erro ? `Último erro: ${n.erro}` : null,
  };
}
