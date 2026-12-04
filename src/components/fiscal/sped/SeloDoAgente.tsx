import { Selo } from "@/components/ui/Selo";
import { dataHora } from "@/lib/fiscal/motor/formato";
import type { AgenteNaTela } from "@/lib/fiscal/sped/local/agente";

/**
 * O sinal do agente do SPED num selo só, ao lado do "Gerar SPED" (04/12/2026,
 * MIG-1056): a máquina e o último sinal vão na dica. É a mesma leitura do
 * `SinalDoAgente`, que mostra a frase inteira no Gerar SPED antigo.
 */
export function SeloDoAgente({ agente }: { agente: AgenteNaTela | null }) {
  if (!agente) return <Selo tom="neutro" dica="Nenhuma automação do agente do SPED no Orquestrador deste escritório. O pedido fica na fila até um agente buscar.">Sem agente</Selo>;
  const dica = `${agente.nome}${agente.ultimoSinal ? `, último sinal em ${dataHora(agente.ultimoSinal)}` : ", sem sinal registrado"}`;
  return <Selo tom={agente.semSinal ? "atencao" : "sucesso"} dica={dica}>{agente.semSinal ? "Agente sem sinal" : "Agente ligado"}</Selo>;
}
