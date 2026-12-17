// Quem coloca as ferramentas no registro.
//
// Existe como função explícita, e não como efeito colateral de `import`, por
// dois motivos: import só por efeito é a primeira coisa que um bundler
// reordena ou remove, e um registro vazio não quebra nada — o agente
// simplesmente recusa todas as ferramentas dele, o que na tela parece um
// modelo que resolveu não consultar nada. Bug silencioso, do tipo pior.
//
// `conversarComFerramentas` chama isto antes de montar a conversa. É
// idempotente, então chamar de novo não custa nem duplica.

import { FERRAMENTAS, registrarFerramentas } from "@/lib/ia/ferramentas";
import { FERRAMENTAS_DE_RECRUTAMENTO } from "@/lib/ia/ferramentas-recrutamento";
import { FERRAMENTAS_DE_CANDIDATO } from "@/lib/ia/ferramentas-candidato";
import { FERRAMENTAS_DE_SOCIETARIO } from "@/lib/ia/ferramentas-societario";
import { FERRAMENTAS_DE_AJUDA } from "@/lib/ia/ferramentas-ajuda";
import { FERRAMENTAS_DE_RECRUTAMENTO_DO_SETOR } from "@/lib/ia/ferramentas-recrutamento-setor";
import { FERRAMENTAS_DE_FISCAL } from "@/lib/ia/ferramentas-fiscal";
import { FERRAMENTAS_DE_BPO } from "@/lib/ia/ferramentas-bpo";
import { FERRAMENTAS_DA_DRE_DO_BPO } from "@/lib/ia/ferramentas-bpo-dre";
import { FERRAMENTAS_DO_ORQUESTRADOR } from "@/lib/ia/ferramentas-orquestrador";
import { FERRAMENTAS_DE_DP } from "@/lib/ia/ferramentas-dp";
import { FERRAMENTAS_DA_EQUIPE } from "@/lib/ia/ferramentas-equipe";
import { FERRAMENTAS_DO_PORTAL } from "@/lib/ia/ferramentas-portal";
import { FERRAMENTAS_DO_TECH } from "@/lib/ia/ferramentas-tech";
import { FERRAMENTAS_DO_CONNECT } from "@/lib/ia/ferramentas-connect";

// Numa função, e não numa constante (17/12/2026, FUN-1441): as consultas do
// Connect inteiro alcançam módulos que voltam até aqui, e a lista montada na
// carga pegaria a deles ainda sem valor.
const conjuntos = () => [
  FERRAMENTAS_DE_RECRUTAMENTO,
  FERRAMENTAS_DE_CANDIDATO,
  FERRAMENTAS_DE_SOCIETARIO,
  FERRAMENTAS_DE_AJUDA,
  FERRAMENTAS_DE_RECRUTAMENTO_DO_SETOR,
  FERRAMENTAS_DE_FISCAL,
  FERRAMENTAS_DE_BPO,
  FERRAMENTAS_DA_DRE_DO_BPO,
  FERRAMENTAS_DO_ORQUESTRADOR,
  FERRAMENTAS_DE_DP,
  FERRAMENTAS_DA_EQUIPE,
  FERRAMENTAS_DO_PORTAL,
  FERRAMENTAS_DO_TECH,
  FERRAMENTAS_DO_CONNECT,
];

export function registrarTodasAsFerramentas(): void {
  for (const conjunto of conjuntos()) {
    // Já registrado: sai. `registrarFerramentas` recusa nome repetido de
    // propósito, e não é papel dele distinguir "duplicata de verdade" de
    // "chamaram duas vezes".
    const primeiro = Object.keys(conjunto)[0];
    if (primeiro && FERRAMENTAS[primeiro]) continue;
    registrarFerramentas(conjunto);
  }
}
