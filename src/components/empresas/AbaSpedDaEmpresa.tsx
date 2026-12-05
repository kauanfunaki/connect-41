"use client";

import { useActionState } from "react";
import { Card } from "@/components/ui/Card";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { FormSection } from "@/components/ui/FormSection";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { DICAS_SPED, PERFIS } from "@/lib/empresas/camposSped";
import type { ValoresDaAbaSped } from "@/lib/empresas/abaSped";
import type { EstadoDaAbaSped } from "@/app/(app)/empresas/[id]/sped-actions";

const SEM_CADASTRO = "Editar o cadastro da empresa pede um perfil com escrita.";
const SEM_PERFIL = "O ICMS do perfil fiscal pede a gestão das Configurações fiscais.";
const GRADE = "sm:grid-cols-2 lg:grid-cols-4";

type Props = {
  action: (prev: EstadoDaAbaSped, form: FormData) => Promise<EstadoDaAbaSped>;
  companyId: string;
  valores: ValoresDaAbaSped;
  /** Perfil, IE, município, código na Domínio e o responsável: o cadastro da empresa. */
  podeCadastro: boolean;
  /** Código de receita e vencimento do ICMS: o perfil fiscal guardado no SPED. */
  podePerfil: boolean;
  /** O contabilista do escritório, que vale quando a empresa não tem o seu. */
  contabilistaPadrao: string | null;
};

/**
 * A aba SPED da ficha da empresa (04/12/2026, MIG-1056, Empresas A): os campos
 * que o arquivo da EFD pede, sem segundo cadastro. Quem altera é o usuário
 * logado. O campo que a pessoa não pode mudar aparece travado, com o motivo.
 */
export function AbaSpedDaEmpresa({ action, companyId, valores, podeCadastro, podePerfil, contabilistaPadrao }: Props) {
  const [estado, formAction, enviando] = useActionState(action, null);
  const travaCadastro = podeCadastro ? undefined : SEM_CADASTRO;
  const travaPerfil = podePerfil ? undefined : SEM_PERFIL;
  return (
    <Card className="p-5">
      <form action={formAction}>
        <input type="hidden" name="companyId" value={companyId} />
        <FormSection title="Empresa no arquivo" descricao="Registros 0000 e 0005 da EFD ICMS/IPI.">
          <FieldGrid columns={GRADE}>
            <CampoForm label="Perfil (EFD)" htmlFor="sped-perfil" dica={DICAS_SPED.spedIndPerfil} travado={travaCadastro}>
              <Select id="sped-perfil" name="spedIndPerfil" defaultValue={valores.spedIndPerfil} disabled={!podeCadastro}>
                <option value="">Selecionar…</option>
                {PERFIS.map((p) => <option key={p} value={p}>Perfil {p}</option>)}
              </Select>
            </CampoForm>
            <CampoForm label="Inscrição estadual" htmlFor="sped-ie" dica={DICAS_SPED.stateRegistration} travado={travaCadastro}>
              <Input id="sped-ie" name="stateRegistration" defaultValue={valores.stateRegistration} maxLength={40} disabled={!podeCadastro} />
            </CampoForm>
            <CampoForm label="Município (IBGE)" htmlFor="sped-ibge" dica={DICAS_SPED.codMunicipioIbge} travado={travaCadastro}>
              <Input id="sped-ibge" name="codMunicipioIbge" defaultValue={valores.codMunicipioIbge} inputMode="numeric" maxLength={7} placeholder="0000000" disabled={!podeCadastro} />
            </CampoForm>
            <CampoForm label="Código na Domínio" htmlFor="sped-dominio" dica="O código Matriz/Filial da empresa na Domínio, só números (ex.: 11301)." travado={travaCadastro}>
              <Input id="sped-dominio" name="dominioBranchCode" defaultValue={valores.dominioBranchCode} inputMode="numeric" maxLength={20} disabled={!podeCadastro} />
            </CampoForm>
          </FieldGrid>
        </FormSection>
        <FormSection title="Responsável" descricao={contabilistaPadrao ? `Registro 0100. Em branco, vale o do escritório: ${contabilistaPadrao}.` : "Registro 0100."}>
          <FieldGrid columns={GRADE}>
            <CampoForm label="Nome" htmlFor="sped-resp-nome" dica={DICAS_SPED.contabilistaNome} travado={travaCadastro} className="sm:col-span-2">
              <Input id="sped-resp-nome" name="contabilistaNome" defaultValue={valores.contabilistaNome} maxLength={100} disabled={!podeCadastro} />
            </CampoForm>
            <CampoForm label="CPF" htmlFor="sped-resp-cpf" dica={DICAS_SPED.contabilistaCpf} travado={travaCadastro}>
              <Input id="sped-resp-cpf" name="contabilistaCpf" defaultValue={valores.contabilistaCpf} inputMode="numeric" maxLength={14} placeholder="000.000.000-00" disabled={!podeCadastro} />
            </CampoForm>
            <CampoForm label="CRC" htmlFor="sped-resp-crc" dica={DICAS_SPED.contabilistaCrc} travado={travaCadastro}>
              <Input id="sped-resp-crc" name="contabilistaCrc" defaultValue={valores.contabilistaCrc} maxLength={20} placeholder="012345O1PR" className="uppercase" disabled={!podeCadastro} />
            </CampoForm>
          </FieldGrid>
        </FormSection>
        <FormSection title="ICMS a recolher" descricao="Registro E116.">
          <FieldGrid columns={GRADE}>
            <CampoForm label="Código de receita" htmlFor="sped-icms-receita" dica="O código de receita do ICMS na UF da empresa, como vai na guia." travado={travaPerfil}>
              <Input id="sped-icms-receita" name="icmsCodReceita" defaultValue={valores.icmsCodReceita} maxLength={10} disabled={!podePerfil} />
            </CampoForm>
            <CampoForm label="Dia de vencimento" htmlFor="sped-icms-dia" dica="O dia do mês em que vence o ICMS da empresa, de 1 a 31." travado={travaPerfil}>
              <Input id="sped-icms-dia" name="icmsDiaVencimento" defaultValue={valores.icmsDiaVencimento} inputMode="numeric" maxLength={2} disabled={!podePerfil} />
            </CampoForm>
          </FieldGrid>
        </FormSection>
        <FormFooter
          pending={enviando}
          submitDisabled={!podeCadastro && !podePerfil}
          erro={estado && "erro" in estado ? estado.erro : undefined}
          nota={estado && "ok" in estado ? "Salvo." : undefined}
        />
      </form>
    </Card>
  );
}
