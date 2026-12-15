"use client";

import { useRouter } from "next/navigation";
import { ChevronDown, HardHat, Plus, Stethoscope, Warehouse } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { Button } from "@/components/ui/Button";
import { ItemDoMenu } from "@/components/ui/Popover";

export type TipoDaSst = "medico" | "ambiente" | "epi";

const OPCOES: { tipo: TipoDaSst; titulo: string; descricao: string; icone: React.ReactNode }[] = [
  { tipo: "medico", titulo: "Médico", descricao: "Quem assina o ASO (S-2220), com o CRM.", icone: <Stethoscope /> },
  { tipo: "ambiente", titulo: "Ambiente de trabalho", descricao: "O setor do LTCAT, com os agentes nocivos (S-2240).", icone: <Warehouse /> },
  { tipo: "epi", titulo: "EPI", descricao: "O equipamento de proteção, com o CA e a validade.", icone: <HardHat /> },
];

/**
 * "+ Cadastrar ▾" da lista única de SST (15/12/2026, MEL-1349): o menu escolhe
 * o tipo, e a janela do tipo abre com os campos dele. "Cadastrar profissional"
 * não servia: ambiente e EPI não são pessoas. `hrefs` vem do servidor, com a
 * empresa e a busca do endereço.
 */
export function CadastrarNaSst({ hrefs }: { hrefs: Record<TipoDaSst, string> }) {
  const router = useRouter();
  return (
    <Dropdown
      width={300}
      trigger={({ open, toggle }) => (
        <Button type="button" size="sm" onClick={toggle} aria-expanded={open}>
          <Plus size={14} aria-hidden /> Cadastrar <ChevronDown size={13} aria-hidden />
        </Button>
      )}
    >
      {({ close }) => (
        <div className="flex flex-col gap-0.5 p-1">
          {OPCOES.map((o) => (
            <ItemDoMenu
              key={o.tipo}
              icone={o.icone}
              descricao={o.descricao}
              onClick={() => {
                close();
                // Sem rolar para o topo: a janela abre por cima da lista.
                router.push(hrefs[o.tipo], { scroll: false });
              }}
            >
              {o.titulo}
            </ItemDoMenu>
          ))}
        </div>
      )}
    </Dropdown>
  );
}
