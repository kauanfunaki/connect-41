"use client";

import { useActionState, useState } from "react";
import type { UsuarioState } from "@/app/(app)/admin/usuarios/actions";
import type { UserRole } from "@/generated/prisma/enums";
import { AjudaDoCampo, AlinhadoAoCampo, CampoForm } from "@/components/ui/CampoForm";
import { SetoresDaPessoa } from "@/components/ui/SetoresDaPessoa";
import { veTodosOsSetores } from "@/lib/auth/todosOsSetores";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormSection } from "@/components/ui/FormSection";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { FormFooter } from "@/components/ui/FormFooter";
import { SeletorDeSetores } from "@/components/ui/SeletorDeSetores";
import { temSetorDeOrigem } from "@/lib/auth/setorDeOrigem";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";

export type UsuarioDefaultValues = {
  id?: string;
  name?: string;
  email?: string;
  role?: UserRole;
  sectors?: string[];
  /** O setor de origem (Ajustes Gerais 6D): só do Administrador e do Super Admin. */
  originSectorCode?: string | null;
  active?: boolean;
};

type Props = {
  action: (prev: UsuarioState, form: FormData) => Promise<UsuarioState>;
  cancelHref: string;
  roleOptions: { value: UserRole; label: string }[];
  /** Os setores ativos, com a cor (a bolinha do seletor). */
  sectorOptions: { value: string; label: string; color?: string }[];
  defaultValues?: UsuarioDefaultValues;
  isSelf?: boolean;
  /**
   * Campos escondidos a mais. A aba Acesso da ficha da pessoa (lote 8,
   * 28/10/2026) manda `personId` e `voltarPara`, para a conta nascer ligada
   * à pessoa e o formulário voltar à ficha.
   */
  extras?: Record<string, string>;
};

