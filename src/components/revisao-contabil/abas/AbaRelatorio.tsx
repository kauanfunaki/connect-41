import { Download } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

/**
 * O relatório da execução mostrada: o Markdown que vai para o cliente ou para
 * o arquivo, com a prévia aqui, e os três arquivos do original (relatório,
 * pendências em CSV e a execução em JSON).
 *
 * Menos texto (MEL-979): o aviso de relatório desatualizado saiu daqui — o
 * mesmo aviso fica no topo da ficha, acima das abas, sempre que a análise
 * ficou para trás.
 */
export function AbaRelatorio({ execucaoId, markdown }: { execucaoId: string | null; markdown: string | null }) {
  if (!execucaoId || !markdown) return <EmptyState title="Ainda não analisado" description="O relatório sai da análise: execute-a na aba Análise." />;
  const link = (formato: string) => `/api/revisao-contabil/execucoes/${execucaoId}?formato=${formato}`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button href={link("md")} download variant="primary" size="sm">
          <Download size={14} aria-hidden /> Relatório (.md)
        </Button>
        <Button href={link("csv")} download variant="secondary" size="sm">
          <Download size={14} aria-hidden /> Pendências (.csv)
        </Button>
        <Button href={link("json")} download variant="secondary" size="sm">
          <Download size={14} aria-hidden /> Execução (.json)
        </Button>
      </div>
      <Card as="section" className="p-4">
        <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words font-mono text-helper text-fg">{markdown}</pre>
      </Card>
    </div>
  );
}
