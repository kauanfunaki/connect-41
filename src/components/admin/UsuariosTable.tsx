"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Pencil, Power, PowerOff, Trash2, UserRoundCog } from "lucide-react";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { StatusDot } from "@/components/shared/StatusDot";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { normalizar } from "@/lib/buscaDeTelas";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { SetoresDaPessoa } from "@/components/ui/SetoresDaPessoa";
import { rotuloDosSetores } from "@/lib/auth/todosOsSetores";
import type { UserRole } from "@/generated/prisma/enums";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { useConfirm } from "@/components/ui/useConfirm";
import { MenuDaLinhaDoAdmin } from "@/components/admin/AcoesDoItem";
import { ExcluirCadastro } from "@/components/exclusao/ExcluirCadastro";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";

type SectorTag = { code: string; label: string; color: string };
type Row = {
  id: string;
  name: string;
  /** A foto ao lado do nome (04/12/2026, BUG-1047); sem foto, as iniciais. */
  photoUrl?: string | null;
  email: string;
  roleLabel: string;
  /** O papel decide se a linha mostra "Todos os setores" (melhoria-974). */
  role: UserRole;
  active: boolean;
  sectors: SectorTag[];
};

type Props = {
  users: Row[];
  currentUserId: string;
  /** Administrador com a assinatura em dia (13/10/2026) — o "⋯" ganha o Excluir. */
  podeExcluir: boolean;
  sectorOptions: { value: string; label: string }[];
  alternarAtivoUsuario: (id: string, novoStatus: boolean) => Promise<void>;
  alternarAtivoEmMassa: (ids: string[], novoStatus: boolean) => Promise<void>;
  atribuirSetorEmMassa: (ids: string[], sectorCode: string) => Promise<void>;
};

