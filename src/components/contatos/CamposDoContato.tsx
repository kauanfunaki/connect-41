"use client";

import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { EscolhaMultipla } from "@/components/shared/EscolhaMultipla";
import { PAPEIS_DO_CONTATO, type PapelDoContato } from "@/lib/contatos/papeis";
import { CARGOS_DO_CONTATO, OUTRO_CARGO } from "@/lib/contatos/cargos";
import { LIMITES_DO_CONTATO } from "@/lib/contatos/formulario";

// As peças do contato que o formulário de Contatos e o passo "Contato" do
// cadastro da empresa repetem (Notion 07/12/2026, ponto 7): os papéis num
// seletor múltiplo e o cargo numa lista fechada com "Outro".

const OPCOES_DOS_PAPEIS = PAPEIS_DO_CONTATO.map((p) => ({ value: p.codigo, label: p.rotulo }));

export function CampoDosPapeis({
  id,
  papeis,
  onChange,
  rotulo = "Papéis",
}: {
  id: string;
  papeis: readonly PapelDoContato[];
  onChange: (papeis: PapelDoContato[]) => void;
  rotulo?: string;
}) {
  return (
    <CampoForm label={rotulo} htmlFor={id}>
      <EscolhaMultipla
        id={id}
        opcoes={OPCOES_DOS_PAPEIS}
        valores={papeis}
        onChange={(v) => onChange(v as PapelDoContato[])}
        placeholder="Administrativo, financeiro…"
      />
    </CampoForm>
  );
}

export type CargoEscolhido = { escolha: string; outro: string };

export function CampoDoCargo({
  id,
  cargo,
  onChange,
}: {
  id: string;
  cargo: CargoEscolhido;
  onChange: (cargo: CargoEscolhido) => void;
}) {
  const outro = cargo.escolha === OUTRO_CARGO;
  return (
    <div className="space-y-2">
      <CampoForm label="Cargo na empresa" htmlFor={id}>
        <Select id={id} value={cargo.escolha} onChange={(e) => onChange({ escolha: e.target.value, outro: cargo.outro })}>
          <option value="">Sem cargo</option>
          {CARGOS_DO_CONTATO.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={OUTRO_CARGO}>Outro…</option>
        </Select>
      </CampoForm>
      {outro && (
        <CampoForm label="Qual cargo" htmlFor={`${id}-outro`} required>
          <Input
            id={`${id}-outro`}
            value={cargo.outro}
            onChange={(e) => onChange({ escolha: OUTRO_CARGO, outro: e.target.value })}
            maxLength={LIMITES_DO_CONTATO.cargo}
            required
          />
        </CampoForm>
      )}
    </div>
  );
}
