"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { CampoTelefone } from "@/components/ui/CampoTelefone";
import { Textarea } from "@/components/ui/Textarea";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { FormFooter } from "@/components/ui/FormFooter";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { CampoDoCargo, CampoDosPapeis, type CargoEscolhido } from "@/components/contatos/CamposDoContato";
import type { PapelDoContato } from "@/lib/contatos/papeis";
import { cargoDoFormulario, cargoNoFormulario } from "@/lib/contatos/cargos";
import { LIMITES_DO_CONTATO } from "@/lib/contatos/formulario";
import { DICA_DO_EMAIL, PADRAO_DO_EMAIL } from "@/lib/validation/contato";
import type { ActionState } from "@/lib/actionState";

export type EmpresaDaEscolha = {
  id: string;
  nome: string;
  /** O CNPJ (ou CPF) formatado, na linha de baixo da opção: a matriz e a filial de mesmo nome se distinguem por ele. */
  documento?: string | null;
  /** A matriz, quando a empresa é filial: a filial vem recuada embaixo dela. */
  matrizId?: string | null;
};

export type ContatoEmEdicao = {
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  empresas: { companyId: string; papeis: PapelDoContato[]; cargo: string | null }[];
};

type Vinculo = { chave: number; companyId: string; roles: PapelDoContato[]; cargo: CargoEscolhido };

type Props = {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  empresas: EmpresaDaEscolha[];
  inicial?: ContatoEmEdicao;
  /** A empresa que já vem escolhida no contato novo (o filtro de empresa da lista). */
  empresaInicial?: string | null;
  submitLabel: string;
  onSucesso: () => void;
  onCancelar: () => void;
};

/**
 * As empresas no campo de busca: cada matriz seguida das filiais dela,
 * recuadas, com o documento na linha de baixo — sem isso a filial de mesmo
 * nome da matriz não se distinguia (Notion 07/12/2026, ponto 7). Filial cuja
 * matriz não está na lista fica no lugar dela, sem recuo.
 */
export function opcoesDasEmpresas(empresas: readonly EmpresaDaEscolha[]): Opcao[] {
  const ids = new Set(empresas.map((e) => e.id));
  const filiaisDe = new Map<string, EmpresaDaEscolha[]>();
  for (const e of empresas) {
    if (e.matrizId && ids.has(e.matrizId)) filiaisDe.set(e.matrizId, [...(filiaisDe.get(e.matrizId) ?? []), e]);
  }
  const opcao = (e: EmpresaDaEscolha, recuo: boolean): Opcao => ({
    value: e.id,
    label: e.nome,
    descricao: [recuo ? "Filial" : null, e.documento].filter(Boolean).join(" · ") || undefined,
    busca: e.documento ?? undefined,
    recuo,
  });
  const lista: Opcao[] = [];
  for (const e of empresas) {
    if (e.matrizId && ids.has(e.matrizId)) continue;
    lista.push(opcao(e, false));
    for (const f of filiaisDe.get(e.id) ?? []) lista.push(opcao(f, true));
  }
  return lista;
}

/** O resumo das observações na linha do bloco fechado: o começo do texto, ou "Nenhuma". */
export function resumoDasObservacoes(notas: string): string {
  const t = notas.trim().replace(/\s+/g, " ");
  if (!t) return "Nenhuma";
  return t.length > 40 ? `${t.slice(0, 40).trimEnd()}…` : t;
}

/**
 * O formulário do contato (06/12/2026, MEL-1141): nome, e-mail, telefone e as
 * empresas dele, cada uma com os papéis e o cargo. Sem CPF, salário ou dado
 * trabalhista — Contatos é cadastro que todo usuário vê.
 *
 * Desde 07/12/2026 (Notion, ponto 7): telefone com máscara e e-mail conferidos
 * já no navegador (e de novo no servidor); a empresa se busca digitando direto
 * no campo, com as filiais; os papéis num seletor múltiplo, no lugar dos
 * checkboxes; o cargo numa lista com "Outro"; as observações recolhidas.
 */
