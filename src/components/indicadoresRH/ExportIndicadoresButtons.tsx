import { FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";

// `download`: o destino é a rota que GERA o PDF/planilha — com <Link>, o
// pré-carregamento dispararia a exportação só de a tela abrir.

// `empresaId` (06/12/2026, MEL-1142): a exportação sai com o mesmo recorte da tela.
export function ExportIndicadoresButtons({ empresaId }: { empresaId?: string | null }) {
  const empresa = empresaId ? `&empresa=${encodeURIComponent(empresaId)}` : "";
  return (
    <div className="flex items-center gap-2 flex-shrink-0">
      <Button href={`/api/indicadores-rh/export?format=pdf${empresa}`} download variant="secondary" size="sm">
        <FileText size={14} />
        Exportar PDF
      </Button>
      <Button href={`/api/indicadores-rh/export?format=xlsx${empresa}`} download variant="secondary" size="sm">
        <FileSpreadsheet size={14} />
        Exportar Excel
      </Button>
    </div>
  );
}
