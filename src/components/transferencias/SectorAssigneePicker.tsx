"use client";

import { useMemo, useState } from "react";
import { Check, Search, User, UserCheck, X } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dropdown } from "@/components/ui/Dropdown";
import { AvatarImage } from "@/components/shared/AvatarImage";

/** A foto (05/12/2026, MEL-1124): sem ela, as iniciais. */
type UserOption = { id: string; name: string; photoUrl?: string | null };

type Props = {
  /** Sem `name`, o seletor não escreve campos no formulário — quem controla escreve. */
  name?: string;
  options: UserOption[];
  defaultValue?: string[];
  /**
   * Controlado (10/11/2026): a nova transferência em três passos guarda os
   * responsáveis de cada setor no próprio estado, para o passo de revisão
   * mostrá-los e para não perdê-los quando o bloco do setor fecha.
   */
  value?: string[];
  onChange?: (ids: string[]) => void;
  /** O nome do botão para o leitor de tela, quando há um seletor por setor ("Responsáveis do Fiscal"). */
  rotulo?: string;
  /**
   * A opção explícita de não escolher ninguém (17/11/2026, melhoria-705): "A
   * coordenação do Fiscal decide". É o rótulo do botão quando ninguém está
   * marcado e a primeira linha da lista, que tira todos.
   */
  semNinguem?: string;
};

// Mesmo padrão de busca+lista do AssigneeToggleList (Kanban), agora também
// multi-seleção — uma demanda pode cair em mais de uma pessoa do mesmo setor.
// A diferença pro Kanban é que aqui a transferência ainda não existe, então não
// há action assíncrona por clique: cada selecionado vira um campo hidden que vai
// junto no submit do formulário inteiro (o servidor lê com form.getAll).
export function SectorAssigneePicker({ name, options, defaultValue = [], value, onChange, rotulo, semNinguem }: Props) {
  const [interno, setInterno] = useState<string[]>(defaultValue);
  const selectedIds = value ?? interno;
  const setSelectedIds = (proximo: string[] | ((anterior: string[]) => string[])) => {
    const ids = typeof proximo === "function" ? proximo(selectedIds) : proximo;
    if (value === undefined) setInterno(ids);
    onChange?.(ids);
  };
  const [query, setQuery] = useState("");

  const selectedUsers = options.filter((u) => selectedIds.includes(u.id));
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = useMemo(
    () => options.filter((u) => normalizedQuery === "" || u.name.toLowerCase().includes(normalizedQuery)),
    [options, normalizedQuery]
  );

  function toggle(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  if (options.length === 0) {
    return <p className="text-fs-2 text-fg-muted">{semNinguem ?? "Nenhum membro elegível neste setor."}</p>;
  }

  const label =
    selectedUsers.length === 0
      ? (semNinguem ?? "Definir responsáveis")
      : selectedUsers.length === 1
        ? selectedUsers[0].name
        : `${selectedUsers.length} responsáveis`;

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <Dropdown
        width={240}
        trigger={({ open, toggle: toggleOpen }) => (
          <button
            type="button"
            onClick={toggleOpen}
            aria-expanded={open}
            aria-label={rotulo ? `${rotulo}: ${label}` : undefined}
            // 44px no celular, para o dedo (10/11/2026); 32px na mesa.
            className={`inline-flex items-center gap-1.5 h-11 sm:h-8 px-2.5 rounded-md border text-fs-2 transition-colors ${
              selectedUsers.length > 0 || semNinguem
                ? "border-border-strong text-fg"
                : "border-dashed border-border-strong text-fg-muted hover:text-fg hover:bg-surface-hover"
            }`}
          >
            {selectedUsers.length === 0 && semNinguem ? (
              <UserCheck size={12} aria-hidden />
            ) : selectedUsers.length === 1 ? (
              // A foto de quem responde, e não o ícone genérico (05/12/2026, MEL-1124).
              <AvatarImage src={selectedUsers[0].photoUrl ?? null} name={selectedUsers[0].name} size={20} fontSize={8} />
            ) : (
              <User size={12} aria-hidden />
            )}
            {label}
          </button>
        )}
      >
        {() => (
          <div className="space-y-2.5">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar responsável…"
              icon={<Search size={14} />}
              compact
              aria-label="Buscar responsável"
            />
            {/* Sem close() ao escolher: em multi-seleção o normal é marcar
                vários seguidos, e fechar a cada clique obrigaria a reabrir. */}
            <div className="flex flex-col gap-0.5 max-h-[200px] overflow-y-auto">
              {semNinguem && normalizedQuery === "" && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  aria-pressed={selectedIds.length === 0}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-fs-2 text-fg-secondary hover:bg-surface-hover hover:text-fg transition-colors"
                >
                  <UserCheck size={14} aria-hidden className="flex-shrink-0 text-fg-muted" />
                  <span className="flex-1">{semNinguem}</span>
                  {selectedIds.length === 0 && <Check size={14} aria-hidden className="text-brand" />}
                </button>
              )}
              {filtered.length === 0 ? (
                <p className="text-fs-2 text-fg-muted py-1">Nenhum responsável encontrado.</p>
              ) : (
                filtered.map((u) => (
                  <label
                    key={u.id}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer text-fs-2 text-fg-secondary hover:bg-surface-hover hover:text-fg transition-colors"
                  >
                    <Checkbox checked={selectedIds.includes(u.id)} onChange={() => toggle(u.id)} />
                    <AvatarImage src={u.photoUrl ?? null} name={u.name} size={20} fontSize={8} />
                    <span className="min-w-0 truncate">{u.name}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        )}
      </Dropdown>

      {selectedUsers.length > 1 &&
        selectedUsers.map((u) => (
          <span
            key={u.id}
            className="inline-flex items-center gap-1 h-6 pl-0.5 pr-1 rounded-full bg-surface-2 text-micro text-fg-secondary"
          >
            <AvatarImage src={u.photoUrl ?? null} name={u.name} size={20} fontSize={8} />
            {u.name}
            <button
              type="button"
              onClick={() => toggle(u.id)}
              className="text-fg-muted hover:text-danger p-0.5"
              aria-label={`Remover ${u.name}`}
            >
              <X size={11} />
            </button>
          </span>
        ))}

      {selectedUsers.length === 1 && (
        <button
          type="button"
          onClick={() => setSelectedIds([])}
          className="text-fg-muted hover:text-danger p-1"
          aria-label="Remover responsável"
        >
          <X size={12} />
        </button>
      )}

      {name && selectedIds.map((id) => <input key={id} type="hidden" name={name} value={id} />)}
    </div>
  );
}
