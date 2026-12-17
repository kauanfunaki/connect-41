"use client";

import { MOTIVOS_DA_SAIDA, ROTULO_DO_MOTIVO } from "@/lib/controladoria/clientes";
import { hojeIso } from "@/lib/datas/calendario";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import type { EmpresaState } from "@/app/(app)/empresas/actions";
import { CompanyStatus } from "@/generated/prisma/enums";
import { FormSection } from "@/components/ui/FormSection";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Stepper, type StepStatus } from "@/components/ui/Stepper";
import { ReviewBlock } from "@/components/ui/ReviewBlock";
import { formatCnpj, formatCpf, formatPhone, formatCep } from "@/lib/format";
import { OPCOES_DE_REGIME } from "@/lib/taxRegime";
import { ATIVIDADES, DICAS_SPED, PERFIS } from "@/lib/empresas/camposSped";
import { NATUREZA_JURIDICA_MAX } from "@/lib/empresas/naturezaJuridica";
import { CAMPOS_DO_ENDERECO, camposDaConsultaDoCnpj, enderecoDiferenteNaReceita, type CamposDaConsulta } from "@/lib/empresas/consultaDoCnpj";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { Aviso } from "@/components/ui/Aviso";
import { DIAS_DA_SEMANA, descreverJornada, lerJornada } from "@/lib/empresas/jornada";
import { ContatosNovosDaEmpresa } from "@/components/contatos/ContatosNovosDaEmpresa";
import { contatosNovosParaEnvio, contatosPreenchidos, resumoDoContatoNovo, type ContatoNovo } from "@/lib/contatos/novosDaEmpresa";

const STATUS_OPTIONS: { value: CompanyStatus; label: string }[] = [
  { value: "ACTIVE",   label: "Ativo" },
  { value: "INACTIVE", label: "Inativo" },
  { value: "CHURNED",  label: "Cancelado" },
];

const STATUS_LABEL: Record<CompanyStatus, string> = {
  PROSPECT: "Prospecto", ACTIVE: "Ativo", INACTIVE: "Inativo", CHURNED: "Cancelado",
};

const STEP_LABELS = ["Identificação", "Endereço", "Contato", "Dados fiscais", "SPED fiscal", "Responsáveis", "Revisão"];

// Grade das etapas: 1 coluna no celular, 2 no tablet, 4 no desktop. Campo
// curto (documento, status, inscrição, data) ocupa uma coluna; nome e lista
// ocupam duas (`sm:col-span-2`).
const GRADE = "sm:grid-cols-2 lg:grid-cols-4";

export type EmpresaDefaultValues = {
  id?: string;
  name?: string;
  tradeName?: string;
  displayName?: string;
  kind?: string;
  cnpj?: string;
  cpf?: string;
  taxRegime?: string;
  externalId?: string;
  foundationDate?: string;
  zipCode?: string;
  addressStreet?: string;
  addressNumber?: string;
  addressComplement?: string;
  neighborhood?: string;
  city?: string;
  stateCode?: string;
  stateRegistration?: string;
  municipalRegistration?: string;
  nire?: string;
  cnaePrincipal?: string;
  cnaeSecundarios?: string;
  naturezaJuridica?: string;
  email?: string;
  phone?: string;
  website?: string;
  status?: CompanyStatus;
  source?: string;
  parentCompanyId?: string;
  codMunicipioIbge?: string;
  spedIndPerfil?: string;
  spedIndAtividade?: string;
  contabilistaNome?: string;
  contabilistaCpf?: string;
  contabilistaCrc?: string;
  spedContaContabilPadrao?: string;
  spedCodObservacaoPadrao?: string;
  /** "1,2,3,4" (0 = domingo); vazio é segunda a sexta. */
  diasDeTrabalho?: string;
};

type Props = {
  action: (prev: EmpresaState, form: FormData) => Promise<EmpresaState>;
  cancelHref: string;
  defaultValues?: EmpresaDefaultValues;
  matrizOptions?: Opcao[];
};

