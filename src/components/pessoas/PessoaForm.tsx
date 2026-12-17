"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { FileDropzoneField } from "@/components/ui/FileDropzoneField";
import { useRouter } from "next/navigation";
import type { PessoaCreateState } from "@/app/(app)/pessoas/actions";
import { PersonEmploymentStatus, type DocumentCategory } from "@/generated/prisma/enums";
import { CATEGORY_LABEL, CATEGORY_OPTIONS } from "@/lib/document-categories";
import { FormSection } from "@/components/ui/FormSection";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { CampoForm, AlinhadoAoCampo } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Checkbox";
import { Textarea } from "@/components/ui/Textarea";
import { Button } from "@/components/ui/Button";
import { Stepper, type StepStatus } from "@/components/ui/Stepper";
import { ReviewBlock } from "@/components/ui/ReviewBlock";
import { formatPhone, formatCep } from "@/lib/format";
import { Aviso } from "@/components/ui/Aviso";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { nomeExibicao } from "@/lib/companyName";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { ESTADOS_CIVIS, GRAUS_DE_INSTRUCAO, RACAS, SEXOS, sugerirGrauDeInstrucao } from "@/lib/dp2/esocial/cadastro";

const STATUS_OPTIONS: { value: PersonEmploymentStatus; label: string }[] = [
  { value: "ADMISSAO_EM_ANDAMENTO", label: "Admissão em andamento" },
  { value: "ATIVO",                 label: "Ativo" },
  { value: "EM_FERIAS",             label: "Em férias" },
  { value: "AFASTADO",              label: "Afastado" },
  { value: "DESLIGADO",             label: "Desligado" },
];

const STATUS_LABEL: Record<PersonEmploymentStatus, string> = Object.fromEntries(
  STATUS_OPTIONS.map((o) => [o.value, o.label])
) as Record<PersonEmploymentStatus, string>;

// "interno" = colaborador da própria 41 (tem vínculo empregatício e conta de
// acesso). "cliente" = pessoa de uma empresa cliente (contato, sócio,
// responsável) — não tem CTPS, jornada nem folha, e pedir esses campos numa
// mesma tela pra todo mundo era o que deixava os dois cadastros idênticos.
export type PessoaKind = "interno" | "cliente";

// Grade das etapas — a mesma do cadastro de empresa: 1 coluna no celular, 2
// no tablet, 4 no desktop; nome e e-mail ocupam duas.
const GRADE = "sm:grid-cols-2 lg:grid-cols-4";

const STEP_LABELS: Record<PessoaKind, string[]> = {
  interno: ["Dados pessoais", "Endereço", "Vínculo profissional", "Dados complementares", "Documentos", "Revisão"],
  cliente: ["Dados de contato", "Endereço", "Empresa vinculada", "Informações adicionais", "Documentos", "Revisão"],
};

export type PessoaDefaultValues = {
  id?: string;
  name?: string;
  cpf?: string;
  email?: string;
  phone?: string;
  birthDate?: string; // ISO date string YYYY-MM-DD
  currentCompanyId?: string;
  isInternal?: boolean;

  rg?: string;
  pis?: string;
  ctps?: string;
  ctpsSerie?: string;
  education?: string;
  notes?: string;
  admissionDate?: string;
  dismissalDate?: string;
  employmentStatus?: PersonEmploymentStatus;
  cargoId?: string;
  departmentId?: string;
  monthlyWorkHours?: string;
  weeklyWorkHours?: string;
  workShift?: string;

  zipCode?: string;
  addressStreet?: string;
  addressNumber?: string;
  addressComplement?: string;
  neighborhood?: string;
  city?: string;
  stateCode?: string;

  bankName?: string;
  bankAgency?: string;
  bankAccount?: string;
  bankAccountType?: string;
  currentSalary?: string;
};

/** Os campos do seletor de empresa: logo, CNPJ e a filial embaixo da matriz. */
type CompanyOption = {
  id: string;
  name: string;
  displayName?: string | null;
  logoUrl?: string | null;
  cnpj?: string | null;
  parentCompanyId?: string | null;
};
type CargoOption = { id: string; name: string; companyId: string };
type DepartmentOption = { id: string; name: string; companyId: string };

