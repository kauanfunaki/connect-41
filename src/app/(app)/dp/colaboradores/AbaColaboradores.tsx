// A aba Colaboradores de DP › Colaboradores (09/12/2026, MEL-1280, escolhas
// C2, C3, B1, I2, I3 e I4 da página de opções do DP): o casco da lista com a
// busca "nesta empresa" (e o "em todas as empresas" no painel), o Filtros com a
// situação em abas, contrato e categoria; a linha abre o contrato; o "⋯" leva
// a ficha, o atestado, a ocorrência, a transferência e os documentos; marcar as
// linhas abre a barra do lote.

import { Plus, Users } from "lucide-react";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { ListaDeColaboradores, type AcaoEmLote, type LinhaDoColaborador } from "@/components/dp2/ListaDeColaboradores";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { nomeDaCategoria, CATEGORIAS_DE_SOCIO } from "@/components/dp2/regrasDoContrato";
import { getPrisma } from "@/lib/prisma";
import { formatCalendarDate } from "@/lib/format";
import { brl } from "@/lib/dp2/tela";
import { horasDoHorario } from "@/lib/dp2/horarios";
import { nomeExibicao } from "@/lib/companyName";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { enderecoDe } from "@/lib/enderecoCurto";
import { resolvePersonActiveFilter, situacaoDaPessoa } from "@/lib/personActiveFilter";
import { SITUACAO_DO_VINCULO } from "@/lib/colaboradores/situacao";
import { TETO_DO_ARQUIVO_DO_ATESTADO_MB } from "@/lib/dp2/ausencias";
import { registrarAusenciaAction } from "@/app/(app)/dp/acoes/ausencias";
import {
  alterarEmLoteAction,
  aplicarNiveisAction,
  incluirSocioNoProLaboreAction,
  reajusteColetivoAction,
  reajusteDaHoraAulaAction,
  transferirColaboradorAction,
} from "@/app/(app)/dp/actions";
import { CaixaDoS2206, CampoDeDataObrigatoria, Grade } from "./campos";
import { ativoComContrato, hrefDaTela, opcoesDeColaborador, type ParametrosDaTela, type PessoaDoDp, type TelaDaEmpresa } from "./comum";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export async function AbaColaboradores({ tela, pessoas, params, escondeSalario }: { tela: TelaDaEmpresa; pessoas: PessoaDoDp[]; params: ParametrosDaTela; escondeSalario: boolean }) {
  const prisma = getPrisma();
  const empresaId = tela.empresa.id;
  const [cadastro, horarios, centros, sociosDaEmpresa, daEmpresa] = await Promise.all([
    prisma.person.findMany({ where: { tenantId: tela.tenantId, id: { in: pessoas.map((p) => p.id) } }, select: { id: true, employmentStatus: true, cargo: { select: { name: true } } } }),
    prisma.dp2Horario.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, orderBy: { nome: "asc" } }),
    prisma.costCenter.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId, active: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    prisma.companyPartner.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId, exitDate: null }, select: { id: true, name: true, document: true, qualification: true }, orderBy: { name: "asc" } }),
    prisma.company.findFirst({ where: { id: empresaId, tenantId: tela.tenantId }, select: { parentCompanyId: true } }),
  ]);
  const doCadastro = new Map(cadastro.map((c) => [c.id, c]));

  // Os recortes (C2): a situação em abas, o contrato e a categoria, e a busca nesta empresa.
  const filtroDaSituacao = resolvePersonActiveFilter(params.situacao);
  const ativa = (p: PessoaDoDp) => p.active && !p.dismissalDate;
  const termo = semAcento((params.search ?? "").trim());
  const digitos = (params.search ?? "").replace(/\D/g, "");
  const casaComABusca = (p: PessoaDoDp) => !termo || semAcento(p.name).includes(termo) || (digitos.length >= 3 && (p.cpf ?? "").replace(/\D/g, "").includes(digitos));
  const casaComContrato = (p: PessoaDoDp) => (params.contrato === "com" ? !!p.dp2Vinculo : params.contrato === "sem" ? !p.dp2Vinculo : true);
  const casaComCategoria = (p: PessoaDoDp) => !params.categoria || p.dp2Vinculo?.categoria === params.categoria;
  const antesDaSituacao = pessoas.filter((p) => casaComABusca(p) && casaComContrato(p) && casaComCategoria(p));
  const ativos = antesDaSituacao.filter(ativa).length;
  const visiveis = antesDaSituacao.filter((p) => (filtroDaSituacao.kind === "ativos" ? ativa(p) : filtroDaSituacao.kind === "inativos" ? !ativa(p) : true));
  const categoriasNaEmpresa = [...new Set(pessoas.map((p) => p.dp2Vinculo?.categoria).filter((c): c is string => !!c))].sort();
  const naBase = (p: PessoaDoDp) => casaComABusca(p) && (filtroDaSituacao.kind === "ativos" ? ativa(p) : filtroDaSituacao.kind === "inativos" ? !ativa(p) : true);

  const linhas: LinhaDoColaborador[] = visiveis.map((p) => {
    const v = p.dp2Vinculo;
    const c = doCadastro.get(p.id);
    const status = c ? SITUACAO_DO_VINCULO[c.employmentStatus] : null;
    // Selo só no que pede atenção (X20): sem contrato, desligado, afastado, em férias; "Ativo" em texto.
    const situacao: LinhaDoColaborador["situacao"] = !v
      ? { texto: "Sem contrato", tom: "atencao" }
      : p.dismissalDate
        ? { texto: `Desligado em ${formatCalendarDate(p.dismissalDate)}`, tom: "neutro" }
        : !p.active
          ? { texto: "Inativo", tom: "neutro" }
          : status && c?.employmentStatus !== "ATIVO"
            ? { texto: status.rotulo, tom: status.tom }
            : { texto: "Ativo", tom: null };
    return {
      id: p.id,
      nome: p.name,
      cargo: c?.cargo?.name ?? null,
      categoria: v ? nomeDaCategoria(v.categoria) : "—",
      admissao: p.admissionDate ? formatCalendarDate(p.admissionDate) : null,
      salario: !v ? null : escondeSalario ? "Restrito" : `${brl(Number(v.salarioBase))}${v.tipoSalario === "HORISTA" ? "/h" : v.tipoSalario === "HORA_AULA" ? "/aula" : ""}`,
      situacao,
      temContrato: !!v,
      ativo: ativoComContrato(p),
      professor: v?.tipoSalario === "HORA_AULA",
      comNivel: !!v?.nivelId,
      hrefDoContrato: hrefDaTela(params, { pessoa: p.id }),
      hrefDaFicha: enderecoDe("pessoa", p),
      hrefDaOcorrencia: hrefDaTela({ empresa: params.empresa }, { aba: "ocorrencias", registrar: "ADVERTENCIA", colaborador: p.id }),
      hrefDosDocumentos: hrefDaTela({ empresa: params.empresa }, { aba: "documentos", colaborador: p.id }),
    };
  });

  // As mudanças em lote (I2): as ações que existiam nas seções Reajuste, Alterar
  // em lote, Professores e Níveis, agora sobre as linhas marcadas.
  const acoesEmLote: AcaoEmLote[] = [];
  const empresaOculta = <input type="hidden" name="companyId" value={empresaId} />;
  if (tela.podeAgir) {
    if (!escondeSalario)
      acoesEmLote.push({
        chave: "reajuste",
        rotulo: "Reajustar salário…",
        titulo: "Reajustar salário",
        apoio: "O percentual e, se houver, o piso; só os empregados (CLT) ativos mudam. Cada mudança fica no histórico salarial.",
        acao: reajusteColetivoAction,
        rotuloDoBotao: "Aplicar o reajuste",
        confirmar: { titulo: "Aplicar o reajuste?", texto: "O salário dos marcados muda a partir da data e entra no histórico; com a opção marcada, o S-2206 de cada um fica pronto em DP › eSocial.", rotulo: "Aplicar" },
        campos: (
          <div className="flex flex-col gap-4">
            {empresaOculta}
            <Grade>
              <CampoForm label="Percentual" htmlFor="lote-percentual">
                <CampoComMascara id="lote-percentual" name="percentual" mascara="percentual" maxDigitos={3} placeholder="0,00" />
              </CampoForm>
              <CampoForm label="Piso da categoria" htmlFor="lote-piso" dica="Quem fica abaixo sobe para o piso. Horista: o piso mensal ÷ horas.">
                <CampoComMascara id="lote-piso" name="piso" mascara="dinheiro" placeholder="0,00" />
              </CampoForm>
              <CampoDeDataObrigatoria id="lote-reaj-data" rotulo="Vale a partir de" />
              <CampoForm label="Motivo" htmlFor="lote-reaj-motivo">
                <Input id="lote-reaj-motivo" name="motivo" maxLength={120} placeholder="Convenção coletiva 2027" />
              </CampoForm>
            </Grade>
            <CaixaDoS2206 id="lote-reaj-s2206" />
          </div>
        ),
      });
    if (horarios.length > 0)
      acoesEmLote.push({
        chave: "horario",
        rotulo: "Trocar horário…",
        titulo: "Trocar o horário de trabalho",
        apoio: "As horas por mês e a jornada do eSocial saem do horário.",
        acao: alterarEmLoteAction,
        rotuloDoBotao: "Trocar o horário",
        confirmar: { titulo: "Trocar o horário dos marcados?", texto: "Recalcule as competências abertas depois; a mudança que vai ao eSocial pede o S-2206.", rotulo: "Trocar" },
        campos: (
          <>
            {empresaOculta}
            <CampoForm label="Horário" htmlFor="lote-horario" required>
              <Select id="lote-horario" name="alteracao" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {horarios.map((h) => (
                  <option key={h.id} value={`HORARIO:${h.id}`}>
                    {h.nome} · {horasDoHorario(h).mensais} h/mês
                  </option>
                ))}
              </Select>
            </CampoForm>
          </>
        ),
      });
    acoesEmLote.push({
      chave: "centro",
      rotulo: "Trocar centro de custo…",
      titulo: "Trocar o centro de custo",
      acao: alterarEmLoteAction,
      rotuloDoBotao: "Trocar o centro de custo",
      campos: (
        <>
          {empresaOculta}
          <CampoForm label="Centro de custo" htmlFor="lote-centro" required helper={centros.length === 0 ? "Cadastre no BPO os centros de custo da empresa." : undefined}>
            <Select id="lote-centro" name="alteracao" defaultValue="CENTRO:">
              <option value="CENTRO:">Sem centro de custo</option>
              {centros.map((c) => (
                <option key={c.id} value={`CENTRO:${c.id}`}>
                  {c.code ? `${c.code} · ${c.name}` : c.name}
                </option>
              ))}
            </Select>
          </CampoForm>
        </>
      ),
    });
    acoesEmLote.push({
      chave: "vale",
      rotulo: "Vale-transporte…",
      titulo: "Vale-transporte",
      acao: alterarEmLoteAction,
      rotuloDoBotao: "Aplicar",
      campos: (
        <>
          {empresaOculta}
          <RadioGroup
            name="alteracao"
            legenda="Vale-transporte"
            variante="linha"
            valorInicial="VALE_TRANSPORTE:sim"
            opcoes={[
              { valor: "VALE_TRANSPORTE:sim", rotulo: "Com vale-transporte (desconta 6%)" },
              { valor: "VALE_TRANSPORTE:nao", rotulo: "Sem vale-transporte" },
            ]}
          />
        </>
      ),
    });
    acoesEmLote.push({
      chave: "sindical",
      rotulo: "Contribuição sindical…",
      titulo: "Contribuição sindical",
      acao: alterarEmLoteAction,
      rotuloDoBotao: "Aplicar",
      campos: (
        <>
          {empresaOculta}
          <RadioGroup
            name="alteracao"
            legenda="Autorização do desconto"
            variante="linha"
            valorInicial="CONTRIBUICAO_SINDICAL:sim"
            opcoes={[
              { valor: "CONTRIBUICAO_SINDICAL:sim", rotulo: "Autorizou a contribuição" },
              { valor: "CONTRIBUICAO_SINDICAL:nao", rotulo: "Não autorizou" },
            ]}
          />
        </>
      ),
    });
    if (!escondeSalario && pessoas.some((p) => p.dp2Vinculo?.nivelId && ativoComContrato(p)))
      acoesEmLote.push({
        chave: "nivel",
        rotulo: "Aplicar nível…",
        titulo: "Aplicar o nível salarial",
        apoio: "Leva o salário de cada marcado com nível para a faixa do tempo de casa na data: grava no histórico salarial.",
        acao: aplicarNiveisAction,
        rotuloDoBotao: "Aplicar o nível",
        so: "nivel",
        confirmar: { titulo: "Aplicar os níveis?", texto: "Quem alcançou outra faixa pelo tempo de casa muda de salário a partir da data.", rotulo: "Aplicar" },
        campos: (
          <div className="flex flex-col gap-4">
            {empresaOculta}
            <CampoDeDataObrigatoria id="lote-nivel-data" rotulo="Vale a partir de" />
            <CaixaDoS2206 id="lote-nivel-s2206" />
          </div>
        ),
      });
    if (!escondeSalario && pessoas.some((p) => p.dp2Vinculo?.tipoSalario === "HORA_AULA" && ativoComContrato(p)))
      acoesEmLote.push({
        chave: "hora-aula",
        rotulo: "Alterar hora-aula…",
        titulo: "Alterar o valor da hora-aula",
        apoio: "Só os professores marcados. Um só é a alteração individual.",
        acao: reajusteDaHoraAulaAction,
        rotuloDoBotao: "Alterar a hora-aula",
        so: "professor",
        confirmar: { titulo: "Alterar o valor da hora-aula?", texto: "O valor da aula dos professores marcados muda a partir da data e entra no histórico salarial.", rotulo: "Alterar" },
        campos: (
          <div className="flex flex-col gap-4">
            {empresaOculta}
            <Grade>
              <CampoForm label="Percentual" htmlFor="lote-ha-percentual" dica="Ou o valor novo ao lado (um dos dois).">
                <CampoComMascara id="lote-ha-percentual" name="percentual" mascara="percentual" maxDigitos={3} placeholder="0,00" />
              </CampoForm>
              <CampoForm label="Valor novo da hora-aula" htmlFor="lote-ha-valor">
                <CampoComMascara id="lote-ha-valor" name="novoValor" mascara="dinheiro" placeholder="0,00" />
              </CampoForm>
              <CampoDeDataObrigatoria id="lote-ha-data" rotulo="Vale a partir de" />
              <CampoForm label="Motivo" htmlFor="lote-ha-motivo">
                <Input id="lote-ha-motivo" name="motivo" maxLength={120} placeholder="Convenção dos professores 2027" />
              </CampoForm>
            </Grade>
            <CaixaDoS2206 id="lote-ha-s2206" />
          </div>
        ),
      });
  }

  // A transferência entre empresas (I4): só o grupo da empresa (matriz e filiais).
  const matriz = daEmpresa?.parentCompanyId ?? empresaId;
  const outrasEmpresas = tela.podeAgir
    ? await prisma.company.findMany({
        where: { tenantId: tela.tenantId, id: { not: empresaId }, status: "ACTIVE", OR: [{ id: matriz }, { parentCompanyId: matriz }] },
        select: { id: true, name: true, tradeName: true, displayName: true, logoUrl: true, cnpj: true, parentCompanyId: true },
        orderBy: { name: "asc" },
      })
    : [];
  const transferencia =
    tela.podeAgir && outrasEmpresas.length > 0
      ? {
          acao: transferirColaboradorAction,
          campos: (
            <div className="flex flex-col gap-4">
              {empresaOculta}
              <CampoForm label="Para a empresa" htmlFor="tr-para" required>
                <CampoDeEmpresa id="tr-para" name="paraCompanyId" opcoes={opcoesDeEmpresa(outrasEmpresas.map((c) => ({ ...c, nome: nomeExibicao(c) })))} lembrarRecentes={false} required />
              </CampoForm>
              <Grade>
                <CampoDeDataObrigatoria id="tr-data" rotulo="Data da transferência" />
                <CampoForm label="Motivo" htmlFor="tr-motivo">
                  <Input id="tr-motivo" name="motivo" maxLength={200} placeholder="Transferência entre empresas do grupo" />
                </CampoForm>
              </Grade>
            </div>
          ),
        }
      : null;

  // Sócios no pró-labore (I3): pelo filtro "Categoria: Sócio", com a janela.
  const comProLabore = new Set(pessoas.map((p) => p.dp2Vinculo?.socioId).filter(Boolean));
  const sociosSemProLabore = sociosDaEmpresa.filter((s) => !comProLabore.has(s.id));
  const semCpf = new Set(sociosSemProLabore.filter((s) => (s.document ?? "").replace(/\D/g, "").length !== 11).map((s) => s.id));
  const verSocio = (params.categoria && CATEGORIAS_DE_SOCIO.includes(params.categoria)) || params.incluirSocio === "1";
  const incluirSocio =
    tela.podeAgir && !escondeSalario && verSocio && sociosSemProLabore.length > 0 ? (
      <JanelaDeAcaoDoDp2
        acao={incluirSocioNoProLaboreAction}
        titulo="Incluir sócio no pró-labore"
        apoio="O sócio do Societário vira contrato de contribuinte individual (categoria 723): INSS de 11% até o teto, IRRF, 20% de INSS da empresa e o S-2300."
        rotulo="Incluir no pró-labore"
        botao={{ rotulo: "Incluir sócio no pró-labore", variante: "secondary", tamanho: "sm", icone: <Plus size={14} aria-hidden="true" /> }}
        abertaDeInicio={params.incluirSocio === "1"}
      >
        <div className="flex flex-col gap-4">
          <CampoForm label="Sócio" htmlFor="pl-socio" required>
            <EscolhaComBusca
              id="pl-socio"
              name="socioId"
              required
              placeholder="Digite o nome…"
              indisponiveis={semCpf}
              opcoes={sociosSemProLabore.map((s) => ({ value: s.id, label: s.name, descricao: semCpf.has(s.id) ? "Sem o CPF completo no Societário" : (s.qualification ?? undefined) }))}
            />
          </CampoForm>
          <Grade>
            <CampoForm label="Pró-labore" htmlFor="pl-valor" required>
              <CampoComMascara id="pl-valor" name="valor" mascara="dinheiro" required />
            </CampoForm>
            <CampoDeDataObrigatoria id="pl-inicio" rotulo="Início" name="inicio" />
          </Grade>
        </div>
      </JanelaDeAcaoDoDp2>
    ) : null;

  const comContrato = pessoas.filter((p) => p.dp2Vinculo).length;
  return (
    <CascoDaTabela
      contagem={contarItens(visiveis.length, "colaborador", "colaboradores")}
      busca={<DebouncedSearchInput key={empresaId} placeholder="Buscar nesta empresa…" aria-label="Buscar colaborador nesta empresa" className="w-72 max-w-full" />}
      filtros={
        <FiltrosDaTela
          naBarra
          situacao={situacaoDaPessoa({ ativos, inativos: antesDaSituacao.length - ativos })}
          campos={[
            {
              chave: "onde",
              rotulo: "Buscar em",
              vazioLabel: "Nesta empresa",
              opcoes: [{ value: "todas", label: "Todas as empresas" }],
            },
            {
              chave: "contrato",
              rotulo: "Contrato",
              vazioLabel: "Com e sem",
              opcoes: [
                { value: "com", label: "Com contrato", n: pessoas.filter((p) => naBase(p) && p.dp2Vinculo).length },
                { value: "sem", label: "Sem contrato (fora do cálculo)", n: pessoas.filter((p) => naBase(p) && !p.dp2Vinculo).length },
              ],
            },
            {
              chave: "categoria",
              rotulo: "Categoria",
              vazioLabel: "Todas",
              opcoes: [...new Set([...categoriasNaEmpresa, ...(sociosDaEmpresa.length ? CATEGORIAS_DE_SOCIO : [])])].map((c) => ({
                value: c,
                label: nomeDaCategoria(c),
                n: pessoas.filter((p) => naBase(p) && p.dp2Vinculo?.categoria === c).length,
              })),
            },
          ]}
        />
      }
      acoes={incluirSocio}
      fora={
        comContrato < pessoas.length ? (
          <span className="text-helper text-fg-muted">
            · {pessoas.length - comContrato} sem contrato
          </span>
        ) : undefined
      }
    >
      {visiveis.length === 0 ? (
        pessoas.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title="Nenhum colaborador nesta empresa"
            description="Para trazer o quadro de um cliente novo, use a aba Implantação: planilha, eSocial ou o saldo inicial."
            action={
              <Button href={hrefDaTela({ empresa: params.empresa }, { aba: "implantacao" })} variant="secondary" size="sm">
                Ir para a Implantação
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<Users />} title="Ninguém neste recorte" description="Tire um filtro ou confira o nome." />
        )
      ) : (
        <ListaDeColaboradores
          linhas={linhas}
          podeAgir={tela.podeAgir}
          acoesEmLote={acoesEmLote}
          atestado={
            tela.podeAgir || tela.semFolha
              ? { acao: registrarAusenciaAction, companyId: empresaId, pessoas: opcoesDeColaborador(pessoas), tetoDoArquivoMb: TETO_DO_ARQUIVO_DO_ATESTADO_MB, bloqueado: tela.podeAgir ? null : tela.semFolha }
              : null
          }
          transferencia={transferencia}
        />
      )}
    </CascoDaTabela>
  );
}

