import { InfoRow } from "@/components/empresas/InfoRow";
import { CadastroEmBlocos } from "@/components/empresas/CadastroEmBlocos";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { resumoDoCadastro, resumoDoContato, resumoDoCrm, resumoDoFiscal } from "@/lib/empresas/resumoDoCadastro";
import { formatCalendarDate, formatInstantDate, formatDocumento, formatPhone, formatCep } from "@/lib/format";
import { rotuloDoDocumento } from "@/lib/companyTaxId";
import { descreverJornada } from "@/lib/empresas/jornada";
import { Selo } from "@/components/ui/Selo";
import { ehSituacaoDaIE, ROTULO_DA_SITUACAO_DA_IE } from "@/lib/societario/inscricaoEstadual";
import { leituraVale, textoDaLeitura, TOM_DA_IE, type LeituraGravada } from "@/lib/societario/ieDoPr/tela";

/**
 * A IE com a situação lida; sem leitura, só o número. A situação vem do arquivo
 * diário da Receita do PR (16/12/2026, MEL-1371) ou, onde ele está desligado, do
 * CICAD que o robô do Societário leu (30/10/2026): vale a leitura mais nova.
 */
function InscricaoEstadual({
  company,
  leitura,
}: {
  company: Pick<Props["company"], "stateRegistration" | "stateRegistrationStatus" | "stateRegistrationCheckedAt">;
  leitura: LeituraGravada | null;
}) {
  const lidaPorUltimo = company.stateRegistrationCheckedAt;
  if (leitura && leituraVale(leitura, company.stateRegistration) && (!lidaPorUltimo || leitura.lidaEm >= lidaPorUltimo)) {
    const t = textoDaLeitura(leitura, company.stateRegistrationStatus);
    return (
      <InfoRow label="Inscrição estadual">
        <span className="flex flex-wrap items-center gap-2">
          {company.stateRegistration && <span className="tnum">{company.stateRegistration}</span>}
          <Selo tom={t.tom}>{t.selo}</Selo>
        </span>
        {t.frase && <span className="block text-helper text-fg-secondary">{t.frase}</span>}
        <span className="block text-helper text-fg-muted">Arquivo da Receita do PR de {formatInstantDate(leitura.arquivoDe)}</span>
      </InfoRow>
    );
  }
  const situacao = ehSituacaoDaIE(company.stateRegistrationStatus) ? company.stateRegistrationStatus : null;
  if (!situacao || !company.stateRegistration) return <InfoRow label="Inscrição estadual" value={company.stateRegistration} mono />;
  return (
    <InfoRow label="Inscrição estadual">
      <span className="flex flex-wrap items-center gap-2">
        <span className="tnum">{company.stateRegistration}</span>
        <Selo tom={TOM_DA_IE[situacao]}>{ROTULO_DA_SITUACAO_DA_IE[situacao]}</Selo>
      </span>
      {company.stateRegistrationCheckedAt && (
        <span className="block text-helper text-fg-muted">Lida no CICAD em {formatInstantDate(company.stateRegistrationCheckedAt)}</span>
      )}
    </InfoRow>
  );
}

type Props = {
  company: {
    name: string;
    tradeName: string | null;
    displayName: string | null;
    kind: "PESSOA_JURIDICA" | "PESSOA_FISICA";
    cnpj: string | null;
    cpf: string | null;
    taxRegime: string | null;
    externalId: string | null;
    foundationDate: Date | null;
    addressStreet: string | null;
    addressNumber: string | null;
    addressComplement: string | null;
    neighborhood: string | null;
    city: string | null;
    stateCode: string | null;
    zipCode: string | null;
    email: string | null;
    phone: string | null;
    website: string | null;
    stateRegistration: string | null;
    stateRegistrationStatus: string | null;
    stateRegistrationCheckedAt: Date | null;
    municipalRegistration: string | null;
    nire: string | null;
    cnaePrincipal: string | null;
    cnaeSecundarios: string | null;
    naturezaJuridica: string | null;
    source: string | null;
    /** A jornada (02/12/2026, FUN-968); nula é segunda a sexta. */
    diasDeTrabalho?: string | null;
    createdAt: Date;
    updatedAt: Date;
  };
  /** O que o arquivo da Receita do PR disse da inscrição; nulo sem leitura. */
  leituraDaIE?: LeituraGravada | null;
};

// Duas colunas quando o cartão tem largura para elas (a medida é a do cartão,
// não a da janela): na coluna da direita da Visão geral, uma só no tablet e no
// celular. O que é longo (nome, endereço, CNAEs) ocupa as duas.
const GRADE = "grid grid-cols-1 gap-x-6 gap-y-4 @sm:grid-cols-2";
const LARGO = "@sm:col-span-2";
const DATA_LONGA = { day: "2-digit", month: "long", year: "numeric" } as const;

