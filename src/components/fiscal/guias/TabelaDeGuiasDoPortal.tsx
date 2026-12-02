"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { useConfirm } from "@/components/ui/useConfirm";
import { ROTULO_DA_SITUACAO, type SituacaoDaGuia } from "@/lib/guias/situacao";
import { rotaDeEnviarOArquivo, rotaDoEnvio } from "@/lib/envios/regras";
import { excluirGuiaDoPortalAction } from "@/app/(app)/documentos-fiscais/guias/actions";

export type GuiaDoPortalNaLinha = {
  id: string;
  descricao: string;
  competencia: string;
  vencimento: string;
  valor: string;
  linhaDigitavel: string | null;
  situacao: SituacaoDaGuia;
  arquivoId: string | null;
  envioId: string | null;
  registrada: string;
};

const TOM: Record<SituacaoDaGuia, TomDoSelo> = { VENCIDA: "perigo", EMITIDA: "atencao", ENVIADA: "marca", ABERTA: "marca", PAGA: "sucesso" };

/**
 * As guias estaduais e municipais da empresa (30/11/2026, funcionalidade-901).
 * Sem `podeAgir` (a Diretoria, 02/12/2026), a lista fica com o PDF e o envio,
 * sem "Enviar ao cliente" nem excluir.
 */
export function TabelaDeGuiasDoPortal({ companyId, guias, podeAgir = true }: { companyId: string; guias: GuiaDoPortalNaLinha[]; podeAgir?: boolean }) {
  const { dialog, requestConfirm } = useConfirm();

  function excluir(g: GuiaDoPortalNaLinha) {
    requestConfirm(
      {
        title: `Excluir ${g.descricao}?`,
        description: "A guia sai da lista e o PDF vai para a lixeira dos Arquivos. Use quando a guia foi registrada por engano.",
        confirmLabel: "Excluir",
        destructive: true,
      },
      async () => {
        const r = await excluirGuiaDoPortalAction(g.id);
        return r.ok ? null : { error: r.erro };
      }
    );
  }

  return (
    <>
      <div className="c41-tabela overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              {["Competência", "Guia", "Vencimento", "Valor", "Situação", "Ações"].map((c) => (
                <th key={c} className="px-3 py-2">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {guias.map((g) => (
              <tr key={g.id}>
                <td className="px-3 py-2 tabular-nums whitespace-nowrap">{g.competencia}</td>
                <td className="px-3 py-2">
                  <span className="text-fg">{g.descricao}</span>
                  <span className="block text-micro text-fg-muted">registrada {g.registrada}</span>
                </td>
                <td className="px-3 py-2 tabular-nums whitespace-nowrap">{g.vencimento}</td>
                <td className="px-3 py-2 tabular-nums whitespace-nowrap">{g.valor}</td>
                <td className="px-3 py-2">
                  <Selo tom={TOM[g.situacao]}>{ROTULO_DA_SITUACAO[g.situacao]}</Selo>
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap items-center gap-3">
                    {g.arquivoId && (
                      <a href={`/api/arquivos/${g.arquivoId}?ver=1`} target="_blank" rel="noreferrer" className="text-ui text-brand underline">
                        PDF
                      </a>
                    )}
                    {g.envioId ? (
                      <a href={rotaDoEnvio(g.envioId)} className="text-ui text-brand underline">
                        Ver envio
                      </a>
                    ) : (
                      podeAgir &&
                      g.arquivoId &&
                      g.situacao !== "PAGA" && (
                        <a href={rotaDeEnviarOArquivo(companyId, g.arquivoId)} className="text-ui text-brand underline">
                          Enviar ao cliente
                        </a>
                      )
                    )}
                    {podeAgir && !g.envioId && g.situacao !== "PAGA" && (
                      <Button size="xs" variant="ghost" aria-label={`Excluir ${g.descricao}`} onClick={() => excluir(g)}>
                        <Trash2 size={12} aria-hidden />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dialog}
    </>
  );
}
