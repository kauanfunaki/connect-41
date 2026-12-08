"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { CampoTelefone } from "@/components/ui/CampoTelefone";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CampoDoCargo, CampoDosPapeis, type CargoEscolhido } from "@/components/contatos/CamposDoContato";
import type { PapelDoContato } from "@/lib/contatos/papeis";
import { cargoDoFormulario } from "@/lib/contatos/cargos";
import { CONTATOS_POR_CADASTRO, LIMITES_DO_CONTATO } from "@/lib/contatos/formulario";
import { DICA_DO_EMAIL, PADRAO_DO_EMAIL } from "@/lib/validation/contato";

export type ContatoNovo = { chave: number; name: string; email: string; phone: string; roles: PapelDoContato[]; cargo: CargoEscolhido };

/** O JSON do campo escondido `contatosNovos`, que a action lê com `lerContatosDaEmpresa`. */
export function contatosNovosParaEnvio(contatos: readonly ContatoNovo[]): string {
  return JSON.stringify(
    contatos.map((c) => ({ name: c.name, email: c.email, phone: c.phone, roles: c.roles, jobTitle: cargoDoFormulario(c.cargo.escolha, c.cargo.outro) }))
  );
}

/** A linha preenchida: com nome (as vazias não vão). */
export function contatosPreenchidos(contatos: readonly ContatoNovo[]): ContatoNovo[] {
  return contatos.filter((c) => c.name.trim() !== "");
}

const vazio = (chave: number): ContatoNovo => ({ chave, name: "", email: "", phone: "", roles: [], cargo: { escolha: "", outro: "" } });

/**
 * Os contatos que o cadastro da empresa cria junto com ela (Notion 07/12/2026,
 * ponto 7), no passo "Contato": o passo tinha só o e-mail, o telefone e o site
 * da empresa, e não cabia o fulano do financeiro e a fulana do administrativo.
 * Uma linha por contato, com "+ Adicionar contato"; cada um entra em Contatos
 * ligado a esta empresa. Os campos não têm `name`: o que vai no envio é o
 * campo escondido `contatosNovos` (o `onChange` do formulário da empresa só
 * guarda os campos com nome).
 */
export function ContatosNovosDaEmpresa({
  contatos,
  onChange,
  edicao = false,
}: {
  contatos: ContatoNovo[];
  onChange: (contatos: ContatoNovo[]) => void;
  /** Na edição da empresa, os contatos daqui são só os novos: os que existem ficam em Contatos. */
  edicao?: boolean;
}) {
  const [proxima, setProxima] = useState(() => contatos.reduce((m, c) => Math.max(m, c.chave), 0) + 1);
  const mudar = (chave: number, parte: Partial<ContatoNovo>) => onChange(contatos.map((c) => (c.chave === chave ? { ...c, ...parte } : c)));
  const acrescentar = () => {
    onChange([...contatos, vazio(proxima)]);
    setProxima((n) => n + 1);
  };

  return (
    <fieldset className="space-y-3">
      <legend className="c41-rotulo mb-1">{edicao ? "Novos contatos" : "Contatos da empresa"}</legend>
      <p className="text-helper text-fg-muted">
        {edicao
          ? "Quem você incluir aqui entra em Contatos, ligado a esta empresa. Os que já existem se editam em Contatos."
          : "Quem fala pela empresa: entra em Contatos, ligado a ela."}
      </p>
      {contatos.map((c, i) => (
        <div key={c.chave} className="space-y-3 rounded-md border border-border bg-surface-2 p-3">
          <div className="flex items-end gap-2">
            <CampoForm label={`Nome do contato ${i + 1}`} htmlFor={`novo-contato-nome-${c.chave}`} className="min-w-0 flex-1">
              <Input
                id={`novo-contato-nome-${c.chave}`}
                value={c.name}
                onChange={(e) => mudar(c.chave, { name: e.target.value })}
                maxLength={LIMITES_DO_CONTATO.nome}
                // Com algo preenchido na linha, o nome passa a ser pedido.
                required={c.email.trim() !== "" || c.phone !== "" || c.roles.length > 0 || c.cargo.escolha !== ""}
              />
            </CampoForm>
            <IconButton title={`Tirar o contato ${i + 1}`} onClick={() => onChange(contatos.filter((x) => x.chave !== c.chave))}>
              <Trash2 size={14} />
            </IconButton>
          </div>
          <FieldGrid columns="sm:grid-cols-2">
            <CampoForm label="E-mail" htmlFor={`novo-contato-email-${c.chave}`}>
              <Input
                id={`novo-contato-email-${c.chave}`}
                type="email"
                value={c.email}
                onChange={(e) => mudar(c.chave, { email: e.target.value })}
                maxLength={LIMITES_DO_CONTATO.email}
                pattern={PADRAO_DO_EMAIL}
                title={DICA_DO_EMAIL}
                placeholder="nome@empresa.com.br"
              />
            </CampoForm>
            <CampoForm label="Telefone" htmlFor={`novo-contato-telefone-${c.chave}`}>
              <CampoTelefone id={`novo-contato-telefone-${c.chave}`} value={c.phone} onChange={(phone) => mudar(c.chave, { phone })} />
            </CampoForm>
            <CampoDosPapeis id={`novo-contato-papeis-${c.chave}`} papeis={c.roles} onChange={(roles) => mudar(c.chave, { roles })} />
            <CampoDoCargo id={`novo-contato-cargo-${c.chave}`} cargo={c.cargo} onChange={(cargo) => mudar(c.chave, { cargo })} />
          </FieldGrid>
        </div>
      ))}
      {contatos.length < CONTATOS_POR_CADASTRO && (
        <Button type="button" variant="ghost" size="sm" onClick={acrescentar}>
          <Plus size={14} /> Adicionar contato
        </Button>
      )}
    </fieldset>
  );
}
