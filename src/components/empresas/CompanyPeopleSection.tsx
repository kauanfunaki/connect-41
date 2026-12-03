import Link from "next/link";
import { ArrowRight, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { enderecoDe } from "@/lib/enderecoCurto";

type PersonEntry = {
  id: string;
  number?: number;
  name: string;
  type: "COLABORADOR" | "CANDIDATO";
};

type Props = {
  companyId: string;
  people: PersonEntry[];
};

export function CompanyPeopleSection({ companyId, people }: Props) {
  return (
    <Card className="p-5">
      {/* Sem o título "Pessoas vinculadas" (02/12/2026, MEL-976): repetia a
          aba "Pessoas", logo acima. Fica a ação, no canto. */}
      <div className="flex items-center justify-end gap-3 mb-3">
        {/* Era link de texto (30/09): ação de cabeçalho de seção é botão. */}
        <Button href={`/colaboradores-clientes?empresa=${companyId}`} variant="secondary" size="xs">
          Ver todas <ArrowRight size={14} />
        </Button>
      </div>

      {people.length === 0 ? (
        <EmptyState icon={<Users />} title="Nenhuma pessoa vinculada" description="Colaboradores e candidatos desta empresa aparecem aqui." />
      ) : (
        <div className="divide-y divide-border">
          {people.map((p) => (
            <Link
              key={p.id}
              href={enderecoDe("pessoa", p)}
              className="flex items-center justify-between gap-3 px-1 py-2.5 hover:bg-surface-hover rounded-md transition-colors"
            >
              <span className="min-w-0 truncate text-body text-fg">{p.name}</span>
              <span className="flex-shrink-0 text-helper text-fg-muted">
                {p.type === "COLABORADOR" ? "Colaborador" : "Candidato"}
              </span>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}
