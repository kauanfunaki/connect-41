import { CalendarX2, FileText, Flag, HeartHandshake, IdCard, Search, Upload, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { LugarDaAcao } from "@/components/shared/AcaoNoAlto";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { ColaboradoresTable, type LinhaDaTabelaDeColaboradores } from "@/components/colaboradores/ColaboradoresTable";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/shared/FiltroDaEmpresa";
import { AvisoDaPessoaForaDaTela } from "@/components/dp2/AvisoDaPessoaForaDaTela";
import { AtestadosEFaltas } from "@/components/dp2/AtestadosEFaltas";
import { NovoColaboradorDoDp } from "@/components/dp2/NovoColaboradorDoDp";
import { resolvePersonActiveFilter, situacaoDaPessoa } from "@/lib/personActiveFilter";
import { LIMITE_DA_BUSCA, termoDaBusca } from "@/lib/colaboradores/busca";
import { buscarEmTodasAsEmpresas, lerResumoDaEmpresa, type LinhaDeColaborador } from "@/lib/colaboradores/consultas";
import { numerosDoResumo } from "@/lib/colaboradores/resumoDaEmpresa";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { pessoaPedidaForaDaTela } from "@/lib/dp/irParaODpServidor";
import { canWriteEntity } from "@/lib/auth/policy";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { hojeIso } from "@/lib/datas/calendario";
import { abrirTelaDeEmpresaDoDp2 } from "@/lib/dp2/tela";
import { colaboradoresDaEmpresa } from "@/lib/dp2/servidor";
import { colaboradoresAtivosDaEmpresa } from "@/lib/dp2/colaboradoresDaLista";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { formatCalendarDate } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import { definirAtivoPessoasEmMassa } from "../../pessoas/actions";
import { AbaColaboradores } from "./AbaColaboradores";
import { AbaOcorrencias } from "./AbaOcorrencias";
import { AbaDependentes } from "./AbaDependentes";
import { AbaDocumentos } from "./AbaDocumentos";
import { AbaImplantacao } from "./AbaImplantacao";
import { ContratoDoColaborador } from "./ContratoDoColaborador";
import { SimularCusto } from "./SimularCusto";
import { ABAS, abaDa, hrefDaTela, opcoesDeColaborador, type ChaveDaAba, type ParametrosDaTela, type TelaDaEmpresa } from "./comum";

/** A linha da busca em todas as empresas, como o Quadro de pessoal mostrava. */
function linhaDaBusca(p: LinhaDeColaborador): LinhaDaTabelaDeColaboradores {
  return {
    id: p.id,
    number: p.number,
    name: p.name,
    active: p.active,
    cpf: p.cpf,
    photoUrl: p.photoUrl,
    cargo: p.cargo?.name ?? null,
    situacao: p.employmentStatus,
    // Data de calendário (meia-noite UTC), como a ficha mostra.
    admissao: p.admissionDate ? formatCalendarDate(p.admissionDate) : null,
    empresa: p.currentCompany ? { id: p.currentCompany.id, number: p.currentCompany.number, nome: nomeExibicao(p.currentCompany) } : null,
  };
}

const ICONE_DA_ABA: Record<ChaveDaAba, React.ReactNode> = {
  colaboradores: <Users size={16} />,
  ocorrencias: <Flag size={16} />,
  atestados: <CalendarX2 size={16} />,
  dependentes: <HeartHandshake size={16} />,
  documentos: <FileText size={16} />,
  implantacao: <Upload size={16} />,
};

/**
 * DP › Colaboradores: o quadro da empresa em foco, quem tem contrato no DP (e
 * entra no cálculo) e quem não tem.
 *
 * A lista única do DP desde 07/12/2026 (MIG-1173, etapa 2 do DP único): o
 * Quadro de pessoal juntou-se a esta tela, com a busca em todas as empresas e o
 * resumo da empresa no alto.
 *
 * Desde 09/12/2026 (MEL-1280, página de opções do DP) a tela deixou de ser uma
 * pilha de 29 seções: são abas por endereço (`?aba=`, X8) — Colaboradores ·
 * Ocorrências · Atestados e faltas · Dependentes e benefícios · Documentos e
 * relatórios · Implantação —, cada uma num arquivo desta pasta. O contrato abre
 * numa janela com etapas (`?pessoa=`, K1); a admissão começa na ficha da pessoa
 * (K3); o "Simular custo" é do "Mais ações" (`?simular=1`, I1).
 */
export default async function ColaboradoresDoDp2({ searchParams }: { searchParams: Promise<ParametrosDaTela> }) {
  const params = await searchParams;
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_colaboradores", params.empresa);
  const busca = termoDaBusca(params.search);

  // A busca em todas as empresas (B1): o mesmo casco, com a coluna Empresa.
  // Sem empresa escolhida, a busca é sempre em todas.
  if (busca && (params.onde === "todas" || !tela.empresa)) {
    const { itens, temMais, ativos, inativos } = await buscarEmTodasAsEmpresas(tela.ctx, busca, resolvePersonActiveFilter(params.situacao));
    return (
      <PageContainer>
        <PageHeader title="Colaboradores" />
        <FiltroDaEmpresa foco={tela.foco} />
        <CascoDaTabela
          contagem={
            <>
              {contarItens(itens.length, "pessoa encontrada", "pessoas encontradas", temMais)}
              <span className="font-normal text-fg-muted"> em todas as empresas</span>
            </>
          }
          busca={<DebouncedSearchInput placeholder="Buscar em todas as empresas…" aria-label="Buscar colaborador em todas as empresas" className="w-72 max-w-full" />}
          filtros={
            <FiltrosDaTela
              naBarra
              situacao={situacaoDaPessoa({ ativos, inativos }, { rotulo: "Cadastro" })}
              campos={tela.empresa ? [{ chave: "onde", rotulo: "Buscar em", vazioLabel: "Nesta empresa", opcoes: [{ value: "todas", label: "Todas as empresas" }] }] : []}
            />
          }
          fora={
            temMais ? (
              <span className="text-helper text-fg-muted">
                · as {LIMITE_DA_BUSCA} primeiras; digite mais do nome ou o CPF
              </span>
            ) : undefined
          }
        >
          {itens.length === 0 ? (
            <EmptyState icon={<Search />} title="Ninguém encontrado" description="Confira o nome ou o CPF. A busca procura em todas as empresas." />
          ) : (
            <ColaboradoresTable linhas={itens.map(linhaDaBusca)} canCreate={tela.podeAgir} semFolha={tela.semFolha} mostrarEmpresa definirAtivoPessoasEmMassa={definirAtivoPessoasEmMassa} />
          )}
        </CascoDaTabela>
      </PageContainer>
    );
  }
  if (!tela.empresa) {
    return (
      <PageContainer>
        <PageHeader title="Colaboradores" />
        <FiltroDaEmpresa foco={tela.foco}>
          <DebouncedSearchInput placeholder="Buscar em todas as empresas…" aria-label="Buscar colaborador em todas as empresas" className="w-72 max-w-full" />
        </FiltroDaEmpresa>
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} porQue="O DP trabalha uma empresa por vez." /> : <EmptyState icon={<IdCard />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }
  const telaDaEmpresa = tela as TelaDaEmpresa;
  // O salário restrito (a regra e o porquê em src/lib/dp2/salarioRestrito.ts):
  // restrito, não vê o valor na lista, não abre o contrato nem as abas com
  // valores da folha — quem entra só pelo "Também em…" sem o "Ver salário" do
  // setor, e, na empresa do escritório, quem não tem a permissão de salário.
  const restrito = await salarioRestrito(tela.ctx, "dp2_colaboradores", tela.setores, tela.empresa.id);
  const escondeSalario = restrito !== null;
  const aba = abaDa(params.aba);
  // A aba Colaboradores pagina a lista no banco e só precisa dos ativos para os
  // seletores (18/12/2026, MEL-1480). As outras abas, o contrato aberto e o
  // Simular custo seguem com a empresa inteira (o histórico, a matrícula, os nomes).
  const precisaDaEmpresaInteira = aba !== "colaboradores" || !!params.pessoa || params.simular === "1";
  const [resumo, pessoas, doEscritorio] = await Promise.all([
    lerResumoDaEmpresa(tela.ctx, tela.empresa.id, new Date()),
    precisaDaEmpresaInteira ? colaboradoresDaEmpresa(tela.tenantId, tela.empresa.id) : colaboradoresAtivosDaEmpresa(tela.tenantId, tela.empresa.id),
    empresasDoEscritorio(tela.tenantId),
  ]);
  const aberta = params.pessoa ? pessoas.find((p) => p.id === params.pessoa) : undefined;
  // A pessoa do atalho que não está nesta empresa: a tela diz por quê (08/12/2026, BUG-1273).
  const foraDaTela = params.pessoa && !aberta ? await pessoaPedidaForaDaTela(tela.ctx, params.pessoa, "contrato", tela.empresa.id) : null;
  const hrefDaAba = (chave: ChaveDaAba) => hrefDaTela({ empresa: params.empresa }, { aba: chave === "colaboradores" ? null : chave });

  // O cabeçalho: a ação da tela e o "Mais ações" (X8, I1, I3, K3).
  const cabecalho = (
    <PageHeader
      title="Colaboradores"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <MenuDeMaisAcoes size="md" width={240}>
            {!escondeSalario && <ItemDoMenu href={hrefDaTela(params, { simular: "1" })}>Simular custo</ItemDoMenu>}
            {tela.podeAgir && !escondeSalario && <ItemDoMenu href={hrefDaTela({ empresa: params.empresa }, { categoria: "723", incluirSocio: "1" })}>Incluir sócio no pró-labore</ItemDoMenu>}
            <ItemDoMenu href={hrefDaAba("implantacao")}>Importar colaboradores</ItemDoMenu>
          </MenuDeMaisAcoes>
          {/* A ação da aba aberta (17/12/2026, MEL-1416): em Ocorrências, o
              "Registrar"; em Atestados e Dependentes, o deles. */}
          {tela.podeAgir && !["ocorrencias", "atestados", "dependentes"].includes(aba) && (
            <NovoColaboradorDoDp
              hrefDaPessoaNova={!canWriteEntity(tela.ctx) ? null : doEscritorio.includes(tela.empresa.id) ? "/pessoas/nova?tipo=interno" : "/pessoas/nova?tipo=cliente"}
              semContrato={opcoesDeColaborador(pessoas, (p) => !p.dp2Vinculo && p.active && !p.dismissalDate)}
              hrefDoContrato={hrefDaTela({ empresa: params.empresa }, {})}
            />
          )}
          <LugarDaAcao />
        </div>
      }
    />
  );

  return (
    <PageContainer>
      {cabecalho}
      <FiltroDaEmpresa foco={tela.foco} />
      {params.pessoa && <AvisoDaPessoaForaDaTela fora={foraDaTela} tela="contrato" personId={params.pessoa} />}
      {/* Só pelo "Também em…": consulta; as ações que mexem na folha são do DP (08/12/2026, BUG-1273). */}
      {tela.semFolha && (
        <Aviso tom="neutro" className="mb-4">
          {tela.semFolha}
        </Aviso>
      )}
      {/* O resumo da empresa, do Quadro de pessoal (etapa 2 do DP único). */}
      <FaixaDeTotais itens={numerosDoResumo(resumo)} rotulosInteiros />
      {/* Com o salário restrito, os valores da folha somem; o aviso diz por quê. */}
      {restrito !== null && (
        <Aviso tom="neutro" className="mt-4">
          <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]}
        </Aviso>
      )}
      <AbasDeLink className="mt-6 mb-4" ativa={aba} aria-label="Assuntos dos colaboradores" abas={ABAS.map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: hrefDaAba(a.chave), icone: ICONE_DA_ABA[a.chave] }))} />

      {aba === "colaboradores" && <AbaColaboradores tela={telaDaEmpresa} pessoas={pessoas} params={params} escondeSalario={escondeSalario} />}
      {aba === "ocorrencias" && <AbaOcorrencias tela={telaDaEmpresa} pessoas={pessoas} params={params} escondeSalario={escondeSalario} />}
      {aba === "atestados" && (
        // Atestados e faltas (08/12/2026, decisão do Kauan no DP único): o registro por dia que a Academia e o Meu dia leem.
        <AtestadosEFaltas
          tenantId={tela.tenantId}
          companyId={tela.empresa.id}
          podeAgir={tela.podeAgir}
          semFolha={tela.semFolha}
          // O CID dos atestados é dado de saúde (08/12/2026): só com a permissão de dados médicos.
          verCid={await canViewSensitiveField(tela.ctx, "DADOS_MEDICOS")}
          pessoas={opcoesDeColaborador(pessoas)}
          hoje={hojeIso()}
          de={params.ausDe}
          ate={params.ausAte}
          colaborador={params.colaborador}
          tipo={params.tipo}
        />
      )}
      {aba === "dependentes" && <AbaDependentes tela={telaDaEmpresa} pessoas={pessoas} params={params} escondeSalario={escondeSalario} />}
      {aba === "documentos" && <AbaDocumentos tela={telaDaEmpresa} pessoas={pessoas} params={params} restrito={restrito} />}
      {aba === "implantacao" && <AbaImplantacao tela={telaDaEmpresa} pessoas={pessoas} escondeSalario={escondeSalario} />}

      {aberta && <ContratoDoColaborador tela={telaDaEmpresa} aberta={aberta} pessoas={pessoas} params={params} restrito={restrito} />}
      {params.simular === "1" && !escondeSalario && <SimularCusto tela={telaDaEmpresa} pessoas={pessoas} params={params} />}
    </PageContainer>
  );
}
