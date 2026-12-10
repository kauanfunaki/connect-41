import { ATALHOS_DA_PLATAFORMA, FORA_DO_MENU_COM_SOLICITACOES, MODULOS_DO_MENU_GERAL, getModuleRoute } from "@/lib/module-catalog";
import type { TelaDoMenu } from "@/lib/menuDoSetor";

/**
 * As telas do menu de um setor, na ordem do catálogo — o que o layout passa ao
 * menu e o que a tela "Organizar menu" ordena (05/11/2026: saiu de dentro do
 * layout para as duas usarem a mesma regra).
 *
 * - Só módulo ligado e do setor (dono ou "Também em").
 * - As telas do Geral (Solicitações, Arquivos, Apoio…) ficam fora — menos os
 *   Chamados no setor que os atende (`chamadosNoSetor`).
 * - Com as Solicitações ligadas, Pendências, Aprovações e Conversa saem: moram
 *   nas abas das Solicitações (21/10/2026).
 * - `semMenu`: as que nunca entram (ver `MODULOS_FORA_DO_MENU` e companhia).
 * - `geralNoSetor` (04/12/2026, MEL-1062): os módulos das telas do Geral que o
 *   setor pôs "no setor" em Setores e módulos (o Atendimento na Controladoria).
 *   Entram mesmo sem ser do setor: é lugar no menu, não dono do módulo.
 */
export function telasDoMenuDoSetor(
  estados: readonly { code: string; label: string; enabled: boolean; sectorCodes: readonly string[] }[],
  setor: string,
  opcoes: { chamadosNoSetor: boolean; solicitacoesLigadas: boolean; semMenu: ReadonlySet<string>; geralNoSetor?: ReadonlySet<string> },
): TelaDoMenu[] {
  return estados
    .filter(
      (m) =>
        m.enabled &&
        (m.sectorCodes.includes(setor) || !!opcoes.geralNoSetor?.has(m.code)) &&
        (!MODULOS_DO_MENU_GERAL.has(m.code) || (m.code === "helpdesk" && opcoes.chamadosNoSetor) || !!opcoes.geralNoSetor?.has(m.code)) &&
        !opcoes.semMenu.has(m.code) &&
        !(opcoes.solicitacoesLigadas && FORA_DO_MENU_COM_SOLICITACOES.has(m.code)),
    )
    .map((m) => ({ code: m.code, label: m.label, href: getModuleRoute(m.code) ?? `/setor/${setor}/${m.code}` }));
}

/**
 * Os atalhos de plataforma do setor (09/12/2026, FUN-1296, escolha 4.1): o
 * "Backup" no menu da Tech, só para o Super Admin, que leva a /admin/backup.
 * Vêm depois das telas do setor; o grupo (Operação) é o do atalho. Só o menu:
 * quem abre a tela é a regra da própria página.
 */
export function comAtalhosDaPlataforma(telas: readonly TelaDoMenu[], setor: string | null | undefined, papel: string): TelaDoMenu[] {
  if (!setor) return [...telas];
  const atalhos = Object.entries(ATALHOS_DA_PLATAFORMA)
    .filter(([, a]) => a.setor === setor && a.papel === papel)
    .map(([code, a]) => ({ code, label: a.label, href: a.href }));
  return [...telas, ...atalhos];
}
