"use client";

import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { dataHora, moeda } from "@/lib/honorarios/rotulos";
import type { EnvioNoHistorico } from "@/lib/honorarios/servidor/acessoriasService";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

/**
 * Os últimos envios ao Acessórias — fechado de início, com a contagem na linha.
 * No casco da tabela desde 04/12/2026 (MEL-1067): centralizada, cabeçalho do
 * app, empresa e resultado numa linha com a dica.
 */
export function HistoricoDeEnvios({ envios }: { envios: EnvioNoHistorico[] }) {
  const comProblema = envios.filter((e) => e.status !== "ok" || e.outrosCampos?.length).length;
  return (
    <BlocoRecolhivel
      titulo="Histórico de envios ao Acessórias"
      resumo={envios.length ? `${envios.length} mais recente(s)${comProblema ? ` · ${comProblema} com problema` : ""}` : "nenhum envio ainda"}
      abertoInicial={false}
      className="mt-6"
    >
      {envios.length === 0 ? (
        <VazioDeSecao>Nenhum envio ainda.</VazioDeSecao>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[760px]">
            <thead>
              <tr className="whitespace-nowrap">
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Quando</th>
                <th className="px-3">Empresa</th>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>De</th>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Para</th>
                <th className="px-3">Quem</th>
                <th className="px-3">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {envios.map((e) => (
                <tr key={e.id} className="border-b border-border-soft">
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{dataHora(e.enviadoEm)}</td>
                  <td className="px-3">
                    <TextoDaCelula>{e.razaoSocial}</TextoDaCelula>
                  </td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{moeda(e.valorAnterior)}</td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{moeda(e.valorEnviado)}</td>
                  <td className="px-3 text-fg-secondary">{e.conta}</td>
                  <td className="px-3">
                    {e.status === "ok" && !e.outrosCampos?.length ? (
                      <span className="text-success-fg">Atualizado</span>
                    ) : (
                      <TextoDaCelula className="text-danger">
                        {e.outrosCampos?.length ? `Outros campos mudaram: ${e.outrosCampos.join(", ")}` : (e.erro ?? "Falhou")}
                      </TextoDaCelula>
                    )}
                    {e.conferidoPor && <span className="block text-micro text-fg-muted">conferido por {e.conferidoPor}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </BlocoRecolhivel>
  );
}
