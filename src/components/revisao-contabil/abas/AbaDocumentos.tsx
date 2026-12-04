import Link from "next/link";
import { FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { EnvioDeDocumentos } from "@/components/revisao-contabil/EnvioDeDocumentos";
import { DocumentoNaAnalise, ExcluirDocumento } from "@/components/revisao-contabil/AcoesDaRevisao";
import { formatarBytes } from "@/lib/fileSize";
import { formatInstantDateTime } from "@/lib/format";

type Documento = {
  id: string;
  nome: string;
  tipo: string;
  interpretado: boolean;
  tamanho: number;
  ativo: boolean;
  createdAt: Date;
};

/**
 * Os documentos do fechamento: o envio e a lista, com o que o motor
 * reconheceu em cada arquivo. "Na análise" é a seleção de versões do
 * original: o documento desligado fica guardado e não entra na execução.
 */
export function AbaDocumentos({ fechamentoId, documentos, quarentena, podeAgir }: { fechamentoId: string; documentos: Documento[]; quarentena: ReadonlySet<string>; podeAgir: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      {podeAgir && (
        <Card as="section" className="p-4">
          {/* Os formatos e os documentos aceitos estão no artigo de ajuda, e a
              área de envio já diz o limite (17/11/2026, melhoria-707). */}
          <h2 className="mb-3 text-label font-semibold text-fg">Enviar documentos</h2>
          <EnvioDeDocumentos fechamentoId={fechamentoId} />
        </Card>
      )}

      {documentos.length === 0 ? (
        <EmptyState icon={<FileText size={28} aria-hidden />} title="Nenhum documento enviado" description="Envie os documentos do fechamento para conferir a leitura e executar a análise." />
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[820px]">
            <thead>
              <tr>
                <th className="px-3">Documento</th>
                <th className="px-3">Reconhecido como</th>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Leitura</th>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Tamanho</th>
                <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Enviado em</th>
                <th className="px-3">Na análise</th>
                <CabecalhoDeAcoes className="px-3" />
              </tr>
            </thead>
            <tbody>
              {documentos.map((d) => (
                <tr key={d.id} className={`border-b border-border${d.ativo ? "" : " text-fg-muted"}`}>
                  <td className="px-3">
                    <TextoDaCelula title={d.nome}>
                      <a href={`/api/revisao-contabil/documentos/${d.id}`} target="_blank" rel="noopener" className="text-brand hover:underline">
                        {d.nome}
                      </a>
                    </TextoDaCelula>
                  </td>
                  <td className="px-3">{d.tipo}</td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>
                    {quarentena.has(d.nome) ? (
                      <Selo tom="perigo">Em quarentena (R01)</Selo>
                    ) : d.interpretado ? (
                      <Selo tom="sucesso">Interpretado</Selo>
                    ) : (
                      <Selo tom="neutro">Só arquivado</Selo>
                    )}
                  </td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{formatarBytes(d.tamanho)}</td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{formatInstantDateTime(d.createdAt)}</td>
                  <td className="px-3">
                    <DocumentoNaAnalise fechamentoId={fechamentoId} documentoId={d.id} ativo={d.ativo} nome={d.nome} podeAgir={podeAgir} />
                  </td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>
                    <div className="flex gap-1">
                      <Link href={`/revisao-contabil/${fechamentoId}/documentos/${d.id}`} className="rounded-md px-2 py-1 text-button-sm text-brand hover:bg-surface-hover">
                        Conferir leitura
                      </Link>
                      {podeAgir && <ExcluirDocumento fechamentoId={fechamentoId} documentoId={d.id} nome={d.nome} />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </div>
  );
}
