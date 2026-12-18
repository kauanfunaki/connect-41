"use client";

import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";
import { AcoesDeLinha } from "@/components/shared/AcoesDeLinha";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { EmptyState } from "@/components/ui/EmptyState";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaNoDesktop } from "@/components/shared/ListaResponsiva";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { maskCpf } from "@/lib/format";
import { SITUACAO_DO_VINCULO } from "@/lib/colaboradores/situacao";
import type { PersonEmploymentStatus } from "@/generated/prisma/enums";
import { enderecoDe } from "@/lib/enderecoCurto";

export type LinhaDaTabelaDeColaboradores = {
  id: string;
  /** O número da pessoa: os links vão pelo endereço curto, /pessoas/pessoa-12 (10/11/2026). */
  number?: number;
  name: string;
  /** O cadastro — inativo é arquivado, e só aparece com o filtro. */
  active: boolean;
  cpf: string | null;
  photoUrl: string | null;
  cargo: string | null;
  situacao: PersonEmploymentStatus;
  /** "03/03/2021", já formatado no servidor (data de calendário). */
  admissao: string | null;
  empresa: { id: string; number?: number; nome: string } | null;
};

type Props = {
  linhas: LinhaDaTabelaDeColaboradores[];
  canCreate: boolean;
  /** A coluna Empresa — na busca em todas as empresas; na lista de uma empresa, ela é o seletor. */
  mostrarEmpresa?: boolean;
  definirAtivoPessoasEmMassa: (ids: string[], ativo: boolean) => Promise<{ error: string } | void>;
  /**
   * Quem vê a lista só pelo "Também em…" (08/12/2026, BUG-1273): o inativar e
   * o reativar aparecem desabilitados, com este motivo.
   */
  semFolha?: string | null;
};

const MOLDURA = "bg-surface border border-border rounded-lg overflow-hidden shadow-[var(--c41-shadow-xs)]";

/**
 * A tabela de Colaboradores de clientes (14/10/2026, escolha 1C do Kauan):
 * Nome, Cargo, Situação do vínculo (no `Selo`), Admissão e CPF — o que o DP
 * procura numa empresa. A lista da empresa e a busca em todas usam a mesma
 * tabela; a busca ganha a coluna Empresa.
 *
 * Dentro do `CascoDaTabela`: no computador quem desenha a moldura é o casco;
 * no celular, cartões. Seleção, "Inativar" em massa e o inativar/reativar da
 * linha seguem como eram na tabela de Pessoas (`PessoasTable`), que continua
 * servindo /pessoas com as colunas de cadastro.
 */