export function UsuariosTable({
  users,
  currentUserId,
  podeExcluir,
  sectorOptions,
  alternarAtivoUsuario,
  alternarAtivoEmMassa,
  atribuirSetorEmMassa,
}: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // As linhas que o funil das colunas deixou na tela (avisadas pela
  // TabelaFiltravel). Sem isso, "Selecionar todos" com o funil em "Operador"
  // marcaria também os administradores escondidos — e o "Desativar" em massa
  // os levaria junto.
  const [naTela, setNaTela] = useState<Set<string>>(() => new Set(users.map((u) => u.id)));
  const [bulkSector, setBulkSector] = useState(sectorOptions[0]?.value ?? "");
  const [, startTransition] = useTransition();
  const { dialog, requestConfirm } = useConfirm();
  // A conta que está no diálogo de exclusão (13/10/2026). A lista é só de
  // administrador, e o diálogo diz quando a conta não pode sair (a própria, o
  // último administrador, Super Admin pelas mãos de um Admin).
  const [excluindo, setExcluindo] = useState<Row | null>(null);
  // A busca (25/11/2026, melhoria-810): pelo nome ou pelo e-mail, sem acento
  // e sem caixa. A lista vem inteira, então filtra no navegador, junto com o
  // funil das colunas.
  const [busca, setBusca] = useState("");
  const termo = normalizar(busca);
  const visiveis = termo ? users.filter((u) => normalizar(`${u.name} ${u.email}`).includes(termo)) : users;


  const selecionaveis = visiveis.filter((u) => u.id !== currentUserId && naTela.has(u.id));
  const allSelected = selecionaveis.length > 0 && selecionaveis.every((u) => selected.has(u.id));
  // A ação em massa leva só o que está à vista.
  const selecionadosNaTela = new Set([...selected].filter((id) => naTela.has(id)));

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(selecionaveis.map((u) => u.id)));
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /**
   * Desativar/reativar uma conta, pelo "⋯" da linha. Era um interruptor
   * "Ativo" na coluna de ações — o mesmo dado da coluna Status, duas colunas
   * adiante, e a um clique acidental de tirar o acesso de alguém. O texto da
   * confirmação é o de antes.
   */
  function alternarAtivo(u: Row) {
    const title = u.active ? `Desativar "${u.name}"?` : `Reativar "${u.name}"?`;
    const description = u.active ? "A pessoa perderá acesso ao Connect." : undefined;
    requestConfirm(
      { title, description, destructive: u.active, confirmLabel: u.active ? "Desativar" : "Reativar" },
      () => alternarAtivoUsuario(u.id, !u.active)
    );
  }

  // Editar é botão; desativar/reativar vai no "⋯" (conferência de 30/09).
  function acoes(u: Row) {
    const isSelf = u.id === currentUserId;
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <Button variant="secondary" size="xs" href={`/admin/usuarios?editar=${u.id}`} scroll={false}>
          <Pencil size={11} /> Editar
        </Button>
        {!isSelf && (
          <MenuDaLinhaDoAdmin rotulo={`Mais ações de ${u.name}`}>
            {(fechar) => (
              <>
                <ItemDoMenu
                  icone={u.active ? <PowerOff /> : <Power />}
                  danger={u.active}
                  onClick={() => {
                    fechar();
                    alternarAtivo(u);
                  }}
                >
                  {u.active ? "Desativar" : "Reativar"}
                </ItemDoMenu>
                {podeExcluir && (
                  <ItemDoMenu
                    icone={<Trash2 />}
                    danger
                    onClick={() => {
                      fechar();
                      setExcluindo(u);
                    }}
                  >
                    Excluir
                  </ItemDoMenu>
                )}
              </>
            )}
          </MenuDaLinhaDoAdmin>
        )}
      </span>
    );
  }

  // Os chips de setor são idênticos na tabela e no cartão, com a mesma regra de
  // "3 e depois +N" — extraídos para não virar mais uma cópia de um markup que
  // já se repetia.
  // Desde 02/12/2026 (melhoria-974) pelo `SetoresDaPessoa`: quem vê o
  // escritório inteiro aparece com "Todos os setores", e o "+N" usa a dica do app.
  function chipsDeSetor(u: Row) {
    return <SetoresDaPessoa role={u.role} setores={u.sectors} max={3} />;
  }

  /**
   * O mesmo usuário, em cartão, para telas estreitas — a tabela é
   * `min-w-[900px]` dentro de um `overflow-x-auto`. O status aparece para
   * todas as contas: desde que o interruptor foi para o "⋯", é o único lugar
   * do cartão que diz se a conta está ativa.
   */
  function cartaoUsuario(u: Row) {
    const isSelf = u.id === currentUserId;

    return (
      <div
        key={u.id}
        className={`px-3 py-3 border-b border-border last:border-0 ${
          selected.has(u.id) ? "bg-selected-bg" : ""
        }`}
      >
        <div className="flex items-start gap-2.5">
          {isSelf ? (
            // Espaço reservado: sem ele, o nome da própria conta ficaria
            // desalinhado dos demais cartões da lista.
            <span className="w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Checkbox
              checked={selected.has(u.id)}
              onChange={() => toggleOne(u.id)}
              aria-label={`Selecionar ${u.name}`}
              className="mt-1"
            />
          )}
          <AvatarImage src={u.photoUrl ?? null} name={u.name} size={32} fontSize={12} />
          <div className="min-w-0 flex-1">
            <Link
              href={`/admin/usuarios?editar=${u.id}`}
              scroll={false}
              className="font-medium text-fg break-words"
            >
              {u.name}
            </Link>
            {isSelf && <span className="text-fs-2 text-fg-muted ml-1.5">(você)</span>}
            <p className="text-micro text-fg-muted break-all">{u.email}</p>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-2 text-fg-secondary">
          <StatusDot
            color={u.active ? "var(--c41-success)" : "var(--c41-fg-muted)"}
            label={u.active ? "Ativo" : "Inativo"}
          />
          <span>{u.roleLabel}</span>
        </div>

        <div className="mt-2">{chipsDeSetor(u)}</div>

        <div className="mt-2.5 flex items-center justify-end">{acoes(u)}</div>
      </div>
    );
  }

  function applyToggle(novoStatus: boolean) {
    const ids = Array.from(selecionadosNaTela);
    setSelected(new Set());
    startTransition(() => {
      alternarAtivoEmMassa(ids, novoStatus);
    });
  }

  function applySector() {
    if (!bulkSector) return;
    const ids = Array.from(selecionadosNaTela);
    setSelected(new Set());
    startTransition(() => {
      atribuirSetorEmMassa(ids, bulkSector);
    });
  }

  if (users.length === 0) {
    return (
      <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)]">
        <EmptyState icon={<UserRoundCog />} title="Nenhum usuário cadastrado ainda" />
      </div>
    );
  }

  // A contagem na barra do casco (02/12/2026, melhoria-975): era "N usuários
  // cadastrados" no subtítulo da tela e, com busca, um segundo número ao lado
  // do campo. Agora um só, que acompanha a busca.
  return (
    <>
    <CascoDaTabela
      contagem={<span role="status">{contarItens(visiveis.length, "usuário", "usuários")}</span>}
      busca={
        <CampoDeBusca
          compact
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome ou e-mail"
          aria-label="Buscar usuários"
          className="w-80 max-w-full"
        />
      }
    >

      {/* Abaixo de md, cartões; de md para cima, a tabela. As duas
          compartilham a seleção — quem esconde uma delas é o CSS. */}
      <div className="md:hidden bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] overflow-hidden">
        <div className="flex items-center gap-2.5 px-3 py-2.5 border-b border-border bg-table-header-bg">
          <Checkbox checked={allSelected} onChange={toggleAll} aria-label="Selecionar todos" />
          <span className="c41-rotulo">
            Selecionar todos
          </span>
        </div>
        {visiveis.map((u) => cartaoUsuario(u))}
        {!visiveis.length && <p className="px-4 py-6 text-center text-ui text-fg-muted">Nenhum usuário com “{busca.trim()}”.</p>}
      </div>
      {!visiveis.length && (
        <p className="c41-sem-linhas hidden md:block text-center text-ui text-fg-muted">
          Nenhum usuário com “{busca.trim()}”.
        </p>
      )}

      {/* Casco padrão e funil nas colunas de valor repetido — papel, setores e
          status (polimento de 30/09). A lista vem inteira, então o funil filtra
          no navegador. Setores filtra pela combinação que a pessoa tem. */}
      <TabelaFiltravel
        onLinhasVisiveis={setNaTela}
        linhas={visiveis.map((u) => ({
          id: u.id,
          valores: {
            papel: u.roleLabel,
            // O funil filtra pelo que a coluna mostra: "Todos os setores" para quem vê tudo.
            setores: rotuloDosSetores(
              u.role,
              u.sectors.map((s) => s.label).sort((a, b) => a.localeCompare(b, "pt-BR")),
              "",
            ),
            status: u.active ? "Ativo" : "Inativo",
          },
        }))}
      >
        <div className="c41-tabela scroll-x overflow-x-auto hidden md:block bg-surface border border-border rounded-lg">
          <table className="w-full min-w-[900px]">
            <thead>
              <tr className="border-b border-border bg-table-header-bg">
                <th className="w-10 px-4 py-3">
                  <Checkbox checked={allSelected} onChange={toggleAll} aria-label="Selecionar todos" />
                </th>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">
                  <FiltroDaColuna rotulo="Papel" chave="papel" />
                </th>
                <th className="px-4 py-3">
                  <FiltroDaColuna rotulo="Setores" chave="setores" />
                </th>
                <th className="px-4 py-3">
                  <FiltroDaColuna rotulo="Status" chave="status" align="right" />
                </th>
                <th className="px-4 py-3">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <LinhaFiltravel
                    key={u.id}
                    id={u.id}
                    className={`border-b border-border last:border-0 ${selected.has(u.id) ? "bg-selected-bg" : ""}`}
                  >
                    <td className="px-4 py-3">
                      {!isSelf && (
                        <Checkbox
                          checked={selected.has(u.id)}
                          onChange={() => toggleOne(u.id)}
                          aria-label={`Selecionar ${u.name}`}
                        />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {/* A foto encostada à esquerda da célula e o nome no centro
                          (BUG-1082): três colunas, com um vazio do tamanho da foto à
                          direita, para todas as fotos ficarem numa linha vertical e
                          os nomes alinhados entre si, sem passar por cima da foto. */}
                      <span className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5">
                        <AvatarImage src={u.photoUrl ?? null} name={u.name} size={28} fontSize={11} />
                        {/* Sem min-w-0: a coluna do nome não encolhe abaixo da palavra
                            mais longa (em 768 px, com o e-mail numa linha, ela ia a uma
                            letra por linha); o nome quebra entre as palavras. */}
                        <span className="break-words text-center">
                          <Link href={`/admin/usuarios?editar=${u.id}`} scroll={false} className="font-medium text-fg hover:text-brand transition-colors">
                            {u.name}
                          </Link>
                          {isSelf && <span className="text-fs-2 text-fg-muted ml-1.5">(você)</span>}
                        </span>
                        <span aria-hidden className="size-7" />
                      </span>
                    </td>
                    {/* O e-mail numa linha, com a dica, e o papel sem quebra (pente
                        fino de 05/12/2026, BUG-1078): em 768px o e-mail tomava a
                        linha e o nome ficava em duas ou três. */}
                    <td className="px-4 py-3 text-fg-secondary">
                      <TextoDaCelula largura="max-w-56" title={u.email}>{u.email}</TextoDaCelula>
                    </td>
                    <td className={`px-4 py-3 text-fg-secondary ${COLUNA_PELO_CONTEUDO}`}>{u.roleLabel}</td>
                    <td className="px-4 py-3">{chipsDeSetor(u)}</td>
                    <td className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                      <StatusDot
                        color={u.active ? "var(--c41-success)" : "var(--c41-fg-muted)"}
                        label={u.active ? "Ativo" : "Inativo"}
                      />
                    </td>
                    <td className="px-4 py-3">{acoes(u)}</td>
                  </LinhaFiltravel>
                );
              })}
            </tbody>
          </table>
        </div>
      </TabelaFiltravel>
    </CascoDaTabela>

      {dialog}
      {excluindo && (
        <ExcluirCadastro
          tipo="usuario"
          id={excluindo.id}
          nome={excluindo.name}
          aberto
          onFechar={() => setExcluindo(null)}
          depois="atualizar"
        />
      )}

      <BulkActionBar count={selecionadosNaTela.size} onClear={() => setSelected(new Set())}>
        <Button
          variant="success"
          size="sm"
          onClick={() => applyToggle(true)}
        >
          Ativar
        </Button>
        <Button
          variant="danger"
          size="sm"
          onClick={() => applyToggle(false)}
        >
          Desativar
        </Button>
        {sectorOptions.length > 0 && (
          <>
            {/* Compacto, na altura dos botões sm da barra (era o select de
                formulário, 4px mais alto que os vizinhos). */}
            <Select
              compact
              className="w-44"
              aria-label="Setor a atribuir"
              value={bulkSector}
              onChange={(e) => setBulkSector(e.target.value)}
            >
              {sectorOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
            <Button
              variant="primary"
              size="sm"
              onClick={applySector}
            >
              Atribuir setor
            </Button>
          </>
        )}
      </BulkActionBar>
    </>
  );
}
