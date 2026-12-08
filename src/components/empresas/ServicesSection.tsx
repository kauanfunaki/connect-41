"use client";

import { useTransition } from "react";
import { Plus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { Popover, ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { AvatarImage } from "@/components/shared/AvatarImage";
import type { ServiceState } from "@/app/(app)/empresas/actions";
import type { ServiceStatus } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/Button";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

type ServiceRow = {
  id: string;
  sectorCode: string;
  status: ServiceStatus;
  responsibleUserId: string | null;
};

type SectorOption = { code: string; label: string; color: string };
type UserOption = { id: string; name: string };

type Props = {
  companyId: string;
  services: ServiceRow[];
  sectorLabels: Record<string, string>;
  sectorColors: Record<string, string>;
  /** Setores que o usuário atual pode gerenciar (adicionar/atribuir responsável). */
  manageableSectors: SectorOption[];
  /** Usuários elegíveis como responsável, por setor (já filtrado: membros do setor + admins). */
  usersBySector: Record<string, UserOption[]>;
  addAction: (companyId: string, sectorCode: string) => Promise<ServiceState>;
  assignAction: (serviceId: string, userId: string | null) => Promise<ServiceState>;
};

// "Serviços contratados" com responsável por setor (a "tag" do Acessorias):
// adicionar setor + atribuir/trocar responsável, sem sair da ficha da empresa.
//
// Em cartões desde 07/12/2026 (Notion, ponto 26, opção A, MEL-1203): um cartão
// por setor, com o filete na cor do setor à esquerda (acento de setor, nunca o
// fundo inteiro), o nome e o responsável; o seletor solto "Adicionar setor…" +
// "Adicionar" virou a pílula "+ Contratar setor", que abre a lista dos setores
// que a pessoa gerencia. O bloco se explica sozinho até vazio.
export function ServicesSection({
  companyId,
  services,
  sectorLabels,
  sectorColors,
  manageableSectors,
  usersBySector,
  addAction,
  assignAction,
}: Props) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const addedCodes = new Set(services.map((s) => s.sectorCode));
  const availableToAdd = manageableSectors.filter((s) => !addedCodes.has(s.code));

  function handleAdd(sectorCode: string) {
    startTransition(async () => {
      const result = await addAction(companyId, sectorCode);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Setor contratado.");
    });
  }

  function handleAssign(serviceId: string, userId: string | null) {
    startTransition(async () => {
      const result = await assignAction(serviceId, userId);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(userId ? "Responsável atualizado." : "Responsável removido.");
    });
  }

  return (
    <Card as="section" aria-labelledby="servicos-contratados" className="@container p-5">
      <h2 id="servicos-contratados" className="mb-3 text-section font-semibold text-fg">
        Serviços contratados
      </h2>

      {services.length === 0 && <VazioDeSecao>Nenhum setor contratado ainda.</VazioDeSecao>}

      <ul className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
        {services.map((s) => {
          const canManageThis = manageableSectors.some((m) => m.code === s.sectorCode);
          const options = usersBySector[s.sectorCode] ?? [];
          const nome = sectorLabels[s.sectorCode] ?? s.sectorCode;
          const ativo = s.status === "ACTIVE";
          const responsavel = options.find((u) => u.id === s.responsibleUserId)?.name ?? null;
          return (
            <li
              key={s.id}
              className="min-w-0 rounded-md border border-l-4 border-border bg-surface p-3"
              style={{ borderLeftColor: ativo ? (sectorColors[s.sectorCode] ?? "var(--c41-fg-muted)") : "var(--c41-fg-muted)" }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate text-label font-semibold text-fg">{nome}</span>
                {!ativo && <Selo tom="neutro">Inativo</Selo>}
              </div>
              {canManageThis ? (
                <div className="mt-2">
                  <Select
                    compact
                    aria-label={`Responsável — ${nome}`}
                    defaultValue={s.responsibleUserId ?? ""}
                    disabled={pending}
                    onChange={(e) => handleAssign(s.id, e.target.value || null)}
                  >
                    <option value="">Sem responsável</option>
                    {options.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : responsavel ? (
                <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-ui text-fg-secondary">
                  <AvatarImage src={null} name={responsavel} size={20} />
                  <span className="truncate">{responsavel}</span>
                </p>
              ) : (
                <p className="mt-1.5 text-ui text-fg-muted">Sem responsável</p>
              )}
            </li>
          );
        })}

        {availableToAdd.length > 0 && (
          <li className="flex items-center @sm:col-span-2">
            <Popover
              width={240}
              aria-label="Setores para contratar"
              trigger={({ open, toggle }) => (
                <Button variant="adicionar" size="xs" onClick={toggle} aria-expanded={open} aria-haspopup="menu" disabled={pending}>
                  <Plus size={14} aria-hidden /> Contratar setor
                </Button>
              )}
            >
              {({ close }) =>
                availableToAdd.map((s) => (
                  <ItemDoMenu
                    key={s.code}
                    icone={<span aria-hidden className="block size-2 rounded-full" style={{ background: s.color }} />}
                    onClick={() => {
                      close();
                      handleAdd(s.code);
                    }}
                  >
                    {s.label}
                  </ItemDoMenu>
                ))
              }
            </Popover>
          </li>
        )}
      </ul>
    </Card>
  );
}
