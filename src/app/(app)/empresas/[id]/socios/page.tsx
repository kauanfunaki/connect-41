import { notFound } from "next/navigation";
import { Pencil, Users, Plus } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canWrite, canManageSector, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { formatCnpj, formatCpf, formatInstantDate } from "@/lib/format";
import { algumSocioResideNoEndereco, somaDasParticipacoes } from "@/lib/societario/socios";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { BuscarSociosNaReceita } from "@/components/empresas/BuscarSociosNaReceita";
import { AcoesDoSocio } from "@/components/empresas/RegistrarSaidaDoSocio";
import { moeda } from "@/lib/financeiro/formato";
import { excluirSocio, importarDaReceita, previaDaReceita, registrarSaida } from "./actions";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { estadoDosAgentes } from "@/lib/ia/data";
import { LerContratoSocial } from "@/components/societario/ia/LerContratoSocial";
import { lerContratoSocialAction } from "@/app/(app)/processos/ia/actions";
import { AGENTE_CONTRATO } from "@/lib/societario/iaDoSetor";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { endereco as enderecoCurto, enderecoDe } from "@/lib/enderecoCurto";
import { DadosSocietariosDaEmpresa } from "@/components/empresas/DadosSocietariosDaEmpresa";
import { QuadroSocietarioPorData } from "@/components/empresas/QuadroSocietarioPorData";
import { dadosSocietariosDaEmpresa, quadrosDaEmpresa } from "@/lib/societario/quadroServidor";
import { campoDaData } from "@/lib/societario/datas";

const PERCENTUAL = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const INTEIRO = new Intl.NumberFormat("pt-BR");

const SELECT_DO_ENDERECO = {
  zipCode: true,
  addressStreet: true,
  addressNumber: true,
  addressComplement: true,
  neighborhood: true,
  city: true,
  stateCode: true,
} as const;

function documento(d: string | null, mascarado: string | null): string {
  if (!d) return mascarado ? `CPF ${mascarado} (Receita)` : "sem documento";
  return d.length === 11 ? formatCpf(d) : formatCnpj(d);
}