export function UsuarioForm({ action, cancelHref, roleOptions, sectorOptions, defaultValues, isSelf, extras }: Props) {
  const [state, formAction, isPending] = useActionState(action, null);
  const isEdit = Boolean(defaultValues?.id);
  // MEL-944 (02/12/2026): na edição a senha só abre no "Trocar senha" — o campo
  // vazio com "Deixe em branco…" parecia pedir uma senha nova. Fechado, o campo
  // nem vai no FormData e o servidor mantém a atual (senha vazia = mantém).
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  // Campos <select>/<input> com `disabled` não são enviados no FormData — quando o próprio
  // usuário está editando seu registro, travamos as opções (papel único, ativo forçado) em
  // vez de desabilitar, para o valor continuar sendo submetido e bater com a regra do servidor.
  // O papel decide se aparece o "Setor de origem" (Ajustes Gerais 6D).
  const [papel, setPapel] = useState<UserRole>(defaultValues?.role ?? "SECTOR_USER");
  const roleOptionsForSelect =
    isSelf && defaultValues?.role
      ? roleOptions.filter((r) => r.value === defaultValues.role)
      : roleOptions;

  return (
    <form action={formAction} className="space-y-6">
      {defaultValues?.id && <input type="hidden" name="id" value={defaultValues.id} />}
      {extras && Object.entries(extras).map(([nome, valor]) => <input key={nome} type="hidden" name={nome} value={valor} />)}

      {state?.error && (
        <Aviso>
          {state.error}
        </Aviso>
      )}

      {/* Duas seções — quem é a pessoa e o que ela acessa. Eram sete blocos
          soltos, com a senha esticada na largura toda e o "Status" como rótulo
          de uma caixa de marcar que já tinha o próprio texto. */}
      <div>
        <FormSection title="Conta">
          <FieldGrid>
            <CampoForm label="Nome" htmlFor="name" required>
              <Input
                id="name"
                name="name"
                type="text"
                required
                defaultValue={defaultValues?.name ?? ""}
                placeholder="Nome completo"
              />
            </CampoForm>
            <CampoForm label="E-mail" htmlFor="email" required>
              <Input
                id="email"
                name="email"
                type="email"
                required
                defaultValue={defaultValues?.email ?? ""}
                placeholder="nome@41contabil.com.br"
              />
            </CampoForm>
            {!isEdit ? (
              <CampoForm label="Senha" htmlFor="password" required>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  placeholder="Mínimo 8 caracteres"
                />
              </CampoForm>
            ) : trocandoSenha ? (
              <CampoForm
                label="Nova senha"
                htmlFor="password"
                required
                acao={
                  <Button variant="linkMuted" onClick={() => setTrocandoSenha(false)}>
                    Manter a atual
                  </Button>
                }
              >
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoFocus
                  autoComplete="new-password"
                  placeholder="Mínimo 8 caracteres"
                />
              </CampoForm>
            ) : (
              <AlinhadoAoCampo>
                <Button variant="secondary" onClick={() => setTrocandoSenha(true)}>
                  Trocar senha
                </Button>
              </AlinhadoAoCampo>
            )}
          </FieldGrid>
        </FormSection>

        <FormSection title="Acesso">
          <FieldGrid>
            <CampoForm
              label="Papel"
              htmlFor="role"
              required
              travado={isSelf ? "Você não pode alterar seu próprio papel." : undefined}
            >
              <Select
                id="role"
                name="role"
                required
                value={papel}
                onChange={(e) => setPapel(e.target.value as UserRole)}
              >
                {roleOptionsForSelect.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </Select>
            </CampoForm>

            {isEdit && (
              <AlinhadoAoCampo>
                {isSelf ? (
                  <>
                    <input type="hidden" name="active" value="on" />
                    <p className="text-helper text-fg-muted">
                      Ativo (você não pode desativar sua própria conta)
                    </p>
                  </>
                ) : (
                  <Checkbox
                    id="active"
                    name="active"
                    defaultChecked={defaultValues?.active ?? true}
                    label="Usuário ativo"
                  />
                )}
              </AlinhadoAoCampo>
            )}
          </FieldGrid>

          {/* O setor de origem (02/12/2026, Ajustes Gerais 6D, decisões 25 e 43):
              o setor real de quem tem acesso a todos, que vai no que a pessoa
              envia (transferência, chamado, Academia) no lugar do setor em que
              ela está navegando. Obrigatório para Administrador e Super Admin;
              os outros papéis não usam, e o campo nem aparece. */}
          {temSetorDeOrigem(papel) && (
            <CampoForm
              label="Setor de origem"
              htmlFor="originSectorCode"
              required
              dica="O setor real da pessoa. Transferências, chamados e resultados da Academia saem dele, e não do setor em que ela estiver navegando."
              className="sm:max-w-md"
            >
              <Select id="originSectorCode" name="originSectorCode" required defaultValue={defaultValues?.originSectorCode ?? ""}>
                <option value="" disabled>
                  Escolha o setor
                </option>
                {sectorOptions.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </CampoForm>
          )}

          {/* Quem vê o escritório inteiro (02/12/2026, melhoria-974): o acesso é
              "Todos os setores", seja o que for marcado. Os marcados continuam
              valendo — são os que aparecem na troca de setor do topo —, então o
              seletor fica, com o nome do que ele faz para esse papel. */}
          {veTodosOsSetores(papel) && (
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center gap-1.5 text-label font-medium text-fg">
                Setores com acesso
                <AjudaDoCampo
                  rotulo="Setores com acesso"
                  texto="Este papel vê o escritório inteiro, marcados ou não. Os setores marcados abaixo são os que aparecem na troca de setor do topo."
                />
              </span>
              <SetoresDaPessoa role={papel} setores={[]} />
            </div>
          )}
          {/* O seletor de setores padrão (25/11/2026, melhoria-812): era uma
              grade de caixas sem a cor do setor, com "Selecionar todos"/"Limpar".
              Cada marcado continua indo como `sectors` no FormData. */}
          <SeletorDeSetores
            rotulo={veTodosOsSetores(papel) ? "Setores no menu" : "Setores com acesso"}
            name="sectors"
            opcoes={sectorOptions.map((s) => ({ value: s.value, label: s.label, cor: s.color }))}
            valorInicial={defaultValues?.sectors ?? []}
            className="sm:max-w-md"
          />
        </FormSection>
      </div>

      <FormFooter
        pending={isPending}
        cancelHref={cancelHref}
      />
    </form>
  );
}