export function ContatoForm({ action, empresas, inicial, empresaInicial, submitLabel, onSucesso, onCancelar }: Props) {
  const [proxima, setProxima] = useState(1);
  const [vinculos, setVinculos] = useState<Vinculo[]>(() => {
    const deInicio = inicial?.empresas.map((e, i) => ({ chave: -(i + 1), companyId: e.companyId, roles: e.papeis, cargo: cargoNoFormulario(e.cargo) }));
    return deInicio && deInicio.length > 0 ? deInicio : [{ chave: 0, companyId: empresaInicial ?? "", roles: [], cargo: { escolha: "", outro: "" } }];
  });
  const [notas, setNotas] = useState(inicial?.notes ?? "");
  const [state, formAction, isPending] = useActionState(async (anterior: ActionState, form: FormData) => {
    const r = await action(anterior, form);
    if (!r) onSucesso();
    return r;
  }, null);

  const opcoes = useMemo(() => opcoesDasEmpresas(empresas), [empresas]);
  const mudar = (chave: number, parte: Partial<Vinculo>) => setVinculos((vs) => vs.map((v) => (v.chave === chave ? { ...v, ...parte } : v)));
  const acrescentar = () => {
    setVinculos((vs) => [...vs, { chave: proxima, companyId: "", roles: [], cargo: { escolha: "", outro: "" } }]);
    setProxima((n) => n + 1);
  };
  const escolhidas = new Set(vinculos.map((v) => v.companyId).filter(Boolean));
  const json = JSON.stringify(vinculos.map((v) => ({ companyId: v.companyId, roles: v.roles, jobTitle: cargoDoFormulario(v.cargo.escolha, v.cargo.outro) })));

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="vinculos" value={json} />
      <input type="hidden" name="notes" value={notas} />
      <FieldGrid columns="sm:grid-cols-2">
        <CampoForm label="Nome" htmlFor="contato-nome" required className="sm:col-span-2">
          <Input id="contato-nome" name="name" defaultValue={inicial?.name ?? ""} maxLength={LIMITES_DO_CONTATO.nome} required autoFocus />
        </CampoForm>
        <CampoForm label="E-mail" htmlFor="contato-email">
          <Input
            id="contato-email"
            name="email"
            type="email"
            defaultValue={inicial?.email ?? ""}
            maxLength={LIMITES_DO_CONTATO.email}
            pattern={PADRAO_DO_EMAIL}
            title={DICA_DO_EMAIL}
            placeholder="nome@empresa.com.br"
          />
        </CampoForm>
        <CampoForm label="Telefone" htmlFor="contato-telefone">
          <CampoTelefone id="contato-telefone" name="phone" defaultValue={inicial?.phone ?? ""} />
        </CampoForm>
      </FieldGrid>

      <fieldset className="space-y-3">
        <legend className="c41-rotulo mb-2">Empresas e papéis</legend>
        {vinculos.map((v, i) => (
          <div key={v.chave} className="rounded-md border border-border bg-surface-2 p-3 space-y-3">
            <div className="flex items-end gap-2">
              <CampoForm label={`Empresa ${i + 1}`} htmlFor={`contato-empresa-${v.chave}`} required className="flex-1 min-w-0">
                <EscolhaComBusca
                  id={`contato-empresa-${v.chave}`}
                  opcoes={opcoes}
                  value={v.companyId}
                  onChange={(companyId) => mudar(v.chave, { companyId })}
                  placeholder="Digite o nome ou o CNPJ…"
                  required
                  mensagemObrigatoria="Escolha a empresa na lista."
                  indisponiveis={escolhidas}
                />
              </CampoForm>
              {vinculos.length > 1 && (
                <IconButton title={`Tirar a empresa ${i + 1}`} onClick={() => setVinculos((vs) => vs.filter((x) => x.chave !== v.chave))}>
                  <Trash2 size={14} />
                </IconButton>
              )}
            </div>
            <FieldGrid columns="sm:grid-cols-2">
              <CampoDosPapeis id={`contato-papeis-${v.chave}`} papeis={v.roles} onChange={(roles) => mudar(v.chave, { roles })} />
              <CampoDoCargo id={`contato-cargo-${v.chave}`} cargo={v.cargo} onChange={(cargo) => mudar(v.chave, { cargo })} />
            </FieldGrid>
          </div>
        ))}
        {vinculos.length < LIMITES_DO_CONTATO.empresas && (
          <Button type="button" variant="ghost" size="sm" onClick={acrescentar}>
            <Plus size={14} /> Outra empresa
          </Button>
        )}
      </fieldset>

      {/* Recolhido de início, com o começo do texto na linha (a regra do
          Kauan, 08/10/2026). O valor vai pelo campo escondido lá em cima:
          fechado, o bloco tira a caixa de texto da página. */}
      <BlocoRecolhivel titulo="Observações" resumo={resumoDasObservacoes(notas)} className="bg-surface-2">
        <Textarea id="contato-notas" aria-label="Observações" rows={3} value={notas} onChange={(e) => setNotas(e.target.value)} />
      </BlocoRecolhivel>

      <FormFooter pending={isPending} pendingLabel="Salvando…" submitLabel={submitLabel} onCancel={onCancelar} erro={state?.error} />
    </form>
  );
}
