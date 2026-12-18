import type { ReactNode } from "react";
import { Building2, Clock, Folder, FolderInput, Star } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { dataRelativa } from "@/lib/drive/tela";
import type { AtalhoNaTela } from "@/lib/drive/atalhos";

/**
 * As faixas "Fixadas" e "Abertas por você" no início dos Arquivos (18/12/2026,
 * MEL-1477, decisão H1): o "Acesso rápido" do Windows, dois cliques a menos no
 * caminho de todo dia. Cada pessoa tem as suas. Fixa-se pelo "⋯" da pasta (ou
 * pelo "Fixar no início" da empresa); as abertas entram sozinhas. Faixa vazia
 * não aparece, e o que não cabe na largura rola de lado, sem quebrar linha.
 */
export function AtalhosDoInicio({ fixadas, recentes, hoje }: { fixadas: AtalhoNaTela[]; recentes: AtalhoNaTela[]; hoje: string }) {
  if (fixadas.length + recentes.length === 0) return null;
  return (
    <div className="mb-4 flex flex-col gap-2">
      {fixadas.length > 0 && <Faixa rotulo="Fixadas" icone={<Star size={12} aria-hidden />} itens={fixadas} hoje={hoje} />}
      {recentes.length > 0 && <Faixa rotulo="Abertas por você" icone={<Clock size={12} aria-hidden />} itens={recentes} hoje={hoje} />}
    </div>
  );
}

function Faixa({ rotulo, icone, itens, hoje }: { rotulo: string; icone: ReactNode; itens: AtalhoNaTela[]; hoje: string }) {
  return (
    <nav aria-label={rotulo} className="flex min-w-0 items-center gap-2 overflow-x-auto pb-1">
      <span className="flex w-36 shrink-0 items-center gap-1.5 text-micro font-semibold uppercase tracking-wide text-fg-muted max-md:w-auto">
        {icone}
        {rotulo}
      </span>
      {itens.map((a) => {
        const Icone = a.tipo === "empresa" ? Building2 : a.enviados ? FolderInput : Folder;
        return (
          <Card key={`${a.tipo}:${a.id}`} href={a.href} className="flex w-60 shrink-0 items-center gap-2.5 px-3 py-2">
            <Icone size={16} className={`shrink-0 ${a.tipo === "empresa" ? "text-fg-secondary" : "text-brand"}`} aria-hidden />
            <span className="min-w-0">
              <span className="block truncate text-ui font-medium text-fg" data-dica={a.titulo}>
                {a.titulo}
              </span>
              <span className="block truncate text-helper text-fg-muted">
                {a.onde}
                {a.em && ` · ${dataRelativa(a.em, hoje).texto.split(",")[0].toLowerCase()}`}
              </span>
            </span>
          </Card>
        );
      })}
    </nav>
  );
}