export function EmpresaForm({
  action,
  cancelHref,
  defaultValues,
  matrizOptions = [],
}: Props) {
  const [state, formAction, isPending] = useActionState(action, null);
  const [fetching, setFetching] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  // Edição de empresa já cadastrada: todos os passos já têm dados, então a
  // navegação pelo Stepper fica livre desde o início (passo 1 → 5 direto).
  const isEdit = Boolean(defaultValues?.id);
  // Etapa mais distante já alcançada — permite pular pra frente de volta pra
  // uma etapa já preenchida, mesmo depois de voltar pra uma etapa anterior
  // (sem isso, "i < step" no clique do Stepper trava o avanço depois de voltar).
  const [maxStepReached, setMaxStepReached] = useState(isEdit ? STEP_LABELS.length - 1 : 0);
  const [stepError, setStepError] = useState<number | null>(null);
  const [values, setValues] = useState<Record<string, string>>(() => ({
    kind: defaultValues?.kind ?? "PESSOA_JURIDICA",
    cnpj: defaultValues?.cnpj ?? "",
    cpf: defaultValues?.cpf ?? "",
    status: defaultValues?.status ?? "ACTIVE",
    name: defaultValues?.name ?? "",
    tradeName: defaultValues?.tradeName ?? "",
    displayName: defaultValues?.displayName ?? "",
    taxRegime: defaultValues?.taxRegime ?? "",
    externalId: defaultValues?.externalId ?? "",
    foundationDate: defaultValues?.foundationDate ?? "",
    zipCode: defaultValues?.zipCode ?? "",
    stateCode: defaultValues?.stateCode ?? "",
    addressStreet: defaultValues?.addressStreet ?? "",
    addressNumber: defaultValues?.addressNumber ?? "",
    addressComplement: defaultValues?.addressComplement ?? "",
    neighborhood: defaultValues?.neighborhood ?? "",
    city: defaultValues?.city ?? "",
    email: defaultValues?.email ?? "",
    phone: defaultValues?.phone ?? "",
    website: defaultValues?.website ?? "",
    stateRegistration: defaultValues?.stateRegistration ?? "",
    municipalRegistration: defaultValues?.municipalRegistration ?? "",
    nire: defaultValues?.nire ?? "",
    cnaePrincipal: defaultValues?.cnaePrincipal ?? "",
    cnaeSecundarios: defaultValues?.cnaeSecundarios ?? "",
    naturezaJuridica: defaultValues?.naturezaJuridica ?? "",
    source: defaultValues?.source ?? "",
    parentCompanyId: defaultValues?.parentCompanyId ?? "",
    codMunicipioIbge: defaultValues?.codMunicipioIbge ?? "",
    spedIndPerfil: defaultValues?.spedIndPerfil ?? "",
    spedIndAtividade: defaultValues?.spedIndAtividade ?? "",
    contabilistaNome: defaultValues?.contabilistaNome ?? "",
    contabilistaCpf: defaultValues?.contabilistaCpf ?? "",
    contabilistaCrc: defaultValues?.contabilistaCrc ?? "",
    spedContaContabilPadrao: defaultValues?.spedContaContabilPadrao ?? "",
    spedCodObservacaoPadrao: defaultValues?.spedCodObservacaoPadrao ?? "",
  }));

  // Os dias de trabalho (02/12/2026, FUN-968): fora de `values` porque são uma
  // lista, e os botões de alternar não têm `name` — o que vai no envio é o
  // campo escondido `diasDeTrabalho`.
  const [dias, setDias] = useState<number[]>(() => lerJornada(defaultValues?.diasDeTrabalho));
  const alternarDia = (d: number) => setDias((atual) => (atual.includes(d) ? atual.filter((x) => x !== d) : [...atual, d].sort((a, b) => a - b)));

  // Os contatos que entram com a empresa (Notion 07/12/2026, ponto 7): uma
  // lista, como os dias, e o envio vai no campo escondido `contatosNovos`.
  // Começa vazia na empresa nova e na edição (09/12/2026, MEL-1284): o
  // primeiro contato é o mesmo bloco que os seguintes, criado pelo mesmo
  // "+ Adicionar contato".
  const [contatosNovos, setContatosNovos] = useState<ContatoNovo[]>([]);
  const contatosDaRevisao = contatosPreenchidos(contatosNovos);

  const lastStep = STEP_LABELS.length - 1;

  // Pessoa física troca o documento pedido e o rótulo do nome. Fica derivado de
  // `values`, e não em estado próprio, para que a troca no Select repinte a
  // etapa inteira sem um segundo caminho de verdade.
  const ehPF = values.kind === "PESSOA_FISICA";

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

  // Ver a nota em PessoaForm.next: sem preventDefault, o nó do DOM do
  // "Avançar" vira o botão de submit na última etapa antes de o navegador
  // rodar a ação padrão do clique, e o formulário é enviado sozinho.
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
  // algum estiver inválido, navega até ele em vez de submeter — evita o
  // caminho longo de ter que avançar até a revisão só pra salvar uma alteração.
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
      STEP_LABELS.map((label, i): StepStatus => {
        if (i === stepError) return "error";
        if (i === step) return "current";
        if (i <= maxStepReached) return "done";
        return "upcoming";
      }).map((status, i) => ({ label: STEP_LABELS[i], status })),
    [step, stepError, maxStepReached]
  );

  // Na revisão a matriz aparece pelo nome, não pelo uuid.
  const matriz = matrizOptions.find((m) => m.value === values.parentCompanyId);
  const matrizLabel = matriz && (matriz.descricao ? `${matriz.label} — ${matriz.descricao}` : matriz.label);

  const lastFetchedCnpjRef = useRef<string | null>(null);
  // O endereço que a Receita tem, quando não é o gravado (17/12/2026,
  // BUG-1424). Até aqui a edição trocava endereço, e-mail e telefone na tela
  // ao abrir, sem dizer, e a ficha seguia com os de antes.
  const [outroEndereco, setOutroEndereco] = useState<{ campos: CamposDaConsulta; naReceita: string; aqui: string } | null>(null);

  function usarEnderecoDaReceita() {
    if (!outroEndereco) return;
    const { campos } = outroEndereco;
    const novos = Object.fromEntries([...CAMPOS_DO_ENDERECO, "codMunicipioIbge"].map((c) => [c, campos[c] ?? ""]));
    // O CEP novo não dispara a busca do CEP: a rua e o número são os da Receita.
    lastFetchedCepRef.current = novos.zipCode.replace(/\D/g, "");
    for (const [nome, valor] of Object.entries(novos)) {
      const el = formRef.current?.elements.namedItem(nome) as HTMLInputElement | null | undefined;
      if (el) el.value = valor;
    }
    setValues((prev) => ({ ...prev, ...novos }));
    setOutroEndereco(null);
  }

  async function fetchCnpjData(clean: string) {
    setFetching(true);
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${clean}`);
      if (!res.ok) return;
      const d = await res.json();

      const form = formRef.current;
      if (!form) return;

      const set = (name: string, value: string | undefined) => {
        if (!value) return;
        const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
        if (el) el.value = value;
        setValues((prev) => ({ ...prev, [name]: value }));
      };

      // Os campos são os de `camposDaConsultaDoCnpj`, a mesma leitura de
      // "Trazer do Acessórias" (16/12/2026): nome e endereço trocam o que está
      // na tela; o resto só preenche campo vazio, para não apagar o digitado.
      // Na edição, com o CNPJ que já está gravado, nada é trocado: a tela abre
      // com o cadastro e só avisa quando o endereço da Receita é outro.
      const { troca, completa } = camposDaConsultaDoCnpj(d);
      const gravado = isEdit && clean === defaultValues?.cnpj?.replace(/\D/g, "");
      if (gravado) {
        const atual = Object.fromEntries(CAMPOS_DO_ENDERECO.map((c) => [c, defaultValues?.[c] ?? null]));
        const outro = enderecoDiferenteNaReceita(atual, troca);
        setOutroEndereco(outro && { ...outro, campos: { ...troca, codMunicipioIbge: completa.codMunicipioIbge } });
        // O código do município é o da cidade gravada: com outra cidade na Receita, não serve.
        if (outro) delete completa.codMunicipioIbge;
      } else {
        setOutroEndereco(null);
        for (const [name, value] of Object.entries(troca)) set(name, value ?? undefined);
      }
      for (const [name, value] of Object.entries(completa)) {
        const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
        if (el && el.value.trim()) continue;
        set(name, value ?? undefined);
      }

      // Regime tributário: a BrasilAPI só informa flags genéricos (MEI/Simples),
      // que não determinam a variante detalhada usada aqui (com/sem funcionário,
      // pró-labore etc.) — fica a cargo do usuário selecionar.
    } catch {
      // falha silenciosa — usuário preenche manualmente
    } finally {
      setFetching(false);
    }
  }

  useEffect(() => {
    const clean = values.cnpj?.replace(/\D/g, "") ?? "";
    if (clean.length !== 14 || clean === lastFetchedCnpjRef.current) return;
    lastFetchedCnpjRef.current = clean;
    fetchCnpjData(clean);
    // Só o CNPJ dispara a consulta; a função lê o cadastro gravado, que não muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.cnpj]);

  // CEP é a fonte mais confiável pra endereço — mesmo depois do autopreenchimento
  // por CNPJ (que às vezes vem com logradouro vazio ou inconsistente com o CEP),
  // a busca por CEP roda em seguida e sobrescreve Logradouro/Bairro/Cidade/UF.
  // Na edição, o CEP gravado não é buscado ao abrir: só quando a pessoa o troca.
  const lastFetchedCepRef = useRef<string | null>(defaultValues?.zipCode?.replace(/\D/g, "") || null);

  async function fetchCepData(clean: string) {
    try {
      const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
      if (!res.ok) return;
      const d = await res.json();
      if (d.erro) return;

      const form = formRef.current;
      if (!form) return;

      const set = (name: string, value: string | undefined) => {
        if (!value) return;
        const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
        if (el) el.value = value;
        setValues((prev) => ({ ...prev, [name]: value }));
      };

      set("addressStreet", d.logradouro);
      set("neighborhood",  d.bairro);
      set("city",          d.localidade);
      set("stateCode",     d.uf);
      // O IBGE vem junto do CEP e acompanha a cidade (06/11/2026).
      set("codMunicipioIbge", d.ibge);
    } catch {
      // falha silenciosa — usuário preenche manualmente
    }
  }

  useEffect(() => {
    const clean = values.zipCode?.replace(/\D/g, "") ?? "";
    if (clean.length !== 8 || clean === lastFetchedCepRef.current) return;
    lastFetchedCepRef.current = clean;
    fetchCepData(clean);
  }, [values.zipCode]);

  const avisoDoEndereco = outroEndereco && (
    <Aviso tom="atencao">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-64">
          O endereço na Receita é outro: <strong>{outroEndereco.naReceita}</strong>. Aqui está {outroEndereco.aqui}. Nada muda até você salvar.
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={usarEnderecoDaReceita}>
          Usar o da Receita
        </Button>
      </div>
    </Aviso>
  );

  return (
    <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] overflow-hidden">
      <Stepper steps={steps} onStepClick={(i) => i <= maxStepReached && goTo(i)} />

      <form ref={formRef} action={formAction} noValidate onChange={onFormChange} className="px-6 py-5">
        {defaultValues?.id && <input type="hidden" name="id" value={defaultValues.id} />}

        {state?.error && (
          <Aviso className="mb-4">
            {state.error}
          </Aviso>
        )}

        {/* ── 1. Identificação ─────────────────────────── */}
        {/* Revisão de alinhamento (30/09): a ficha ocupa a largura toda da
            tela, e em duas colunas cada campo ficava com meia tela — o CNPJ
            do tamanho da Razão Social, e três linhas com um buraco à direita.
            Agora é uma grade de quatro colunas (duas no tablet): campo curto
            ocupa uma, nome ocupa duas, e as colunas batem de uma linha para
            a outra. */}
        <div data-step={0} className={step === 0 ? "" : "hidden"}>
          {avisoDoEndereco && <div className="mb-4">{avisoDoEndereco}</div>}
          <FormSection title="Identificação">
            {/* O tipo governa tudo abaixo — qual documento se pede, como se
                chama o nome —, então vem primeiro. Cliente pessoa física é
                cliente igual: muda o documento, não o que ele contrata nem o
                que recebe. */}
            <FieldGrid columns={GRADE}>
              <CampoForm label="Tipo de cadastro" htmlFor="kind">
                <Select id="kind" name="kind" value={values.kind}>
                  <option value="PESSOA_JURIDICA">Pessoa jurídica</option>
                  <option value="PESSOA_FISICA">Pessoa física</option>
                </Select>
              </CampoForm>
              {ehPF ? (
                <CampoForm label="CPF" htmlFor="cpf" dica="Sem CPF, o cadastro não recebe documento fiscal.">
                  <Input
                    id="cpf"
                    name="cpf"
                    type="text"
                    value={values.cpf}
                    placeholder="000.000.000-00"
                  />
                </CampoForm>
              ) : (
                <CampoForm label="CNPJ" htmlFor="cnpj" dica="Preenche os dados sozinho ao completar os dígitos. Sem CNPJ, o cadastro não recebe documento fiscal.">
                  <div className="relative">
                    <Input
                      id="cnpj"
                      name="cnpj"
                      type="text"
                      value={values.cnpj}
                      placeholder="00.000.000/0000-00"
                    />
                    {fetching && (
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-micro text-fg-muted animate-pulse">
                        buscando…
                      </span>
                    )}
                  </div>
                </CampoForm>
              )}
              <CampoForm label="Status" htmlFor="status">
                <Select id="status" name="status" value={values.status}>
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </CampoForm>
              {/* Deixou de ser cliente (17/12/2026, FUN-1429): a data e o motivo
                  entram em Controladoria › Entrada e saída. */}
              {isEdit && defaultValues?.status === "ACTIVE" && (values.status === "INACTIVE" || values.status === "CHURNED") && (
                <>
                  <CampoForm label="Saiu em" htmlFor="saidaEm" required>
                    <CampoData id="saidaEm" name="saidaEm" defaultValue={hojeIso()} max={hojeIso()} required />
                  </CampoForm>
                  <CampoForm label="Motivo da saída" htmlFor="saidaMotivo" dica="Aparece em Controladoria › Entrada e saída. Dá para informar depois.">
                    <Select id="saidaMotivo" name="saidaMotivo" defaultValue="">
                      <option value="">Informar depois</option>
                      {MOTIVOS_DA_SAIDA.map((m) => (
                        <option key={m} value={m}>{ROTULO_DO_MOTIVO[m]}</option>
                      ))}
                    </Select>
                  </CampoForm>
                </>
              )}
              <CampoForm label="ID" htmlFor="externalId" dica="Referência manual (ex.: o ID do Acessorias), sem sincronização automática.">
                <Input id="externalId" name="externalId" type="text" value={values.externalId} placeholder="Ex: 12345" />
              </CampoForm>

              <CampoForm label={ehPF ? "Nome" : "Razão social"} htmlFor="name" required className="sm:col-span-2">
                <Input
                  id="name"
                  name="name"
                  type="text"
                  required
                  value={values.name}
                  placeholder={ehPF ? "Nome completo" : "Nome jurídico da empresa"}
                />
              </CampoForm>
              {!ehPF && (
                <CampoForm label="Nome fantasia" htmlFor="tradeName" className="sm:col-span-2">
                  <Input id="tradeName" name="tradeName" type="text" value={values.tradeName} placeholder="Como é conhecida" />
                </CampoForm>
              )}
              <CampoForm
                label="Nome no sistema"
                htmlFor="displayName"
                className="sm:col-span-2"
                dica="Como esta empresa aparece nas listas. Útil quando matriz e filiais dividem a mesma razão social. Em branco, usa a razão social."
              >
                <Input
                  id="displayName"
                  name="displayName"
                  type="text"
                  maxLength={180}
                  value={values.displayName}
                  placeholder={values.name || "BLD MOGI - SP"}
                />
              </CampoForm>
              <CampoForm label="Regime tributário" htmlFor="taxRegime" className="sm:col-span-2">
                <Select id="taxRegime" name="taxRegime" value={values.taxRegime}>
                  <option value="">Selecionar…</option>
                  {/* Valor legado fora da lista atual (ex: "Simples Nacional" genérico) —
                      mantido como opção pra edição não perder/trocar o dado silenciosamente. */}
                  {defaultValues?.taxRegime && !OPCOES_DE_REGIME.includes(defaultValues.taxRegime) && (
                    <option value={defaultValues.taxRegime}>{defaultValues.taxRegime} (antigo)</option>
                  )}
                  {OPCOES_DE_REGIME.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </Select>
              </CampoForm>
            </FieldGrid>
          </FormSection>

          {/* A matriz é vínculo com outro cadastro, não dado da empresa: seção
              própria, para não se misturar aos nomes. O campo "Cliente" saiu
              daqui em 15/10/2026 (etapa 3 da saída do Cliente): quem vê a
              empresa no portal se define na ficha, em "Acesso ao portal". */}
          <FormSection title="Matriz">
            <FieldGrid columns={GRADE}>
              <CampoForm
                label="Empresa matriz"
                htmlFor="parentCompanyId"
                className="sm:col-span-2"
                dica="Preencha só se esta empresa for filial de outra já cadastrada."
              >
                {/* Busca em vez de <select>: depois da importação do Acessórias
                    são 396 opções, e a lista nativa obrigava a adivinhar a
                    inicial e rolar até achar. */}
                <CampoDeEmpresa
                  id="parentCompanyId"
                  name="parentCompanyId"
                  opcoes={matrizOptions}
                  defaultValue={values.parentCompanyId}
                  vazioLabel="Nenhuma — é matriz"
                  onChange={(v) => setValues((prev) => ({ ...prev, parentCompanyId: v }))}
                  lembrarRecentes={false}
                />
              </CampoForm>
            </FieldGrid>
          </FormSection>
        </div>

        {/* ── 2. Endereço ───────────────────────────────── */}
        {/* CEP, número e UF na largura do que cabem neles; a coluna da direita
            (Número e UF) tem a mesma largura nas duas linhas, e as bordas
            batem. */}
        <div data-step={1} className={step === 1 ? "" : "hidden"}>
          <FormSection title="Endereço">
            {avisoDoEndereco}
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
                <Input id="addressComplement" name="addressComplement" type="text" value={values.addressComplement} placeholder="Sala, andar, bloco…" />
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

        {/* ── 3. Contato ────────────────────────────────── */}
        {/* Duas coisas diferentes, e o desenho diz isso (09/12/2026, MEL-1284):
            em cima, o e-mail, o telefone e o site da própria empresa (do cartão
            CNPJ, vão no SPED); embaixo, a lista das pessoas, uma só para 0, 1
            ou mais contatos. O título "Contato" na seção de cima a fazia passar
            pelo "primeiro contato". */}
        <div data-step={2} className={step === 2 ? "" : "hidden"}>
          <FormSection
            title="Canais da empresa"
            descricao="O e-mail, o telefone e o site da própria empresa. As pessoas que falam por ela vão nos contatos, abaixo."
          >
            <FieldGrid columns="sm:grid-cols-2 lg:grid-cols-3">
              <CampoForm label="E-mail" htmlFor="email" dica={DICAS_SPED.email}>
                <Input id="email" name="email" type="email" value={values.email} placeholder="contato@empresa.com.br" />
              </CampoForm>
              <CampoForm label="Telefone" htmlFor="phone" dica={DICAS_SPED.phone}>
                <Input
                  id="phone" name="phone" type="tel" value={values.phone}
                  placeholder="(41) 99999-9999" pattern="[\d\s()\-+]{8,20}" maxLength={20}
                  title="Informe um número de telefone válido (ex: (41) 99999-9999)"
                />
              </CampoForm>
              <CampoForm label="Website" htmlFor="website">
                <Input id="website" name="website" type="url" value={values.website} placeholder="https://empresa.com.br" />
              </CampoForm>
            </FieldGrid>
          </FormSection>
          <input type="hidden" name="contatosNovos" value={contatosNovosParaEnvio(contatosNovos)} />
          <div className="mt-6">
            <ContatosNovosDaEmpresa contatos={contatosNovos} onChange={setContatosNovos} edicao={isEdit} />
          </div>
        </div>

        {/* ── 4. Dados fiscais ──────────────────────────── */}
        <div data-step={3} className={step === 3 ? "" : "hidden"}>
          {/* Inscrição Estadual, NIRE e CNAE são de pessoa jurídica: NIRE é o
              número do registro na Junta Comercial, e CNAE classifica atividade
              de empresa. Ficam fora do cadastro de PF.

              Inscrição Municipal fica: autônomo tem, e é o que aparece na NFS-e
              que ele presta.

              Como as etapas são escondidas por CSS mas **desmontadas** quando a
              condição é falsa, o campo que não renderiza não vai no FormData —
              então trocar um cadastro de PJ para PF zera esses três, que é o
              certo: eles não valem para o que ele virou. */}
          <FormSection title="Dados fiscais">
            {/* Uma grade só: as inscrições e a data na primeira linha, o CNAE
                principal (código curto) numa coluna e a lista de secundários
                no resto da linha de baixo. */}
            <FieldGrid columns={GRADE}>
              {!ehPF && (
                <CampoForm label="Inscrição estadual" htmlFor="stateRegistration" dica={DICAS_SPED.stateRegistration}>
                  <Input id="stateRegistration" name="stateRegistration" type="text" value={values.stateRegistration} placeholder="000.000.000-0" />
                </CampoForm>
              )}
              <CampoForm label="Inscrição municipal" htmlFor="municipalRegistration">
                <Input id="municipalRegistration" name="municipalRegistration" type="text" value={values.municipalRegistration} placeholder="000000-0" />
              </CampoForm>
              {!ehPF && (
                <CampoForm label="NIRE" htmlFor="nire">
                  <Input id="nire" name="nire" type="text" value={values.nire} placeholder="41300012345" />
                </CampoForm>
              )}
              <CampoForm label="Data de abertura" htmlFor="foundationDate">
                <CampoData
                  id="foundationDate"
                  name="foundationDate"
                  value={values.foundationDate}
                  // O form lê os campos pelo `change` que sobe; este não dispara um.
                  onChange={(v) => setValues((prev) => ({ ...prev, foundationDate: v }))}
                />
              </CampoForm>
              {!ehPF && (
                <>
                  <CampoForm label="CNAE principal" htmlFor="cnaePrincipal">
                    <Input id="cnaePrincipal" name="cnaePrincipal" type="text" value={values.cnaePrincipal} placeholder="Ex.: 6920-6/01" />
                  </CampoForm>
                  <CampoForm label="CNAEs secundários" htmlFor="cnaeSecundarios" className="lg:col-span-3">
                    <Input id="cnaeSecundarios" name="cnaeSecundarios" type="text" value={values.cnaeSecundarios} placeholder="0000-0/00, 0000-0/00" />
                  </CampoForm>
                  {/* Código e descrição juntos, como no cartão CNPJ; vem da
                      consulta do CNPJ quando está vazio (18/11/2026). Na
                      última linha, com duas colunas: o texto é longo. */}
                  <CampoForm label="Natureza jurídica" htmlFor="naturezaJuridica" className="sm:col-span-2">
                    <Input
                      id="naturezaJuridica"
                      name="naturezaJuridica"
                      type="text"
                      value={values.naturezaJuridica}
                      placeholder="Ex.: 206-2 - Sociedade Empresária Limitada"
                      maxLength={NATUREZA_JURIDICA_MAX}
                      title={values.naturezaJuridica || undefined}
                    />
                  </CampoForm>
                </>
              )}
            </FieldGrid>
          </FormSection>
        </div>

        {/* ── 5. SPED fiscal ────────────────────────────── */}
        {/* Os dados do SPED (06/11/2026). Nada aqui é obrigatório: dá para
            avançar com tudo vazio. Cada campo tem o "?" com o que é e onde
            achar o dado — quem cadastra não vai abrir o SPED para conferir.
            Só de pessoa jurídica: em PF a etapa só explica, e os campos não
            vão no FormData (como a IE e o CNAE da etapa anterior). */}
        <div data-step={4} className={step === 4 ? "" : "hidden"}>
          <FormSection title="SPED fiscal">
            {ehPF ? (
              <p className="text-helper text-fg-muted italic">
                A EFD ICMS/IPI é de pessoa jurídica: estes dados não se aplicam a pessoa física.
              </p>
            ) : (
              <>
                <FieldGrid columns={GRADE}>
                  <CampoForm label="Perfil" htmlFor="spedIndPerfil" dica={DICAS_SPED.spedIndPerfil}>
                    <Select id="spedIndPerfil" name="spedIndPerfil" value={values.spedIndPerfil}>
                      <option value="">Selecionar…</option>
                      {PERFIS.map((p) => (
                        <option key={p} value={p}>Perfil {p}</option>
                      ))}
                    </Select>
                  </CampoForm>
                  <CampoForm label="Indicador de atividade" htmlFor="spedIndAtividade" dica={DICAS_SPED.spedIndAtividade} className="sm:col-span-2">
                    <Select id="spedIndAtividade" name="spedIndAtividade" value={values.spedIndAtividade}>
                      <option value="">Selecionar…</option>
                      {ATIVIDADES.map((a) => (
                        <option key={a.valor} value={a.valor}>{a.rotulo}</option>
                      ))}
                    </Select>
                  </CampoForm>
                  <CampoForm label="Código do município (IBGE)" htmlFor="codMunicipioIbge" dica={DICAS_SPED.codMunicipioIbge}>
                    <Input id="codMunicipioIbge" name="codMunicipioIbge" type="text" inputMode="numeric" value={values.codMunicipioIbge} placeholder="0000000" maxLength={7} />
                  </CampoForm>
                  <CampoForm label="Conta contábil padrão" htmlFor="spedContaContabilPadrao" dica={DICAS_SPED.spedContaContabilPadrao}>
                    <Input id="spedContaContabilPadrao" name="spedContaContabilPadrao" type="text" value={values.spedContaContabilPadrao} placeholder="3.1.1.02.0001" maxLength={60} />
                  </CampoForm>
                  <CampoForm label="Código de observação padrão" htmlFor="spedCodObservacaoPadrao" dica={DICAS_SPED.spedCodObservacaoPadrao} className="sm:col-span-2">
                    <Input id="spedCodObservacaoPadrao" name="spedCodObservacaoPadrao" type="text" value={values.spedCodObservacaoPadrao} maxLength={60} />
                  </CampoForm>
                </FieldGrid>
              </>
            )}
          </FormSection>
          {!ehPF && (
            <FormSection title="Contabilista responsável">
              <FieldGrid columns={GRADE}>
                <CampoForm label="Nome" htmlFor="contabilistaNome" dica={DICAS_SPED.contabilistaNome} className="sm:col-span-2">
                  <Input id="contabilistaNome" name="contabilistaNome" type="text" value={values.contabilistaNome} maxLength={100} />
                </CampoForm>
                <CampoForm label="CPF" htmlFor="contabilistaCpf" dica={DICAS_SPED.contabilistaCpf}>
                  <Input id="contabilistaCpf" name="contabilistaCpf" type="text" inputMode="numeric" value={values.contabilistaCpf} placeholder="000.000.000-00" maxLength={14} />
                </CampoForm>
                <CampoForm label="CRC" htmlFor="contabilistaCrc" dica={DICAS_SPED.contabilistaCrc}>
                  <Input id="contabilistaCrc" name="contabilistaCrc" type="text" value={values.contabilistaCrc} placeholder="012345O1PR" maxLength={20} className="uppercase" />
                </CampoForm>
              </FieldGrid>
            </FormSection>
          )}
        </div>

        {/* ── 6. Responsáveis e vínculos ────────────────── */}
        <div data-step={5} className={step === 5 ? "" : "hidden"}>
          <FormSection title="Responsáveis e vínculos">
            <FieldGrid columns={GRADE}>
              <CampoForm label="Origem / Fonte" htmlFor="source" className="sm:col-span-2">
                <Input id="source" name="source" type="text" value={values.source} placeholder="Indicação, evento, site…" />
              </CampoForm>
            </FieldGrid>
            {/* Onde ficam os responsáveis por setor saiu daqui para o artigo de ajuda (17/11/2026, melhoria-707). */}
            {/* Sem os campos customizados desde 02/12/2026 (melhoria-945): saíram das telas, e a action não regrava os valores do banco. */}
          </FormSection>
          {/* A jornada da empresa (02/12/2026, FUN-968): os dias em botões de
              alternar, como os dias do Atendimento. Onde ela vale está no
              artigo de ajuda, não aqui. */}
          <FormSection title="Jornada">
            <CampoForm label="Dias de trabalho" htmlFor="diasDeTrabalho-1" error={dias.length === 0 ? "Escolha pelo menos um dia." : undefined}>
              <div role="group" aria-label="Dias de trabalho" className="flex flex-wrap gap-1.5">
                {DIAS_DA_SEMANA.map((rotulo, i) => {
                  const marcado = dias.includes(i);
                  return (
                    <button
                      key={rotulo}
                      id={`diasDeTrabalho-${i}`}
                      type="button"
                      aria-pressed={marcado}
                      onClick={() => alternarDia(i)}
                      className={`inline-flex h-9 min-w-12 items-center justify-center rounded-md border px-3 text-ui ${
                        marcado ? "border-brand bg-brand/10 font-semibold text-brand" : "border-border text-fg-secondary"
                      }`}
                    >
                      {rotulo}
                    </button>
                  );
                })}
              </div>
            </CampoForm>
            {/* O que vai no envio. Sem dia nenhum, a action devolve o erro. */}
            <input type="hidden" name="diasDeTrabalho" value={dias.join(",")} />
          </FormSection>
        </div>

        {/* ── 7. Revisão e salvar ───────────────────────── */}
        <div data-step={6} className={step === 6 ? "" : "hidden"}>
          <FormSection title="Revisão e salvar">
            <ReviewBlock
              title="Identificação"
              onEdit={() => goTo(0)}
              items={[
                ehPF
                  ? { label: "CPF", value: values.cpf ? formatCpf(values.cpf) : "" }
                  : { label: "CNPJ", value: values.cnpj ? formatCnpj(values.cnpj) : "" },
                { label: "Status", value: STATUS_LABEL[values.status as CompanyStatus] },
                { label: ehPF ? "Nome" : "Razão social", value: values.name },
                { label: "Nome fantasia", value: values.tradeName },
                { label: "Nome no sistema", value: values.displayName },
                { label: "Empresa matriz", value: matrizLabel },
                { label: "Regime tributário", value: values.taxRegime },
                { label: "ID", value: values.externalId },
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
              title="Canais da empresa"
              onEdit={() => goTo(2)}
              items={[
                { label: "E-mail", value: values.email },
                { label: "Telefone", value: values.phone ? formatPhone(values.phone) : "" },
                { label: "Website", value: values.website },
              ]}
            />
            {contatosDaRevisao.length > 0 && (
              <ReviewBlock
                title={isEdit ? "Novos contatos" : "Contatos da empresa"}
                onEdit={() => goTo(2)}
                items={contatosDaRevisao.map((c) => ({ label: c.name, value: resumoDoContatoNovo(c) }))}
              />
            )}
            <ReviewBlock
              title="Dados fiscais"
              onEdit={() => goTo(3)}
              items={[
                ...(ehPF ? [] : [{ label: "Inscrição estadual", value: values.stateRegistration }]),
                { label: "Inscrição municipal", value: values.municipalRegistration },
                ...(ehPF ? [] : [{ label: "NIRE", value: values.nire }]),
                { label: "Data de abertura", value: values.foundationDate },
                ...(ehPF
                  ? []
                  : [
                      { label: "CNAE principal", value: values.cnaePrincipal },
                      { label: "CNAEs secundários", value: values.cnaeSecundarios },
                      { label: "Natureza jurídica", value: values.naturezaJuridica },
                    ]),
              ]}
            />
            {!ehPF && (
              <ReviewBlock
                title="SPED fiscal"
                onEdit={() => goTo(4)}
                items={[
                  { label: "Perfil", value: values.spedIndPerfil },
                  { label: "Indicador de atividade", value: ATIVIDADES.find((a) => a.valor === values.spedIndAtividade)?.rotulo ?? "" },
                  { label: "Município (IBGE)", value: values.codMunicipioIbge },
                  { label: "Conta contábil padrão", value: values.spedContaContabilPadrao },
                  { label: "Código de observação", value: values.spedCodObservacaoPadrao },
                  { label: "Contabilista", value: values.contabilistaNome },
                  { label: "CPF do contabilista", value: values.contabilistaCpf ? formatCpf(values.contabilistaCpf) : "" },
                  { label: "CRC", value: values.contabilistaCrc?.toUpperCase() },
                ]}
              />
            )}
            <ReviewBlock
              title="Responsáveis e vínculos"
              onEdit={() => goTo(5)}
              items={[
                { label: "Origem", value: values.source },
                { label: "Dias de trabalho", value: dias.length > 0 ? descreverJornada(dias.join(",")) : "" },
              ]}
            />
          </FormSection>
        </div>

        {/* ── Navegação ──────────────────────────────────── */}
        {/* flex-wrap: no celular os quatro botões da edição não cabem numa
            linha, e sem quebra o rodapé estourava a largura do cartão. */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-5 mt-6 border-t border-border">
          <div>
            {step > 0 && (
              <Button type="button" variant="secondary" onClick={back}>
                ← Voltar
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {/* Era um Link estilizado à mão (30/09): o Cancelar é o botão secundário. */}
            <Button href={cancelHref} variant="secondary">
              Cancelar
            </Button>
            {step < lastStep ? (
              <>
                {isEdit && (
                  <Button type="button" variant="secondary" loading={isPending} onClick={saveNow}>
                    Salvar alterações
                  </Button>
                )}
                <Button key="next" type="button" onClick={next}>
                  Avançar →
                </Button>
              </>
            ) : (
              <Button key="submit" type="submit" loading={isPending}>
                Confirmar e salvar
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