type Props = {
  // Aceita tanto atualizarPessoa (ActionState) quanto criarPessoa, que devolve
  // `createdId` a mais pra disparar o upload dos documentos represados.
  action: (prev: PessoaCreateState, form: FormData) => Promise<PessoaCreateState>;
  cancelHref: string;
  defaultValues?: PessoaDefaultValues;
  companies: CompanyOption[];
  cargos: CargoOption[];
  departments: DepartmentOption[];
  canEditSensitive: boolean;
  // Valor inicial do toggle "Funcionário interno" — pré-marcado quando a
  // pessoa já é interna (edição) ou quando veio de /pessoas/nova?internal=1
  // (criação a partir da aba Internos). Editável no próprio formulário.
  defaultIsInternal?: boolean;
  /**
   * Com contrato no DP, o salário é o do contrato (08/12/2026, BUG-1273;
   * src/lib/dp/salarioDaPessoa.ts): o campo fica travado, com o valor do
   * contrato e o caminho para mudar.
   */
  salarioDoContrato?: { valor: string; href: string };
  /**
   * O contrato da pessoa no DP, na edição (09/12/2026, MEL-1280, escolha EP2):
   * o que é do trabalho (status, demissão, jornada, cargas, salário) fica só
   * para leitura, com "Editar no DP"; sexo, raça/cor e estado civil gravam no
   * contrato. `null`: a pessoa ainda não tem contrato.
   */
  contratoNoDp?: { href: string } | null;
  /** Sexo, raça/cor, estado civil e grau de instrução lidos do contrato. */
  dadosDaPessoa?: { sexo: string | null; racaCor: string | null; estadoCivil: string | null; grauInstrucao: string | null };
};

/** O motivo de o campo do trabalho estar travado na ficha (EP2). */
function travaDoContrato(contrato: { href: string } | null | undefined): string {
  return contrato
    ? "É do contrato do DP (um dono por dado): mude em DP › Colaboradores, no contrato da pessoa."
    : "É do contrato do DP: disponível quando o DP criar o contrato da pessoa.";
}

// Campos que só existem pra quem tem vínculo empregatício com a 41.
function isEmploymentField(kind: PessoaKind): boolean {
  return kind === "interno";
}

