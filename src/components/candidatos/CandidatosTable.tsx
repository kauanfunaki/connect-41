"use client";

import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { useTransition } from "react";
import Link from "next/link";
import { UserSearch } from "lucide-react";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { maskCpf } from "@/lib/format";
import { EmptyState } from "@/components/ui/EmptyState";
import { useConfirm } from "@/components/ui/useConfirm";
import { StatusDot } from "@/components/shared/StatusDot";
import { EtiquetaColorida } from "@/components/ui/EtiquetaColorida";
import { COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";

// O cabeçalho (caixa alta, 11px, cor) é o do casco (`.c41-tabela`).
const TH = "px-4 py-3";
const TH_CURTA = `${TH} ${COLUNA_PELO_CONTEUDO}`;

type Row = {
  id: string;
  name: string;
  active: boolean;
  cpf: string | null;
  email: string | null;
  candidaturasCount: number;
  createdAtLabel: string;
  tags: { id: string; name: string; color: string }[];
};

type Props = {
  candidatos: Row[];
  canCreate: boolean;
  inativarCandidatosEmMassa: (ids: string[]) => Promise<void>;
  reativarCandidatosEmMassa: (ids: string[]) => Promise<void>;
};

export function CandidatosTable({ candidatos, canCreate, inativarCandidatosEmMassa, reativarCandidatosEmMassa }: Props) {
  const [selected, setSelected] = useSelecaoDasLinhas(candidatos.map((linha) => linha.id));
  const [, startTransition] = useTransition();
  const { dialog, requestConfirm } = useConfirm();

  const allSelected = candidatos.length > 0 && selected.size === candidatos.length;

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(candidatos.map((c) => c.id)));
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // "Inativar" só com ativo entre os marcados, e "Reativar" só com inativo: na
  // situação "Todos" os dois aparecem, cada um com a parte dele.
  const marcados = candidatos.filter((c) => selected.has(c.id));
  const ativosMarcados = marcados.filter((c) => c.active).map((c) => c.id);
  const inativosMarcados = marcados.filter((c) => !c.active).map((c) => c.id);

  // Sem confirmação: reativar não tira nada, e se desfaz inativando.
  function applyReativar() {
    setSelected(new Set());
    startTransition(() => {
      reativarCandidatosEmMassa(inativosMarcados);
    });
  }

  function applyInativar() {
    const n = ativosMarcados.length;
    requestConfirm({ title: n === 1 ? "Inativar o candidato selecionado?" : `Inativar ${n} candidatos selecionados?`, confirmLabel: "Inativar" }, () => {
      const ids = ativosMarcados;
      setSelected(new Set());
      startTransition(() => {
        inativarCandidatosEmMassa(ids);
      });
      return Promise.resolve();
    });
  }

  // Ativo/inativo de cadastro é o `StatusDot`, como em Colaboradores de
  // clientes (`PessoasTable`): esta era a única tela com pílula para isso
  // (auditoria DRG-07, 07/10/2026). Mora num helper porque cartão e tabela
  // mostram o mesmo.
  function pilulaStatus(c: Row) {
    return (
      <StatusDot
        color={c.active ? "var(--c41-success)" : "var(--c41-fg-muted)"}
        label={c.active ? "Ativo" : "Inativo"}
      />
    );
  }

  function tagsDoCandidato(c: Row) {
    if (c.tags.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1">
        {c.tags.map((t) => (
          <EtiquetaColorida key={t.id} cor={t.color}>
            {t.name}
          </EtiquetaColorida>
        ))}
      </div>
    );
  }

  /**
   * O mesmo candidato, em cartão, para telas estreitas — a tabela tem 8
   * colunas e largura mínima, e no celular e-mail e candidaturas nasceriam
   * fora da tela. O nome abre a ficha, como na tabela (o botão "Editar", que
   * levava ao formulário inteiro, saiu em 14/10/2026: corrigir é na ficha).
   *
   * O e-mail sobe para logo abaixo do nome pelo mesmo motivo de /pessoas: o
   * CPF chega mascarado e não identifica ninguém sozinho.
   */
  function cartaoCandidato(c: Row) {
    const cpf = maskCpf(c.cpf);

    return (
      <div
        key={c.id}
        className={`px-3 py-3 border-b border-border last:border-0 ${
          selected.has(c.id) ? "bg-selected-bg" : ""
        }`}
      >
        <div className="flex items-start gap-2.5">
          {canCreate && (
            <Checkbox
              checked={selected.has(c.id)}
              onChange={() => toggleOne(c.id)}
              aria-label={`Selecionar ${c.name}`}
              className="mt-1"
            />
          )}
          <div className="min-w-0 flex-1">
            <Link href={`/candidatos/${c.id}`} className="font-semibold text-fg hover:text-brand transition-colors break-words">
              {c.name}
            </Link>
            {c.email && <p className="text-micro text-fg-muted break-all">{c.email}</p>}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-2 text-fg-muted">
          {pilulaStatus(c)}
          {cpf !== "—" && <span className="tnum">{cpf}</span>}
          {/* Sem coluna para explicar o número, ele vem com a palavra junto. */}
          <span className="tnum">
            {c.candidaturasCount} candidatura{c.candidaturasCount !== 1 ? "s" : ""}
          </span>
          <span className="tnum">Cadastrado em {c.createdAtLabel}</span>
        </div>

        {c.tags.length > 0 && <div className="mt-2">{tagsDoCandidato(c)}</div>}
      </div>
    );
  }

  // Mora no `CascoDaTabela` da tela (DRG-13, 07/10/2026): no computador o
  // casco desenha a moldura da barra e da tabela juntas; no celular a barra é
  // um cartão próprio, e a lista de cartões ganha o seu logo abaixo.
  return (
    <>
      <div>
        {candidatos.length === 0 ? (
          <EmptyState icon={<UserSearch />} title="Nenhum candidato encontrado" />
        ) : (
          <>
          {/* Abaixo de md, cartões; de md para cima, a tabela. */}
          <div className="md:hidden bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] overflow-hidden">
            {canCreate && (
              <div className="flex items-center gap-2.5 px-3 py-2.5 border-b border-border bg-table-header-bg">
                <Checkbox checked={allSelected} onChange={toggleAll} aria-label="Selecionar todos" />
                <span className="c41-rotulo">Selecionar todos</span>
              </div>
            )}
            {candidatos.map((c) => cartaoCandidato(c))}
          </div>

          {/* Casco padrão (`.c41-tabela`, polimento de 30/09): centralizada,
              cabeçalho com fundo e o fio azul no hover — o mesmo de /pessoas.
              A tag filtra no servidor, pelo painel do Filtros (era o funil da
              coluna até 07/12/2026, MEL-1206).
              Pente fino de 05/12/2026 (BUG-1078), no padrão de Tabelas
              (MEL-1067): as colunas curtas pelo conteúdo, o e-mail numa linha
              com a dica e "Cadastrado em" só a partir de 1280px — em 768px o
              Nome virava três linhas enquanto o e-mail sobrava. */}
          <div className="c41-tabela scroll-x overflow-x-auto hidden md:block">
          <table className="w-full min-w-180">
            <thead>
              <tr className="border-b border-border bg-table-header-bg">
                {canCreate && (
                  <th className="w-10 px-4 py-3">
                    <Checkbox checked={allSelected} onChange={toggleAll} aria-label="Selecionar todos" />
                  </th>
                )}
                <th className={TH}>Nome</th>
                <th className={TH_CURTA}>Status</th>
                <th className={TH}>
                  Tags
                </th>
                <th className={TH_CURTA}>CPF</th>
                <th className={TH}>E-mail</th>
                <th className={TH_CURTA}>Candidaturas</th>
                <th className={`${TH_CURTA} hidden xl:table-cell`}>Cadastrado em</th>
              </tr>
            </thead>
            <tbody>
              {candidatos.map((c) => (
                <tr
                  key={c.id}
                  className={`border-b border-border last:border-0 transition-colors ${selected.has(c.id) ? "bg-selected-bg" : ""}`}
                >
                  {canCreate && (
                    <td className="px-4 py-3">
                      <Checkbox checked={selected.has(c.id)} onChange={() => toggleOne(c.id)} aria-label={`Selecionar ${c.name}`} />
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <Link href={`/candidatos/${c.id}`} className="font-semibold text-fg hover:text-brand transition-colors">
                      {c.name}
                    </Link>
                  </td>
                  <td className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>{pilulaStatus(c)}</td>
                  <td className="px-4 py-3">
                    {tagsDoCandidato(c) ?? <span className="text-fg-muted">—</span>}
                  </td>
                  <td className={`px-4 py-3 text-fg-muted tnum ${COLUNA_PELO_CONTEUDO}`}>{maskCpf(c.cpf)}</td>
                  <td className="px-4 py-3 text-fg-muted">
                    <TextoDaCelula largura="max-w-56" title={c.email ?? undefined}>{c.email ?? "—"}</TextoDaCelula>
                  </td>
                  <td className={`px-4 py-3 text-fg-muted tnum ${COLUNA_PELO_CONTEUDO}`}>{c.candidaturasCount}</td>
                  <td className={`px-4 py-3 text-fg-muted tnum hidden xl:table-cell ${COLUNA_PELO_CONTEUDO}`}>{c.createdAtLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          </>
        )}
      </div>

      <BulkActionBar count={selected.size} onClear={() => setSelected(new Set())}>
        {inativosMarcados.length > 0 && (
          <Button variant="secondary" size="sm" onClick={applyReativar}>
            Reativar
          </Button>
        )}
        {ativosMarcados.length > 0 && (
          <Button variant="danger" size="sm" onClick={applyInativar}>
            Inativar
          </Button>
        )}
      </BulkActionBar>
      {dialog}
    </>
  );
}