/**
 * O cadastro da empresa na Visão geral: Cadastro (com o endereço), Contato,
 * Fiscal e CRM, no cartão da coluna da direita. Os mesmos campos dos cinco
 * cartões de antes. Em abas de 07/12 (MEL-1203) a 09/12/2026; desde então em
 * blocos recolhíveis com o resumo na linha (MEL-1283, opção B).
 */
export function CompanyOverviewSection({ company, leituraDaIE = null }: Props) {
  const ehPF = company.kind === "PESSOA_FISICA";
  const logradouro = [company.addressStreet, company.addressNumber].filter(Boolean).join(", ");
  const temEndereco = !!(logradouro || company.addressComplement || company.neighborhood || company.city || company.stateCode || company.zipCode);
  const temFiscal =
    !!company.municipalRegistration ||
    (!ehPF && !!(company.stateRegistration || leituraDaIE || company.nire || company.cnaePrincipal || company.cnaeSecundarios || company.naturezaJuridica));

  const cadastro = (
    <div className={GRADE}>
      <InfoRow label={ehPF ? "Nome" : "Razão social"} value={company.name} className={LARGO} />
      <InfoRow label="Nome fantasia" value={company.tradeName} className={LARGO} />
      <InfoRow label={rotuloDoDocumento(company.kind)} value={formatDocumento(company.kind, company.cnpj, company.cpf)} mono />
      <InfoRow label="Data de abertura" value={company.foundationDate ? formatCalendarDate(company.foundationDate, DATA_LONGA) : null} />
      <InfoRow label="Nome no sistema" value={company.displayName} />
      <InfoRow label="ID" value={company.externalId} mono />
      <InfoRow label="Regime tributário" value={company.taxRegime} />
      <InfoRow label="Dias de trabalho" value={descreverJornada(company.diasDeTrabalho)} />
      {temEndereco && (
        <>
          <InfoRow label="Logradouro" value={logradouro} className={LARGO} />
          <InfoRow label="Complemento" value={company.addressComplement} />
          <InfoRow label="CEP" value={formatCep(company.zipCode)} mono />
          <InfoRow label="Bairro" value={company.neighborhood} />
          <InfoRow label="Cidade / UF" value={[company.city, company.stateCode].filter(Boolean).join(" — ")} />
        </>
      )}
    </div>
  );

  const contato = (
    <div className={GRADE}>
      <InfoRow label="E-mail" className={LARGO}>
        {company.email ? (
          <a href={`mailto:${company.email}`} className="text-brand hover:underline break-words">
            {company.email}
          </a>
        ) : (
          "—"
        )}
      </InfoRow>
      <InfoRow label="Telefone">
        {company.phone ? (
          <a href={`tel:${company.phone}`} className="tnum text-brand hover:underline">
            {formatPhone(company.phone)}
          </a>
        ) : (
          "—"
        )}
      </InfoRow>
      <InfoRow label="Website" value={company.website} href={company.website ?? undefined} />
    </div>
  );

  // Os mesmos campos que o formulário não pede para PF não aparecem aqui —
  // senão a ficha de uma pessoa física mostraria quatro linhas com "—".
  const fiscal = temFiscal ? (
    <div className={GRADE}>
      {!ehPF && <InscricaoEstadual company={company} leitura={leituraDaIE} />}
      <InfoRow label="Inscrição municipal" value={company.municipalRegistration} mono />
      {!ehPF && (
        <>
          <InfoRow label="NIRE" value={company.nire} mono />
          <InfoRow label="CNAE principal" value={company.cnaePrincipal} mono />
          <InfoRow label="CNAEs secundários" value={company.cnaeSecundarios} mono className={LARGO} />
          <InfoRow label="Natureza jurídica" value={company.naturezaJuridica} className={LARGO} />
        </>
      )}
    </div>
  ) : undefined;

  const crm = (
    <div className={GRADE}>
      <InfoRow label="Origem" value={company.source} className={LARGO} />
      <InfoRow label="Criada em" value={formatInstantDate(company.createdAt, DATA_LONGA)} />
      <InfoRow label="Atualizada" value={formatInstantDate(company.updatedAt, DATA_LONGA)} />
    </div>
  );
  // Sem os campos customizados desde 02/12/2026 (melhoria-945); os valores seguem no banco.

  // O Fiscal aparece sempre, mesmo vazio: os quatro blocos ficam no mesmo
  // lugar em toda ficha, e o vazio diz onde preencher.
  return (
    <CadastroEmBlocos
      partes={[
        { chave: "cadastro", titulo: "Cadastro", resumo: resumoDoCadastro(company), conteudo: cadastro },
        { chave: "contato", titulo: "Contato", resumo: resumoDoContato(company), conteudo: contato },
        {
          chave: "fiscal",
          titulo: "Fiscal",
          resumo: resumoDoFiscal(company),
          conteudo: fiscal ?? <VazioDeSecao>Nenhum dado fiscal cadastrado. Preencha em Editar, no alto da ficha.</VazioDeSecao>,
        },
        { chave: "crm", titulo: "CRM", resumo: resumoDoCrm(company), conteudo: crm },
      ]}
    />
  );
}
