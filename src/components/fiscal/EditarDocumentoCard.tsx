"use client";

import { useActionState, useState } from "react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { DeleteButton } from "@/components/ui/DeleteButton";
import type { EdicaoState } from "@/app/(app)/documentos-fiscais/[id]/editar";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { opcoesDeEmpresa, type EmpresaParaEscolher } from "@/lib/empresas/opcoesDoSeletor";
import { FormFooter } from "@/components/ui/FormFooter";
import { Aviso } from "@/components/ui/Aviso";

type Empresa = EmpresaParaEscolher & { nome: string };

type Props = {
  documentoId: string;
  acao: (prev: EdicaoState, form: FormData) => Promise<EdicaoState>;
  /** Só para o administrador (13/10/2026); sem ele, a ficha não mostra o Excluir. */
  excluir?: () => Promise<{ error: string } | { ok: true }>;
  empresas: Empresa[];
  /** Documento com lançamento não se edita: a ficha explica por quê. */
  bloqueado: boolean;
  /** Já formatado no servidor — evita divergência de hidratação e o lint de data crua. */
  editadoEm: string | null;
  valores: {
    companyId: string;
    number: string;
    series: string | null;
    issuerName: string;
    recipientName: string | null;
    amount: string | null;
    issuedAt: string;
    competence: string;
  };
};

/**
 * A correção à mão do documento. Desde 08/12/2026 (Notion 07/12, ponto 39,
 * alternativa A do tema 17, MEL-1216) é um bloco recolhível no fim da coluna
 * das ações da ficha — fechado, com o resumo na linha —, no lugar do cartão
 * de largura cheia com o botão "Editar". Abrir o bloco é o "Editar"; o
 * Cancelar do rodapé fecha.
 */
export function EditarDocumentoCard({
  documentoId,
  acao,
  excluir,
  empresas,
  bloqueado,
  editadoEm,
  valores,
}: Props) {
  const [state, formAction, isPending] = useActionState(acao, null);
  const [aberto, setAberto] = useState(false);

  const resumo = bloqueado ? "travado: já lançado" : editadoEm ? `corrigido em ${editadoEm}` : "empresa, número, valor e datas";

  return (
    <BlocoRecolhivel titulo="Corrigir documento" resumo={resumo} aberto={aberto} onAbertoChange={setAberto} className="bg-surface-2" classeDoConteudo="px-4 pb-4">
      {bloqueado ? (
        <p className="text-helper text-fg-muted">
          Este documento já virou lançamento. Estorne antes de corrigir ou excluir — assim o
          financeiro não fica com valor diferente do da nota.
        </p>
      ) : (
        <>
          {editadoEm && (
            <p className="text-helper text-fg-muted">Corrigido à mão em {editadoEm}. O que o XML dizia está na auditoria.</p>
          )}
          <form action={formAction} className="mt-3 space-y-4">
            <input type="hidden" name="id" value={documentoId} />

            {state && "error" in state && (
              <Aviso>
                {state.error}
              </Aviso>
            )}
            {state && "ok" in state && (
              <Aviso tom="sucesso">
                Correção salva.
              </Aviso>
            )}

            <CampoForm label="Empresa" htmlFor="companyId">
              <SearchableSelect
                id="companyId"
                name="companyId"
                defaultValue={valores.companyId}
                options={opcoesDeEmpresa(empresas)}
                avatar
                lembrarRecentes="empresas"
                placeholder="Buscar empresa…"
              />
            </CampoForm>

            {/* Em grade, com a largura de cada campo pelo conteúdo: série é curta,
                emitente e destinatário dividem a linha, e valor, emissão e
                competência ficam juntos. Eram duas colunas fixas também no
                celular, e a dica da competência vinha num parágrafo com
                margem negativa embaixo do campo. */}
            <FieldGrid columns="grid-cols-[1fr_96px]">
              <CampoForm label="Número" htmlFor="number" required>
                <Input id="number" name="number" defaultValue={valores.number} required />
              </CampoForm>
              <CampoForm label="Série" htmlFor="series">
                <Input id="series" name="series" defaultValue={valores.series ?? ""} />
              </CampoForm>
            </FieldGrid>

            {/* Uma coluna: o bloco mora na coluna estreita das ações (08/12/2026). */}
            <FieldGrid columns="">
              <CampoForm label="Emitente" htmlFor="issuerName" required>
                <Input id="issuerName" name="issuerName" defaultValue={valores.issuerName} required />
              </CampoForm>
              <CampoForm label="Destinatário" htmlFor="recipientName">
                <Input
                  id="recipientName"
                  name="recipientName"
                  defaultValue={valores.recipientName ?? ""}
                />
              </CampoForm>
            </FieldGrid>

            <FieldGrid columns="sm:grid-cols-2">
              <CampoForm label="Valor" htmlFor="amount">
                <Input
                  id="amount"
                  name="amount"
                  inputMode="decimal"
                  prefix="R$"
                  defaultValue={valores.amount ?? ""}
                  placeholder="1234,56"
                />
              </CampoForm>
              <CampoForm label="Emissão" htmlFor="issuedAt">
                <CampoData id="issuedAt" name="issuedAt" defaultValue={valores.issuedAt} />
              </CampoForm>
              <CampoForm label="Competência" htmlFor="competence" dica="Em branco, volta a seguir a data de emissão.">
                <Input
                  id="competence"
                  name="competence"
                  defaultValue={valores.competence}
                  placeholder="AAAA-MM"
                />
              </CampoForm>
            </FieldGrid>

            {/* `loading` já troca o rótulo por "Salvando…" e desabilita — era o
                que o ternário fazia à mão. Rodapé padrão, com o Cancelar que
                faltava (fecha, como o "Fechar" do cabeçalho). */}
            <FormFooter
              pending={isPending}
              submitLabel="Salvar correção"
              onCancel={() => setAberto(false)}
            />
          </form>

          {excluir && (
          <div className="mt-6 pt-4 border-t border-border">
            {/* Era um fluxo de confirmação escrito à mão — dois estados, dois
                botões e a mensagem de erro. O `DeleteButton` já faz os três,
                com diálogo temático e o erro dentro dele em vez de solto na
                página. Adaptador de uma linha porque ele espera
                `{ error } | null | void` e a action devolve `{ ok: true }`. */}
            <DeleteButton
              action={async () => {
                const r = await excluir();
                return "error" in r ? { error: r.error } : null;
              }}
              nome="este documento"
              label="Excluir documento do acervo"
              description="Some da lista e do portal do cliente. O mesmo XML pode ser reimportado depois."
            />
          </div>
          )}
        </>
      )}
    </BlocoRecolhivel>
  );
}
