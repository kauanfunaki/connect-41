"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { Popover, ItemDoMenu } from "@/components/ui/Popover";
import { IconButton } from "@/components/ui/IconButton";
import { useToast } from "@/components/ui/Toast";
import { EscolhaMultipla } from "@/components/shared/EscolhaMultipla";
import { PessoasEmpilhadas, type PessoaEmpilhada } from "@/components/shared/PessoasEmpilhadas";
import type { ServiceState } from "@/app/(app)/empresas/actions";
import type { ServiceStatus } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/Button";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

type Responsavel = { id: string; nome: string; foto: string | null };

type ServiceRow = {
  id: string;
  sectorCode: string;
  status: ServiceStatus;
  /** Na ordem da lista: o primeiro é o principal. */
  responsaveis: Responsavel[];
};

type SectorOption = { code: string; label: string; color: string };
type UserOption = { id: string; name: string };

type Props = {
  companyId: string;
  services: ServiceRow[];
  sectorLabels: Record<string, string>;
  sectorColors: Record<string, string>;
  /** Setores que o usuário atual pode gerenciar (contratar e escolher os responsáveis). */
  manageableSectors: SectorOption[];
  /** Usuários elegíveis como responsável, por setor (já filtrado: membros do setor + admins). */
  usersBySector: Record<string, UserOption[]>;
  addAction: (companyId: string, sectorCode: string) => Promise<ServiceState>;
  marcarAction: (serviceId: string, userId: string, marcado: boolean) => Promise<ServiceState>;
};

// "Serviços contratados" com os responsáveis por setor (a "tag" do Acessorias):
// contratar setor e escolher quem atende, sem sair da ficha da empresa.
//
// Em cartões desde 07/12/2026 (Notion, ponto 26, opção A, MEL-1203): um cartão
// por setor, com o filete na cor do setor à esquerda (acento de setor, nunca o
// fundo inteiro), o nome e os responsáveis; "+ Contratar setor" abre a lista
// dos setores que a pessoa gerencia. O bloco se explica sozinho até vazio.
//
// Mais de um responsável desde 09/12/2026 (MEL-1283, escolha 1.1 A): os
// avatares empilhados e os nomes escritos (`PessoasEmpilhadas`); o lápis abre a
// escolha de várias pessoas (`EscolhaMultipla`), e cada marca grava na hora.
// Quem não gerencia o setor só vê os nomes.
export function ServicesSection({
  companyId,
  services,
  sectorLabels,
  sectorColors,
  manageableSectors,
  usersBySector,
  addAction,
  marcarAction,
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

  return (
    <Card as="section" aria-labelledby="servicos-contratados" className="@container p-5">
      <h2 id="servicos-contratados" className="mb-3 text-section font-semibold text-fg">
        Serviços contratados
      </h2>

      {services.length === 0 && <VazioDeSecao>Nenhum setor contratado ainda.</VazioDeSecao>}

      <ul className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
        {services.map((s) => {
          const canManageThis = manageableSectors.some((m) => m.code === s.sectorCode);
          const nome = sectorLabels[s.sectorCode] ?? s.sectorCode;
          const ativo = s.status === "ACTIVE";
          const pessoas: PessoaEmpilhada[] = s.responsaveis.map((r) => ({ id: r.id, nome: r.nome, foto: r.foto }));
          return (
            <li
              key={s.id}
              className="min-w-0 rounded-md border border-l-4 border-border bg-surface p-3"
              style={{ borderLeftColor: ativo ? (sectorColors[s.sectorCode] ?? "var(--c41-fg-muted)") : "var(--c41-fg-muted)" }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate text-label font-semibold text-fg">{nome}</span>
                {!ativo && <Selo tom="neutro">Inativo</Selo>}
                {canManageThis && (
                  <span className="ml-auto shrink-0">
                    <EscolherResponsaveis
                      servicoId={s.id}
                      setor={nome}
                      responsaveis={s.responsaveis}
                      elegiveis={usersBySector[s.sectorCode] ?? []}
                      marcarAction={marcarAction}
                    />
                  </span>
                )}
              </div>
              <PessoasEmpilhadas pessoas={pessoas} className="mt-1.5" />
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

/**
 * O lápis do cartão do setor: abre a escolha de várias pessoas, a mesma peça
 * do campo de cargos dos Contatos. Cada marca grava na hora; a etiqueta muda
 * antes da resposta e volta se a gravação falhar.
 */
function EscolherResponsaveis({
  servicoId,
  setor,
  responsaveis,
  elegiveis,
  marcarAction,
}: {
  servicoId: string;
  setor: string;
  responsaveis: Responsavel[];
  elegiveis: UserOption[];
  marcarAction: Props["marcarAction"];
}) {
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [escolhidos, setEscolhidos] = useState<string[]>(() => responsaveis.map((r) => r.id));

  // As pessoas do setor e os administradores; quem já é responsável e saiu do
  // setor continua na lista, para dar para tirar.
  const opcoes = [
    ...elegiveis.map((u) => ({ value: u.id, label: u.name })),
    ...responsaveis.filter((r) => !elegiveis.some((u) => u.id === r.id)).map((r) => ({ value: r.id, label: r.nome })),
  ];

  function mudar(novos: string[]) {
    const antes = escolhidos;
    const entrou = novos.find((id) => !antes.includes(id));
    const saiu = antes.find((id) => !novos.includes(id));
    const userId = entrou ?? saiu;
    if (!userId) return;
    const marcado = !!entrou;
    // Quem entra vai para o fim; o principal só muda quando ele mesmo sai.
    setEscolhidos(marcado ? [...antes, userId] : antes.filter((id) => id !== userId));
    startTransition(async () => {
      const r = await marcarAction(servicoId, userId, marcado);
      if (r?.error) {
        setEscolhidos(antes);
        toast.error(r.error);
        return;
      }
      toast.success("Responsáveis atualizados.");
    });
  }

  return (
    <Popover
      width={300}
      align="right"
      aria-label={`Responsáveis — ${setor}`}
      trigger={({ open, toggle }) => (
        <IconButton size="sm" variant="ghost" onClick={toggle} aria-expanded={open} aria-haspopup="dialog" title={`Escolher os responsáveis do ${setor}`}>
          <Pencil size={14} aria-hidden />
        </IconButton>
      )}
    >
      <p className="c41-rotulo mb-1.5">Responsáveis · {setor}</p>
      <EscolhaMultipla
        id={`responsaveis-${servicoId}`}
        aria-label={`Buscar pessoa do ${setor}`}
        placeholder="Buscar pessoa…"
        opcoes={opcoes}
        valores={escolhidos}
        onChange={mudar}
      />
      <p className="mt-2 text-helper text-fg-muted">Aparecem as pessoas do {setor} e os administradores. Cada marca grava na hora.</p>
    </Popover>
  );
}