export function PessoaForm({
  action,
  cancelHref,
  defaultValues,
  companies,
  cargos,
  departments,
  canEditSensitive,
  defaultIsInternal = false,
  salarioDoContrato,
  contratoNoDp,
  dadosDaPessoa,
}: Props) {
  // Na edição, o que é do contrato fica só para leitura (EP2). No cadastro
  // novo continua editável: é o ponto de partida do contrato.
  const editando = Boolean(defaultValues?.id);
  const travaDoTrabalho = editando ? travaDoContrato(contratoNoDp) : undefined;
  // Sexo, raça/cor e estado civil moram no contrato do DP (sem coluna na
  // pessoa por enquanto): sem contrato, o campo aparece desabilitado.
  const semContrato = !contratoNoDp;
  const [state, formAction, isPending] = useActionState(action, null);
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const isEditing = Boolean(defaultValues?.id);

  // Documentos represados: no cadastro novo não existe entityId antes de a
  // pessoa ser criada, então os File ficam em memória e sobem logo depois que
  // criarPessoa devolve o id (ver o comentário em criarPessoa).
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  // Remonta o dropzone depois de adicionar à lista — ver addPendingDoc.
  const [pendingFileKey, setPendingFileKey] = useState(0);
  const [pendingCategory, setPendingCategory] = useState<DocumentCategory>("OUTRO");
  const [pendingDocs, setPendingDocs] = useState<{ file: File; category: DocumentCategory }[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  function addPendingDoc() {
    if (!pendingFile) return;
    setPendingDocs((prev) => [...prev, { file: pendingFile, category: pendingCategory }]);
    setPendingFile(null);
    // Trocar a `key` remonta o dropzone zerado. O componente guarda o arquivo
    // escolhido em estado próprio, e sem remontar ele continuaria exibindo o
    // que acabou de ir para a lista.
    setPendingFileKey((k) => k + 1);
  }

  // criarPessoa não redireciona mais — devolve createdId pra que os documentos
  // represados subam antes de sair da tela. A pessoa já existe neste ponto, então
  // falha de upload não desfaz o cadastro: avisa e mantém o usuário aqui, com os
  // arquivos ainda na lista pra tentar de novo ou seguir sem eles.
  const createdId = state && "createdId" in state ? state.createdId : null;
  // A ficha nova abre no endereço curto, /pessoas/pessoa-12 (10/11/2026, pedido do Kauan).
  const fichaCriada = state && "createdId" in state ? state.endereco : null;
  const uploadStartedRef = useRef(false);

  useEffect(() => {
    if (!createdId || uploadStartedRef.current) return;
    uploadStartedRef.current = true;

    (async () => {
      if (pendingDocs.length === 0) {
        router.push(fichaCriada ?? `/pessoas/${createdId}`);
        return;
      }
      setIsUploading(true);
      try {
        for (const doc of pendingDocs) {
          const body = new FormData();
          body.set("file", doc.file);
          body.set("category", doc.category);
          body.set("entityType", "PERSON");
          body.set("entityId", createdId);
          const res = await fetch("/api/documents", { method: "POST", body });
          if (!res.ok) {
            const payload = await res.json().catch(() => null);
            throw new Error(payload?.error ?? "Erro ao enviar documento.");
          }
        }
        router.push(fichaCriada ?? `/pessoas/${createdId}`);
      } catch (err) {
        setUploadError(
          `A pessoa foi cadastrada, mas houve erro ao enviar os documentos: ${
            err instanceof Error ? err.message : "erro desconhecido"
          }. Você pode anexá-los na ficha dela.`
        );
        setStep(4);
        uploadStartedRef.current = false;
      } finally {
        setIsUploading(false);
      }
    })();
  }, [createdId, fichaCriada, pendingDocs, router]);
  // Etapa mais distante já alcançada — permite pular pra frente de volta pra
  // uma etapa já preenchida, mesmo depois de voltar pra uma etapa anterior.
  // Editando uma pessoa já cadastrada, todos os passos já têm dado — começa
  // liberado (mesmo critério do EmpresaForm), sem navegação sequencial forçada.
  // (6 passos nos dois "kind"s — interno/cliente só trocam o rótulo, não a contagem.)
  const [maxStepReached, setMaxStepReached] = useState(isEditing ? 5 : 0);
  const [stepError, setStepError] = useState<number | null>(null);
  const [isInternal, setIsInternal] = useState(defaultValues?.isInternal ?? defaultIsInternal);
  // O tipo acompanha o toggle: marcar/desmarcar "Funcionário interno" troca o
  // formulário na hora, sem precisar sair e voltar.
  const kind: PessoaKind = isInternal ? "interno" : "cliente";
  const showEmployment = isEmploymentField(kind);
  const stepLabels = STEP_LABELS[kind];

  const [values, setValues] = useState<Record<string, string>>(() => ({
    name: defaultValues?.name ?? "",
    cpf: defaultValues?.cpf ?? "",
    rg: defaultValues?.rg ?? "",
    birthDate: defaultValues?.birthDate ?? "",
    email: defaultValues?.email ?? "",
    phone: defaultValues?.phone ?? "",
    zipCode: defaultValues?.zipCode ?? "",
    addressStreet: defaultValues?.addressStreet ?? "",
    addressNumber: defaultValues?.addressNumber ?? "",
    addressComplement: defaultValues?.addressComplement ?? "",
    neighborhood: defaultValues?.neighborhood ?? "",
    city: defaultValues?.city ?? "",
    stateCode: defaultValues?.stateCode ?? "",
    currentCompanyId: defaultValues?.currentCompanyId ?? "",
    cargoId: defaultValues?.cargoId ?? "",
    departmentId: defaultValues?.departmentId ?? "",
    employmentStatus: defaultValues?.employmentStatus ?? "ADMISSAO_EM_ANDAMENTO",
    admissionDate: defaultValues?.admissionDate ?? "",
    dismissalDate: defaultValues?.dismissalDate ?? "",
    workShift: defaultValues?.workShift ?? "",
    weeklyWorkHours: defaultValues?.weeklyWorkHours ?? "",
    monthlyWorkHours: defaultValues?.monthlyWorkHours ?? "",
    education: defaultValues?.education ?? "",
    notes: defaultValues?.notes ?? "",
    pis: defaultValues?.pis ?? "",
    ctps: defaultValues?.ctps ?? "",
    ctpsSerie: defaultValues?.ctpsSerie ?? "",
    bankName: defaultValues?.bankName ?? "",
    bankAgency: defaultValues?.bankAgency ?? "",
    bankAccount: defaultValues?.bankAccount ?? "",
    bankAccountType: defaultValues?.bankAccountType ?? "",
    currentSalary: defaultValues?.currentSalary ?? "",
    sexo: dadosDaPessoa?.sexo ?? "",
    racaCor: dadosDaPessoa?.racaCor ?? "",
    estadoCivil: dadosDaPessoa?.estadoCivil ?? "",
    grauInstrucao: dadosDaPessoa?.grauInstrucao ?? sugerirGrauDeInstrucao(defaultValues?.education) ?? "",
    codigoMunicipio: "",
  }));

  const companyId = values.currentCompanyId;
  const cargosDaEmpresa = cargos.filter((c) => c.companyId === companyId);
  const departamentosDaEmpresa = departments.filter((d) => d.companyId === companyId);
  const lastStep = stepLabels.length - 1;

  function onFormChange(e: React.FormEvent<HTMLFormElement>) {
    const target = e.target as HTMLInputElement | HTMLSelectElement;
    if (!target.name) return;
    setValues((prev) => ({ ...prev, [target.name]: target.value }));
  }

  function validateStep(i: number): boolean {
    const container = formRef.current?.querySelector(`[data-step="${i}"]`);
    if (!container) return true;
    return container.querySelectorAll(":invalid").length === 0;
  }

  function goTo(i: number) {
    setStep(i);
    setStepError(null);
  }

  // preventDefault é obrigatório aqui, não decorativo: o clique em "Avançar"
  // dispara o setState, o React aplica a atualização de forma síncrona (evento
  // discreto) e o MESMO nó do DOM passa a ser o botão de submit da última
  // etapa — aí o navegador executa a ação padrão do clique sobre o nó já
  // convertido e envia o formulário. Era isso que fazia o passo 6 (Revisão)
  // piscar e o registro ser criado sem o usuário revisar nada. O `key`
  // distinto nos dois botões (ver navegação, no fim do arquivo) evita a
  // reutilização do nó; o preventDefault cancela a ação padrão de qualquer
  // jeito.
  function next(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    if (!validateStep(step)) {
      setStepError(step);
      return;
    }
    setStepError(null);
    setStep((s) => {
      const n = Math.min(s + 1, lastStep);
      setMaxStepReached((m) => Math.max(m, n));
      return n;
    });
  }

  function back() {
    setStepError(null);
    setStep((s) => Math.max(s - 1, 0));
  }

  // Salvar direto de qualquer passo (edição): valida todos os passos e, se
  // algum estiver inválido, navega até ele em vez de submeter — evita ter que
  // avançar até a revisão só pra salvar uma alteração pontual.
  function saveNow() {
    for (let i = 0; i <= lastStep; i++) {
      if (!validateStep(i)) {
        setStep(i);
        setStepError(i);
        return;
      }
    }
    setStepError(null);
    formRef.current?.requestSubmit();
  }

  const steps = useMemo(
    () =>
      stepLabels.map((label, i): StepStatus => {
        if (i === stepError) return "error";
        if (i === step) return "current";
        if (i <= maxStepReached) return "done";
        return "upcoming";
      }).map((status, i) => ({ label: stepLabels[i], status })),
    [step, stepError, maxStepReached, stepLabels]
  );

  // Autopreenchimento por CEP (ViaCEP), mesma fonte e mesmo gatilho do
  // EmpresaForm: dispara quando o CEP fica com 8 dígitos e não repete a busca
  // pro mesmo CEP. Escreve tanto no nó do form quanto em `values` — este
  // último é o que alimenta os campos e a etapa de Revisão.
  // Na edição, o CEP gravado não é buscado ao abrir (BUG-1424): trocaria o
  // endereço na tela sem avisar.
  const lastFetchedCepRef = useRef<string | null>(defaultValues?.zipCode?.replace(/\D/g, "") || null);

  useEffect(() => {
    const clean = values.zipCode?.replace(/\D/g, "") ?? "";
    if (clean.length !== 8 || clean === lastFetchedCepRef.current) return;
    lastFetchedCepRef.current = clean;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
        if (!res.ok) return;
        const d = await res.json();
        if (d.erro || cancelled) return;

        const form = formRef.current;
        if (!form) return;
        const set = (name: string, value: string | undefined) => {
          if (!value) return;
          const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
          if (el) el.value = value;
          setValues((prev) => ({ ...prev, [name]: value }));
        };

        set("addressStreet", d.logradouro);
        set("neighborhood", d.bairro);
        set("city", d.localidade);
        set("stateCode", d.uf);
        // O município do eSocial (código IBGE) vem do CEP (EP2): grava no contrato.
        set("codigoMunicipio", d.ibge);
      } catch {
        // falha silenciosa — usuário preenche manualmente
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [values.zipCode]);

  const companyLabel = companies.find((c) => c.id === companyId)?.name;
  const opcoesDaEmpresa = useMemo(() => opcoesDeEmpresa(companies.map((c) => ({ ...c, nome: nomeExibicao(c) }))), [companies]);
  const cargoLabel = cargos.find((c) => c.id === values.cargoId)?.name;
  const departmentLabel = departments.find((d) => d.id === values.departmentId)?.name;

  return (
    <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] overflow-hidden">
      <Stepper steps={steps} onStepClick={(i) => i <= maxStepReached && goTo(i)} />

      <form ref={formRef} action={formAction} noValidate onChange={onFormChange} className="px-6 py-5">
        {defaultValues?.id && <input type="hidden" name="id" value={defaultValues.id} />}
        <input type="hidden" name="isInternal" value={String(isInternal)} />
        {values.codigoMunicipio && <input type="hidden" name="codigoMunicipio" value={values.codigoMunicipio} />}

        {state && "error" in state && (
          <Aviso className="mb-4">
            {state.error}
          </Aviso>
        )}

        {/* ── 1. Dados pessoais ─────────────────────────── */}
        {/* Revisão de alinhamento (30/09): mesma grade de quatro colunas do
            cadastro de empresa (duas no tablet). Em duas colunas na largura
            toda, CPF e RG ficavam do tamanho do nome. */}
        <div data-step={0} className={step === 0 ? "" : "hidden"}>
          <FormSection title="Dados pessoais">
            <FieldGrid columns={GRADE}>
              <CampoForm label="Nome" htmlFor="name" required className="sm:col-span-2">
                <Input id="name" name="name" type="text" required value={values.name} placeholder="Nome completo" />
              </CampoForm>
              <CampoForm label="CPF" htmlFor="cpf">
                <Input id="cpf" name="cpf" type="text" value={values.cpf} placeholder="000.000.000-00" maxLength={14} />
              </CampoForm>
              <CampoForm label="RG" htmlFor="rg">
                <Input id="rg" name="rg" type="text" value={values.rg} placeholder="00.000.000-0" maxLength={14} />
              </CampoForm>
              <CampoForm label="Data de nascimento" htmlFor="birthDate">
                <CampoData
                  id="birthDate"
                  name="birthDate"
                  value={values.birthDate}
                  // O form lê os campos pelo `change` que sobe; este não dispara um.
                  onChange={(v) => setValues((prev) => ({ ...prev, birthDate: v }))}
                />
              </CampoForm>
              <CampoForm label="E-mail" htmlFor="email" className="lg:col-span-2">
                <Input id="email" name="email" type="email" value={values.email} placeholder="nome@email.com" />
              </CampoForm>
              <CampoForm label="Telefone" htmlFor="phone">
                <Input
                  id="phone" name="phone" type="tel" value={values.phone}
                  placeholder="(41) 99999-9999" pattern="[\d\s()\-+]{8,20}" maxLength={20}
                  title="Informe um número de telefone válido"
                />
              </CampoForm>
            </FieldGrid>
            <Checkbox
              id="isInternal-toggle"
              checked={isInternal}
              onChange={(e) => {
                const nowInternal = e.target.checked;
                setIsInternal(nowInternal);
                // Empresa/Cargo/Departamento somem do form pra colaborador interno —
                // limpa pra não submeter um vínculo de empresa escondido e esquecido.
                if (nowInternal) {
                  setValues((prev) => ({ ...prev, currentCompanyId: "", cargoId: "", departmentId: "" }));
                }
              }}
              label="Funcionário interno (tem conta de acesso ao Connect)"
            />
          </FormSection>
        </div>

        {/* ── 2. Endereço ───────────────────────────────── */}
        {/* Mesmo layout e mesmo autopreenchimento por CEP do formulário de
            Empresa (src/components/empresas/EmpresaForm.tsx) — os dois
            cadastros pedem o mesmo endereço e não havia motivo pra divergir. */}
        <div data-step={1} className={step === 1 ? "" : "hidden"}>
          <FormSection title="Endereço">
            <FieldGrid columns="sm:grid-cols-[180px_1fr_120px]">
              <CampoForm label="CEP" htmlFor="zipCode" dica="Preenche logradouro, bairro, cidade e UF automaticamente.">
                <Input id="zipCode" name="zipCode" type="text" value={values.zipCode} placeholder="00000-000" maxLength={9} />
              </CampoForm>
              <CampoForm label="Logradouro" htmlFor="addressStreet">
                <Input id="addressStreet" name="addressStreet" type="text" value={values.addressStreet} placeholder="Rua / Av. / Estrada…" />
              </CampoForm>
              <CampoForm label="Número" htmlFor="addressNumber">
                <Input id="addressNumber" name="addressNumber" type="text" value={values.addressNumber} placeholder="123" />
              </CampoForm>
            </FieldGrid>
            <FieldGrid columns="sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_120px]">
              <CampoForm label="Complemento" htmlFor="addressComplement">
                <Input id="addressComplement" name="addressComplement" type="text" value={values.addressComplement} placeholder="Apto, bloco, casa…" />
              </CampoForm>
              <CampoForm label="Bairro" htmlFor="neighborhood">
                <Input id="neighborhood" name="neighborhood" type="text" value={values.neighborhood} placeholder="Bairro" />
              </CampoForm>
              <CampoForm label="Cidade" htmlFor="city">
                <Input id="city" name="city" type="text" value={values.city} placeholder="Curitiba" />
              </CampoForm>
              <CampoForm label="UF" htmlFor="stateCode">
                <Input id="stateCode" name="stateCode" type="text" value={values.stateCode} placeholder="PR" maxLength={2} className="uppercase" />
              </CampoForm>
            </FieldGrid>
          </FormSection>
        </div>

        {/* ── 3. Vínculo profissional / Empresa vinculada ── */}
        <div data-step={2} className={step === 2 ? "" : "hidden"}>
          <FormSection title={stepLabels[2]}>
            {/* O que cada tipo de cadastro guarda está no artigo de ajuda (17/11/2026, melhoria-707). */}
            {!showEmployment && (
              <FieldGrid columns={GRADE}>
                {/* O seletor de empresa com busca, logo, CNPJ e recentes
                    (15/10/2026): era a lista inteira num select comum. O valor
                    vai num campo escondido, que não avisa o `onChange` do
                    formulário — por isso o `onChange` próprio. */}
                <CampoForm label="Empresa" htmlFor="currentCompanyId" className="sm:col-span-2">
                  <CampoDeEmpresa
                    id="currentCompanyId"
                    name="currentCompanyId"
                    opcoes={opcoesDaEmpresa}
                    defaultValue={values.currentCompanyId}
                    onChange={(v) => setValues((prev) => ({ ...prev, currentCompanyId: v }))}
                    vazioLabel="Nenhuma"
                  />
                </CampoForm>
                <CampoForm label="Cargo" htmlFor="cargoId">
                  <Select id="cargoId" name="cargoId" value={values.cargoId} disabled={!companyId}>
                    <option value="">{companyId ? "Nenhum" : "Selecione uma empresa"}</option>
                    {cargosDaEmpresa.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Departamento" htmlFor="departmentId">
                  <Select id="departmentId" name="departmentId" value={values.departmentId} disabled={!companyId}>
                    <option value="">{companyId ? "Nenhum" : "Selecione uma empresa"}</option>
                    {departamentosDaEmpresa.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </Select>
                </CampoForm>
              </FieldGrid>
            )}
            {showEmployment && (
              <FieldGrid columns={GRADE}>
                <CampoForm
                  label="Status"
                  htmlFor="employmentStatus"
                  travado={travaDoTrabalho}
                  acao={editando && contratoNoDp ? <Button href={contratoNoDp.href} variant="link" size="sm">Editar no DP</Button> : undefined}
                >
                  <Select id="employmentStatus" name={editando ? undefined : "employmentStatus"} value={values.employmentStatus} disabled={editando}>
                    {STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Data de admissão" htmlFor="admissionDate">
                  <CampoData
                    id="admissionDate"
                    name="admissionDate"
                    value={values.admissionDate}
                    onChange={(v) => setValues((prev) => ({ ...prev, admissionDate: v }))}
                  />
                </CampoForm>
                <CampoForm label="Data de demissão" htmlFor="dismissalDate" travado={editando ? "Gravada pela rescisão do DP ou pelo S-2399 aceito." : undefined}>
                  <CampoData
                    id="dismissalDate"
                    name={editando ? undefined : "dismissalDate"}
                    disabled={editando}
                    value={values.dismissalDate}
                    onChange={(v) => setValues((prev) => ({ ...prev, dismissalDate: v }))}
                  />
                </CampoForm>
                <CampoForm label="Jornada" htmlFor="workShift" travado={travaDoTrabalho}>
                  <Input id="workShift" name={editando ? undefined : "workShift"} type="text" placeholder="ex: 08h-18h" value={values.workShift} disabled={editando} />
                </CampoForm>
                <CampoForm label="Carga horária semanal" htmlFor="weeklyWorkHours" travado={travaDoTrabalho}>
                  <Input id="weeklyWorkHours" name={editando ? undefined : "weeklyWorkHours"} type="number" step="0.5" suffix="h" value={values.weeklyWorkHours} disabled={editando} />
                </CampoForm>
                <CampoForm label="Carga horária mensal" htmlFor="monthlyWorkHours" travado={travaDoTrabalho}>
                  <Input id="monthlyWorkHours" name={editando ? undefined : "monthlyWorkHours"} type="number" step="0.5" suffix="h" value={values.monthlyWorkHours} disabled={editando} />
                </CampoForm>
              </FieldGrid>
            )}
          </FormSection>
        </div>

        {/* ── 4. Dados complementares ────────────────────── */}
        <div data-step={3} className={step === 3 ? "" : "hidden"}>
          <FormSection title={stepLabels[3]}>
            {showEmployment ? (
              // Os três documentos de trabalho lado a lado (a série da CTPS
              // ficava sozinha numa linha de meia tela), e a escolaridade fecha
              // a linha.
              <FieldGrid columns={GRADE}>
                <CampoForm label="PIS" htmlFor="pis">
                  <Input id="pis" name="pis" type="text" value={values.pis} placeholder="000.00000.00-0" />
                </CampoForm>
                <CampoForm label="CTPS" htmlFor="ctps">
                  <Input id="ctps" name="ctps" type="text" value={values.ctps} placeholder="0000000" />
                </CampoForm>
                <CampoForm label="Série da CTPS" htmlFor="ctpsSerie">
                  <Input id="ctpsSerie" name="ctpsSerie" type="text" value={values.ctpsSerie} placeholder="000-0" />
                </CampoForm>
                <CampoForm label="Grau de instrução" htmlFor="grauInstrucao" dica="A lista do eSocial. Grava também o texto da escolaridade da ficha.">
                  <Select id="grauInstrucao" name="grauInstrucao" value={values.grauInstrucao}>
                    <option value="">Não informado</option>
                    {GRAUS_DE_INSTRUCAO.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Sexo" htmlFor="sexo" helper={semContrato ? "Disponível quando o DP criar o contrato" : undefined}>
                  <Select id="sexo" name={semContrato ? undefined : "sexo"} value={values.sexo} disabled={semContrato}>
                    <option value="">Não informado</option>
                    {SEXOS.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Raça/cor" htmlFor="racaCor" helper={semContrato ? "Disponível quando o DP criar o contrato" : undefined}>
                  <Select id="racaCor" name={semContrato ? undefined : "racaCor"} value={values.racaCor} disabled={semContrato}>
                    <option value="">Não informada</option>
                    {RACAS.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Estado civil" htmlFor="estadoCivil" helper={semContrato ? "Disponível quando o DP criar o contrato" : undefined}>
                  <Select id="estadoCivil" name={semContrato ? undefined : "estadoCivil"} value={values.estadoCivil} disabled={semContrato}>
                    <option value="">Não informado</option>
                    {ESTADOS_CIVIS.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </Select>
                </CampoForm>
              </FieldGrid>
            ) : (
              <FieldGrid columns={GRADE}>
                <CampoForm label="Grau de instrução" htmlFor="grauInstrucao" dica="A lista do eSocial. Grava também o texto da escolaridade da ficha.">
                  <Select id="grauInstrucao" name="grauInstrucao" value={values.grauInstrucao}>
                    <option value="">Não informado</option>
                    {GRAUS_DE_INSTRUCAO.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Sexo" htmlFor="sexo" helper={semContrato ? "Disponível quando o DP criar o contrato" : undefined}>
                  <Select id="sexo" name={semContrato ? undefined : "sexo"} value={values.sexo} disabled={semContrato}>
                    <option value="">Não informado</option>
                    {SEXOS.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Raça/cor" htmlFor="racaCor" helper={semContrato ? "Disponível quando o DP criar o contrato" : undefined}>
                  <Select id="racaCor" name={semContrato ? undefined : "racaCor"} value={values.racaCor} disabled={semContrato}>
                    <option value="">Não informada</option>
                    {RACAS.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Estado civil" htmlFor="estadoCivil" helper={semContrato ? "Disponível quando o DP criar o contrato" : undefined}>
                  <Select id="estadoCivil" name={semContrato ? undefined : "estadoCivil"} value={values.estadoCivil} disabled={semContrato}>
                    <option value="">Não informado</option>
                    {ESTADOS_CIVIS.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </Select>
                </CampoForm>
              </FieldGrid>
            )}

            <CampoForm
              label="Observações"
              htmlFor="notes"
              dica="Anotações livres, visíveis só internamente."
            >
              <Textarea id="notes" name="notes" rows={3} value={values.notes} />
            </CampoForm>

            {/* Sem os campos customizados desde 02/12/2026 (melhoria-945): saíram das telas, e a action não regrava os valores do banco. */}
          </FormSection>

          {/* Era um título montado à mão no meio da seção (até 30/09): virou
              seção própria, com o mesmo divisor das outras. */}
          {showEmployment && (
            <FormSection title="Dados bancários e salário">
              {canEditSensitive ? (
                <FieldGrid columns={GRADE}>
                  {salarioDoContrato ? (
                    <CampoForm
                      label="Salário atual"
                      htmlFor="currentSalary"
                      travado="Com contrato no DP, o salário é o do contrato: mude em DP › Colaboradores, no contrato da pessoa."
                      acao={<Button href={salarioDoContrato.href} variant="link" size="sm">No DP: Contrato e salário</Button>}
                    >
                      <Input id="currentSalary" type="text" prefix="R$" value={salarioDoContrato.valor} disabled />
                    </CampoForm>
                  ) : editando ? (
                    <CampoForm label="Salário atual" htmlFor="currentSalary" travado={travaDoContrato(null)}>
                      <Input id="currentSalary" type="number" prefix="R$" placeholder="0,00" value={values.currentSalary} disabled />
                    </CampoForm>
                  ) : (
                    <CampoForm label="Salário atual" htmlFor="currentSalary">
                      <Input id="currentSalary" name="currentSalary" type="number" step="0.01" prefix="R$" placeholder="0,00" value={values.currentSalary} />
                    </CampoForm>
                  )}
                  <CampoForm label="Banco" htmlFor="bankName">
                    <Input id="bankName" name="bankName" type="text" value={values.bankName} />
                  </CampoForm>
                  <CampoForm label="Agência" htmlFor="bankAgency">
                    <Input id="bankAgency" name="bankAgency" type="text" value={values.bankAgency} />
                  </CampoForm>
                  <CampoForm label="Conta" htmlFor="bankAccount">
                    <Input id="bankAccount" name="bankAccount" type="text" value={values.bankAccount} />
                  </CampoForm>
                  <CampoForm label="Tipo de conta" htmlFor="bankAccountType">
                    <Input id="bankAccountType" name="bankAccountType" type="text" value={values.bankAccountType} />
                  </CampoForm>
                </FieldGrid>
              ) : (
                <p className="text-helper text-fg-muted italic">
                  Dados bancários e salário são sensíveis — seu papel não tem permissão para ver ou editar esses campos.
                </p>
              )}
            </FormSection>
          )}
        </div>

        {/* ── 5. Documentos ──────────────────────────────── */}
        <div data-step={4} className={step === 4 ? "" : "hidden"}>
          <FormSection title={stepLabels[4]}>
            {isEditing ? (
              <p className="text-body text-fg-secondary">
                A lista de documentos e o upload ficam na ficha da pessoa, na aba própria, Documentos.
              </p>
            ) : (
              <div className="space-y-4">

                {/* A caixa de arquivo (50px) tem outra altura que o Select e o
                    botão (36px): na mesma linha, um dos lados sempre ficava
                    torto. Ela ganha a linha dela; categoria e "Adicionar"
                    vão juntos embaixo. */}
                <CampoForm label="Arquivo" htmlFor="pendingDocFile">
                  <FileDropzoneField
                    key={pendingFileKey}
                    id="pendingDocFile"
                    name="pendingDocFile"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    maxSizeMb={20}
                    compacto
                    onFileChange={setPendingFile}
                  />
                </CampoForm>
                <FieldGrid columns="sm:grid-cols-[240px_auto] sm:justify-start">
                  <CampoForm label="Categoria" htmlFor="pendingDocCategory">
                    <Select
                      id="pendingDocCategory"
                      value={pendingCategory}
                      onChange={(e) => setPendingCategory(e.target.value as DocumentCategory)}
                    >
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
                      ))}
                    </Select>
                  </CampoForm>
                  <AlinhadoAoCampo>
                    <Button type="button" variant="secondary" onClick={addPendingDoc}>
                      Adicionar
                    </Button>
                  </AlinhadoAoCampo>
                </FieldGrid>

                {pendingDocs.length === 0 ? (
                  <VazioDeSecao>Nenhum documento adicionado ainda.</VazioDeSecao>
                ) : (
                  <ul className="border border-border rounded-md divide-y divide-border">
                    {pendingDocs.map((d, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="min-w-0 text-ui text-fg truncate">
                          {d.file.name}
                          <span className="text-fg-muted"> · {CATEGORY_LABEL[d.category]}</span>
                        </span>
                        {/* Era texto vermelho sublinhado (até 30/09): botão. */}
                        <Button
                          variant="danger"
                          size="xs"
                          className="flex-shrink-0"
                          onClick={() => setPendingDocs((prev) => prev.filter((_, j) => j !== i))}
                        >
                          Remover
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                {uploadError && <p className="text-helper font-medium text-danger">{uploadError}</p>}
              </div>
            )}
          </FormSection>
        </div>

        {/* ── 6. Revisão e salvar ────────────────────────── */}
        <div data-step={5} className={step === 5 ? "" : "hidden"}>
          <FormSection title="Revisão e salvar">
            <ReviewBlock
              title="Dados pessoais"
              onEdit={() => goTo(0)}
              items={[
                { label: "Nome", value: values.name },
                { label: "CPF", value: values.cpf },
                { label: "RG", value: values.rg },
                { label: "Nascimento", value: values.birthDate },
                { label: "E-mail", value: values.email },
                { label: "Telefone", value: values.phone ? formatPhone(values.phone) : "" },
              ]}
            />
            <ReviewBlock
              title="Endereço"
              onEdit={() => goTo(1)}
              items={[
                { label: "CEP", value: values.zipCode ? formatCep(values.zipCode) : "" },
                { label: "UF", value: values.stateCode },
                { label: "Logradouro", value: values.addressStreet },
                { label: "Número", value: values.addressNumber },
                { label: "Bairro", value: values.neighborhood },
                { label: "Cidade", value: values.city },
              ]}
            />
            <ReviewBlock
              title={stepLabels[2]}
              onEdit={() => goTo(2)}
              items={
                showEmployment
                  ? [
                      { label: "Status", value: STATUS_LABEL[values.employmentStatus as PersonEmploymentStatus] },
                      { label: "Admissão", value: values.admissionDate },
                      { label: "Jornada", value: values.workShift },
                    ]
                  : [
                      { label: "Empresa", value: companyLabel },
                      { label: "Cargo", value: cargoLabel },
                      { label: "Departamento", value: departmentLabel },
                    ]
              }
            />
            <ReviewBlock
              title={stepLabels[3]}
              onEdit={() => goTo(3)}
              items={
                showEmployment
                  ? [
                      { label: "Grau de instrução", value: GRAUS_DE_INSTRUCAO.find(([k]) => k === values.grauInstrucao)?.[1] ?? values.education },
                      { label: "PIS", value: values.pis },
                      { label: "CTPS", value: values.ctps },
                      { label: "Observações", value: values.notes },
                    ]
                  : [
                      { label: "Grau de instrução", value: GRAUS_DE_INSTRUCAO.find(([k]) => k === values.grauInstrucao)?.[1] ?? values.education },
                      { label: "Observações", value: values.notes },
                    ]
              }
            />
          </FormSection>
        </div>

        {/* ── Navegação ──────────────────────────────────── */}
        {/* flex-wrap: ver o rodapé do EmpresaForm — no celular os quatro
            botões da edição não cabem numa linha. */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-5 mt-6 border-t border-border">
          <div>
            {step > 0 && (
              <Button type="button" variant="secondary" onClick={back}>
                ← Voltar
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {/* Era um link com cara de botão (até 30/09). */}
            <Button href={cancelHref} variant="secondary">
              Cancelar
            </Button>
            {step < lastStep ? (
              <>
                {isEditing && (
                  <Button type="button" variant="secondary" loading={isPending} onClick={saveNow}>
                    Salvar alterações
                  </Button>
                )}
                <Button key="next" type="button" onClick={next}>
                  Avançar →
                </Button>
              </>
            ) : (
              // Segue em "carregando" durante o upload dos documentos
              // represados — a navegação pra ficha só acontece depois deles.
              <Button key="submit" type="submit" loading={isPending || isUploading}>
                Confirmar e salvar
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