export function ColaboradoresTable({ linhas, canCreate, mostrarEmpresa = false, definirAtivoPessoasEmMassa, semFolha = null }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useSelecaoDasLinhas(linhas.map((linha) => linha.id));
  const [confirmAlvo, setConfirmAlvo] = useState<{ tipo: "massa" } | { tipo: "linha"; linha: LinhaDaTabelaDeColaboradores } | null>(null);
  const [pending, startTransition] = useTransition();

  const allSelected = linhas.length > 0 && selected.size === linhas.length;

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(linhas.map((p) => p.id)));
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function confirmarInativacao() {
    if (!confirmAlvo) return;
    const ids = confirmAlvo.tipo === "massa" ? Array.from(selected) : [confirmAlvo.linha.id];
    const aviso = confirmAlvo.tipo === "massa" ? `${ids.length} pessoa(s) inativada(s).` : `${confirmAlvo.linha.name} inativado(a).`;
    startTransition(async () => {
      const r = await definirAtivoPessoasEmMassa(ids, false);
      setSelected(new Set());
      setConfirmAlvo(null);
      if (r && "error" in r) toast.error(r.error);
      else toast.success(aviso);
      // A action revalida /pessoas; esta tela é outra rota.
      router.refresh();
    });
  }

  /** Reativar não pergunta; inativar tira da lista padrão e passa pela confirmação. */
  function toggleAtivo(linha: LinhaDaTabelaDeColaboradores) {
    if (linha.active) {
      setConfirmAlvo({ tipo: "linha", linha });
      return;
    }
    startTransition(async () => {
      const r = await definirAtivoPessoasEmMassa([linha.id], true);
      if (r && "error" in r) toast.error(r.error);
      else toast.success(`${linha.name} reativado(a).`);
      router.refresh();
    });
  }

  function situacao(p: LinhaDaTabelaDeColaboradores) {
    const s = SITUACAO_DO_VINCULO[p.situacao];
    return <Selo tom={s.tom}>{s.rotulo}</Selo>;
  }

  function nome(p: LinhaDaTabelaDeColaboradores, tamanho: 28 | 32) {
    return (
      <Link href={enderecoDe("pessoa", p)} className="flex items-center gap-2.5 min-w-0 font-medium text-fg hover:text-brand transition-colors">
        <AvatarImage src={p.photoUrl} name={p.name} size={tamanho} shape="circle" fontSize={tamanho === 28 ? 11 : 12} />
        <span className="min-w-0 break-words">{p.name}</span>
        {/* O cadastro inativo só aparece com o filtro — e precisa se distinguir. */}
        {!p.active && <Selo tom="neutro">Inativo</Selo>}
      </Link>
    );
  }

  function empresa(p: LinhaDaTabelaDeColaboradores) {
    return p.empresa ? (
      <Link href={enderecoDe("empresa", p.empresa)} className="hover:text-brand transition-colors">
        {p.empresa.nome}
      </Link>
    ) : (
      <span className="text-fg-muted">Sem empresa</span>
    );
  }

  function acoes(p: LinhaDaTabelaDeColaboradores) {
    if (canCreate) return <AcoesDeLinha foraDeOperacao={!p.active} onToggle={() => toggleAtivo(p)} editarHref={`${enderecoDe("pessoa", p)}/editar`} />;
    // Só pelo "Também em…": o botão aparece desabilitado, com o motivo (BUG-1273).
    return semFolha ? (
      <Button variant="ghost" size="xs" disabled title={semFolha}>
        {p.active ? "Inativar" : "Reativar"}
      </Button>
    ) : null;
  }

  if (linhas.length === 0) return <EmptyState icon={<Users />} title="Nenhum colaborador encontrado" />;

  return (
    <>
      {/* Abaixo de md, cartões; de md para cima, a tabela. As duas
          compartilham a seleção — quem esconde uma delas é o CSS. */}
      <div className={`md:hidden ${MOLDURA}`}>
        {canCreate && (
          <div className="flex items-center gap-2.5 px-3 py-2.5 border-b border-border bg-table-header-bg">
            <Checkbox checked={allSelected} onChange={toggleAll} aria-label="Selecionar todos" />
            <span className="c41-rotulo">Selecionar todos</span>
          </div>
        )}
        {linhas.map((p) => (
          <div key={p.id} className={`px-3 py-3 border-b border-border last:border-0 ${selected.has(p.id) ? "bg-selected-bg" : ""}`}>
            <div className="flex items-start gap-2.5">
              {canCreate && (
                <Checkbox checked={selected.has(p.id)} onChange={() => toggleOne(p.id)} aria-label={`Selecionar ${p.name}`} className="mt-1.5" />
              )}
              <div className="min-w-0 flex-1">{nome(p, 32)}</div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-2 text-fg-secondary">
              {situacao(p)}
              {p.cargo && <span>{p.cargo}</span>}
              {p.admissao && <span className="tnum text-fg-muted">Admissão {p.admissao}</span>}
              {maskCpf(p.cpf) !== "—" && <span className="tnum text-fg-muted">{maskCpf(p.cpf)}</span>}
            </div>
            {mostrarEmpresa && (
              <div className="mt-1 text-fs-2 text-fg-secondary">
                <span className="text-fg-muted">Empresa: </span>
                {empresa(p)}
              </div>
            )}
            {canCreate && <div className="mt-2.5 flex justify-end">{acoes(p)}</div>}
          </div>
        ))}
      </div>

      {/* `TabelaNoDesktop padrao`: dentro do `CascoDaTabela`, no computador, o
          casco é o cartão e a tabela perde borda, fundo e sombra (globals.css). */}
      <TabelaNoDesktop padrao className="scroll-x">
        <table className="w-full min-w-215">
          <thead>
            <tr className="border-b border-border bg-table-header-bg">
              {canCreate && (
                <th className="w-10">
                  <Checkbox checked={allSelected} onChange={toggleAll} aria-label="Selecionar todos" />
                </th>
              )}
              <th>Nome</th>
              {mostrarEmpresa && <th>Empresa</th>}
              <th>Cargo</th>
              <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
              <th className={COLUNA_PELO_CONTEUDO}>Admissão</th>
              <th className={COLUNA_PELO_CONTEUDO}>CPF</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {linhas.map((p) => (
              <tr
                key={p.id}
                className={`border-b border-border last:border-0 transition-colors ${selected.has(p.id) ? "bg-selected-bg" : "hover:bg-surface-hover"}`}
              >
                {canCreate && (
                  <td>
                    <Checkbox checked={selected.has(p.id)} onChange={() => toggleOne(p.id)} aria-label={`Selecionar ${p.name}`} />
                  </td>
                )}
                <td>{nome(p, 28)}</td>
                {mostrarEmpresa && <td className="text-fg-secondary">{empresa(p)}</td>}
                <td className="text-fg-secondary">{p.cargo ?? <span className="text-fg-muted">—</span>}</td>
                <td className={COLUNA_PELO_CONTEUDO}>{situacao(p)}</td>
                <td className={`text-fg-secondary tnum ${COLUNA_PELO_CONTEUDO}`}>{p.admissao ?? <span className="text-fg-muted">—</span>}</td>
                <td className={`text-fg-secondary tnum ${COLUNA_PELO_CONTEUDO}`}>{maskCpf(p.cpf)}</td>
                <td className={COLUNA_PELO_CONTEUDO}>{acoes(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>

      <BulkActionBar count={selected.size} onClear={() => setSelected(new Set())}>
        <Button variant="danger" size="sm" onClick={() => setConfirmAlvo({ tipo: "massa" })}>
          Inativar
        </Button>
      </BulkActionBar>

      <ConfirmDialog
        open={confirmAlvo !== null}
        title={confirmAlvo?.tipo === "linha" ? `Inativar ${confirmAlvo.linha.name}?` : `Inativar ${selected.size} pessoa(s)?`}
        description="Fica arquivada (não é excluída) e sai da listagem padrão — para ver de novo, filtre por inativos. Dá para reativar depois."
        confirmLabel="Inativar"
        destructive
        pending={pending}
        onConfirm={confirmarInativacao}
        onCancel={() => setConfirmAlvo(null)}
      />
    </>
  );
}
