import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/Card";

export type OperationLink = {
  href: string;
  label: string;
  /** O que a tela tem — vai para a dica do atalho, não para a linha. */
  description: string;
  icon: React.ReactNode;
};

type Props = {
  basePath: string;
  links: OperationLink[];
};

// Lista de botões que levam a telas dedicadas (ex: /empresas/{id}/cargos,
// /pessoas/{id}/ferias) — evita empilhar seções grandes com formulários no
// detalhe principal da entidade. Extraído de CompanyOperationsSection pra
// ser reaproveitado também no detalhe de pessoa.
//
// Menos texto (02/12/2026, melhoria-975): cada atalho tinha uma frase cinza
// embaixo do nome ("Catálogo de cargos da empresa"), que quase sempre repetia
// o nome. O atalho fica só com o nome; a frase vai para a dica do Connect
// (`data-dica`: mouse, foco pelo teclado e toque) e para o leitor de tela,
// pelo `aria-describedby`. A linha baixa de 62 para 48 px — ainda acima dos
// 44 px de alvo no celular.
export function OperationsLinkList({ basePath, links }: Props) {
  return (
    <Card className="p-2">
      <div className="divide-y divide-border">
        {links.map((l) => {
          const idDaDica = `atalho-${l.href.replace(/[^a-z0-9-]/gi, "-")}`;
          return (
            <Link
              key={l.href}
              href={`${basePath}/${l.href}`}
              data-dica={l.description}
              aria-describedby={idDaDica}
              className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2 hover:bg-surface-hover rounded-lg transition-colors"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-surface-hover border border-border flex items-center justify-center text-fg-secondary flex-shrink-0">
                  {l.icon}
                </span>
                <span className="text-body font-medium text-fg truncate">{l.label}</span>
                <span id={idDaDica} className="sr-only">
                  {l.description}
                </span>
              </span>
              <ChevronRight size={16} className="text-fg-muted flex-shrink-0" aria-hidden />
            </Link>
          );
        })}
      </div>
    </Card>
  );
}