function endereco(s: {
  addressStreet: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  city: string | null;
  stateCode: string | null;
}): string {
  const partes = [
    [s.addressStreet, s.addressNumber].filter(Boolean).join(", "),
    s.addressComplement,
    [s.city, s.stateCode].filter(Boolean).join("/"),
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(" · ") : "sem endereço";
}

export default async function SociosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idDaRota } = await params;
  const ctx = await getAuthContext();
  // A empresa pelo uuid ou pelo id curto, /empresas/empresa-301/… (10/11/2026, pedido do Kauan).
  const { id: companyId, number: numeroDaEmpresa } = await registroDaRota("empresa", ctx.tenantId, idDaRota, "/socios");
  const fichaDaEmpresa = enderecoCurto("empresa", numeroDaEmpresa);
  const podeEditar = canWrite(ctx.role);

  const prisma = getPrisma();
  const company = await prisma.company.findFirst({
    where: { id: companyId, ...(await scopedCompanyWhere(ctx)) },
    select: { id: true, name: true, ...SELECT_DO_ENDERECO },
  });
  if (!company) notFound();

  const todos = await prisma.companyPartner.findMany({
    where: { tenantId: ctx.tenantId, companyId },
    orderBy: [{ administrator: "desc" }, { name: "asc" }],
  });
  // Ex-sócio é histórico: fica na tela, mas fora da viabilidade e da soma.
  const socios = todos.filter((s) => s.exitDate === null);
  const exSocios = todos.filter((s) => s.exitDate !== null).sort((a, b) => b.exitDate!.getTime() - a.exitDate!.getTime());

  const participacoes = socios.map((s) => ({ sharePercent: s.sharePercent === null ? null : Number(s.sharePercent) }));
  const soma = somaDasParticipacoes(participacoes);
  const resideNoLocal = algumSocioResideNoEndereco(company, socios);

  const novoHref = `${fichaDaEmpresa}/socios/novo`;

  // Os dados societários e o quadro por data (27/11/2026, melhoria-892).
  const [dadosSocietarios, quadros] = await Promise.all([dadosSocietariosDaEmpresa(ctx.tenantId, companyId), quadrosDaEmpresa(ctx.tenantId, companyId)]);
  const administrador = socios.find((s) => s.administrator && (!s.document || s.document.length === 11)) ?? null;

  // Ler contrato social pela IA: da coordenação do Societário (decisão de 28/09).
  const coordenaSocietario =
    (await isModuleEnabled(ctx.tenantId, "societario_processos")) &&
    canManageSector(ctx, (await setoresDoModulo(ctx.tenantId, "societario_processos")) ?? "societario");
  const estadoDoLeitor = coordenaSocietario ? (await estadoDosAgentes(ctx.tenantId, [AGENTE_CONTRATO])).get(AGENTE_CONTRATO) : undefined;
  const leitorDoContratoLigado = !!estadoDoLeitor && estadoDoLeitor.ligado && estadoDoLeitor.temChave;

  return (
    <PageContainer>
      <Breadcrumb
        items={[
          { label: "Cadastros", href: "/empresas" },
          { label: "Empresas", href: "/empresas" },
          { label: company.name, href: `${fichaDaEmpresa}?tab=operations`, truncate: true },
          { label: "Sócios" },
        ]}
      />

      <PageHeader
        title="Sócios"
        action={
          podeEditar && (
            <div className="flex flex-wrap items-center gap-2">
              <BuscarSociosNaReceita companyId={companyId} previa={previaDaReceita} importar={importarDaReceita} />
              <Button href={novoHref} variant="primary">
                <Plus size={14} /> Novo sócio
              </Button>
            </div>
          )
        }
      />

      {coordenaSocietario && (
        <div className="mb-4 flex">
          <LerContratoSocial companyId={companyId} acao={lerContratoSocialAction} desligada={!leitorDoContratoLigado} />
        </div>
      )}

      {dadosSocietarios && (
        <div className="mb-4">
          <DadosSocietariosDaEmpresa
            companyId={companyId}
            dados={{
              ...dadosSocietarios,
              juntaRegistradoEmCampo: campoDaData(dadosSocietarios.juntaRegistradoEm),
              juntaRegistradoEmTexto: dadosSocietarios.juntaRegistradoEm ? formatInstantDate(dadosSocietarios.juntaRegistradoEm) : null,
            }}
            administrador={administrador && { nome: administrador.name, cpf: administrador.document, cargo: administrador.qualification }}
            podeEditar={podeEditar}
          />
        </div>
      )}

      {todos.length === 0 ? (
        <Card>
          {/* Sem repetir o "Novo sócio": ele mora no cabeçalho, e o texto diz onde (P19, 15/10/2026). */}
          <EmptyState
            icon={<Users />}
            title="Nenhum sócio cadastrado"
            description={
              podeEditar
                ? "O quadro societário alimenta a viabilidade no Empresa Fácil: é do endereço do sócio que sai a resposta de “Reside no local?”. Use “Buscar na Receita” ou “+ Novo sócio”, no alto da tela, para trazer quem é sócio e desde quando."
                : "O quadro societário alimenta a viabilidade no Empresa Fácil: é do endereço do sócio que sai a resposta de “Reside no local?”."
            }
          />
        </Card>
      ) : (
        <>
          <CascoDaTabela contagem={contarItens(socios.length, "sócio", "sócios")} className="mb-4">
          <div className="c41-casco-lista bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] divide-y divide-border">
            {socios.map((s) => (
              <div key={s.id} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-fs-3 text-fg font-medium break-words">{s.name}</p>
                    {s.administrator && <Badge variant="info">Administrador</Badge>}
                    {s.sharePercent !== null && (
                      <span className="text-micro text-fg-muted tabular-nums">{Number(s.sharePercent)}%</span>
                    )}
                  </div>
                  <p className="text-micro text-fg-muted tabular-nums mt-0.5">
                    {[
                      s.qualification,
                      documento(s.document, s.documentMasked),
                      s.entryDate ? `desde ${formatInstantDate(s.entryDate)}` : null,
                      s.quotas !== null ? `${INTEIRO.format(s.quotas)} quotas` : null,
                      s.capitalAmount !== null ? moeda(Math.round(Number(s.capitalAmount) * 100)) : null,
                      s.origin === "RECEITA" ? "importado da Receita" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-micro text-fg-muted break-words">{endereco(s)}</p>
                </div>
                {podeEditar && (
                  <div className="shrink-0">
                    <AcoesDoSocio
                      socioId={s.id}
                      companyId={companyId}
                      nome={s.name}
                      editarHref={`${fichaDaEmpresa}/socios/${s.id}/editar`}
                      excluir={podeExcluir(ctx) ? excluirSocio.bind(null, s.id, companyId) : undefined}
                      registrarSaida={registrarSaida}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
          </CascoDaTabela>

          {exSocios.length > 0 && (
            <section className="mb-4" aria-labelledby="ex-socios">
              <h2 id="ex-socios" className="text-section font-semibold text-fg mb-2">
                Ex-sócios
              </h2>
              <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] divide-y divide-border">
                {exSocios.map((s) => (
                  <div key={s.id} className="flex items-start justify-between gap-4 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="text-fs-3 text-fg-secondary break-words">{s.name}</p>
                      <p className="text-micro text-fg-muted tabular-nums">
                        {s.entryDate ? `${formatInstantDate(s.entryDate)} a ` : "até "}
                        {formatInstantDate(s.exitDate!)}
                        {s.qualification ? ` · ${s.qualification}` : ""}
                      </p>
                    </div>
                    {podeEditar && (
                      <Button href={`${fichaDaEmpresa}/socios/${s.id}/editar`} variant="secondary" size="xs" className="shrink-0">
                        <Pencil size={11} /> Editar
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* O que o cadastro responde, dito na tela — senão ele vira uma lista
              que ninguém sabe para que serve. */}
          <Card className="p-4">
            <h2 className="text-card-title font-semibold text-fg mb-2">O que isto responde na viabilidade</h2>
            <p className="text-fs-2 text-fg-secondary">
              <strong>Reside no local?</strong>{" "}
              {resideNoLocal === true ? (
                <Selo tom="sucesso">Sim</Selo>
              ) : resideNoLocal === false ? (
                <Selo tom="marca">Não</Selo>
              ) : (
                <Selo tom="atencao">Não dá para afirmar</Selo>
              )}
            </p>
            {resideNoLocal === null && (
              <p className="text-fs-2 text-fg-muted mt-1">
                {socios.length === 0
                  ? "Não há sócio atual para comparar: todos têm saída registrada. Cadastre o quadro vigente, ou quem preenche o Empresa Fácil responde à mão."
                  : "Falta CEP ou número em algum endereço, ou só um dos lados tem complemento. Enquanto for assim, quem preenche o Empresa Fácil responde essa pergunta à mão."}
              </p>
            )}
            <p className="text-fs-2 text-fg-muted mt-2 tabular-nums">
              Participações somam {PERCENTUAL.format(soma)}%
              {participacoes.some((p) => p.sharePercent === null) && " — há sócio sem participação preenchida"}.
            </p>
          </Card>
        </>
      )}

      <div className="mt-4">
        <QuadroSocietarioPorData
          companyId={companyId}
          quadros={quadros.map((q) => ({
            id: q.id,
            data: formatInstantDate(q.data),
            capitalSocial: q.capitalSocial,
            socios: q.socios,
            origem: q.origem,
            processo: q.processo && { href: enderecoDe("processo", { id: q.processo.id, number: q.processo.numero }), numero: q.processo.numero },
            registradoPor: q.registradoPor,
            mudancas: q.mudancas,
          }))}
          hoje={campoDaData(new Date())}
          podeGuardar={podeEditar}
          podeExcluir={podeEditar && podeExcluir(ctx)}
          temSocios={socios.length > 0}
        />
      </div>
    </PageContainer>
  );
}
