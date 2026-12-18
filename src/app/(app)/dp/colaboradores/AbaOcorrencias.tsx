// A aba Ocorrências de DP › Colaboradores (09/12/2026, MEL-1280, escolhas O1,
// O2, D2 e I4 da página de opções do DP): uma lista só para "um fato do
// colaborador" — advertência, suspensão, licença-prêmio, aposentadoria, recesso
// de estágio, convocação de intermitente, entrega de EPI, cessão, transferência
// e resilição de professor —, com o Tipo no Filtros e o "+ Registrar ▾" com a
// janela de cada tipo. Eram cinco seções com cinco desenhos (e mais EPI,
// Cessão, Transferir e Professores). Os saldos (licença-prêmio, recesso, aulas)
// ficam num "Saldos" fechado no topo. O S-2230 da licença-prêmio e da
// aposentadoria por incapacidade é gerado sempre (O2 = B): a caixa saiu.

import Link from "next/link";
import { Flag } from "lucide-react";
import { AcaoNoAlto } from "@/components/shared/AcaoNoAlto";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Button } from "@/components/ui/Button";
import { MenuDeRegistro, type TipoDeRegistro } from "@/components/dp2/MenuDeRegistro";
import { MenuDeAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MenuDeAcoesDaLinha";
import { getPrisma } from "@/lib/prisma";
import { formatCalendarDate } from "@/lib/format";
import { brl } from "@/lib/dp2/tela";
import { nomeExibicao } from "@/lib/companyName";
import { situacaoDoCa } from "@/lib/dp2/sst";
import { NOME_DA_ALOCACAO, rotuloDoTomador, type TipoDeAlocacao } from "@/lib/dp2/alocacao";
import { NOME_DA_SITUACAO, pagamentoDaConvocacao, prazoDaResposta, type SituacaoDaConvocacao } from "@/lib/dp2/intermitente";
import { recessoDoEstagio } from "@/lib/dp2/estagio";
import { salarioDoProfessor } from "@/lib/dp2/mensal";
import { verbasGravadas } from "@/lib/dp2/professor";
import { NOME_DO_USO, saldoDaLicencaPremio, TIPOS_DE_APOSENTADORIA, type TipoDeUsoDaLicenca } from "@/lib/dp2/licencaPremio";
import { regraDaLicencaPremio } from "@/lib/dp2/licencaPremioServidor";
import { hojeIso } from "@/lib/datas/calendario";
import {
  excluirAlocacaoAction,
  excluirConvocacaoAction,
  excluirEntregaDeEpiAction,
  excluirOcorrenciaAction,
  excluirResilicaoAction,
  gerarEventoDaTransferenciaAction,
  registrarAlocacaoAction,
  registrarAposentadoriaAction,
  registrarConvocacaoAction,
  registrarEntregaDeEpiAction,
  registrarLicencaPremioAction,
  registrarOcorrenciaAction,
  registrarRecessoAction,
  registrarResilicaoAction,
  responderConvocacaoAction,
} from "@/app/(app)/dp/actions";
import { CampoDeColaborador, CampoDeDataObrigatoria, Grade } from "./campos";
import { ativoComContrato, hrefDaTela, type ParametrosDaTela, type PessoaDoDp, type TelaDaEmpresa } from "./comum";
import { Pagination } from "@/components/shared/Pagination";
import { paginaDaUrl } from "@/lib/dp2/colaboradoresDaLista";

/** Linhas por página na tabela de ocorrências (18/12/2026, MEL-1480). */
const OCORRENCIAS_POR_PAGINA = 50;
import { CampoComMascara } from "@/components/ui/CampoComMascara";

const TIPOS: Record<string, string> = {
  ADVERTENCIA: "Advertência",
  SUSPENSAO: "Suspensão",
  LICENCA: "Licença-prêmio",
  APOSENTADORIA: "Aposentadoria",
  RECESSO: "Recesso de estágio",
  CONVOCACAO: "Convocação",
  EPI: "Entrega de EPI",
  CESSAO: "Cessão ou temporário",
  TRANSFERENCIA: "Transferência",
  RESILICAO: "Resilição (professor)",
};

const SITUACAO_DO_EVENTO: Record<string, string> = {
  PENDENCIA: "com pendência",
  PRONTO: "pronto",
  ENVIADO: "enviado",
  ACEITO: "aceito",
  REJEITADO: "rejeitado",
  RETIFICADO: "retificado",
  EXCLUIDO: "excluído",
  REABERTO: "reaberto",
};

type Linha = { id: string; personId: string; nome: string; tipo: string; rotulo: string; tom: TomDoSelo; data: Date; dias: string | null; detalhe: React.ReactNode; itens: ItemDaLinha[] };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const dataBr = (s: string) => s.split("-").reverse().join("/");

export async function AbaOcorrencias({ tela, pessoas, params, escondeSalario }: { tela: TelaDaEmpresa; pessoas: PessoaDoDp[]; params: ParametrosDaTela; escondeSalario: boolean }) {
  const prisma = getPrisma();
  const empresaId = tela.empresa.id;
  const where = { tenantId: tela.tenantId, companyId: empresaId };
  const [ocorrencias, convocacoes, entregas, epis, alocacoes, transferencias, resilicoes, regra] = await Promise.all([
    prisma.dp2Ocorrencia.findMany({ where, orderBy: [{ data: "desc" }, { createdAt: "desc" }], take: 300 }),
    escondeSalario
      ? Promise.resolve([])
      : prisma.dp2Convocacao.findMany({ where, include: { person: { select: { name: true, dp2Vinculo: { select: { salarioBase: true } } } } }, orderBy: [{ inicio: "desc" }], take: 60 }),
    prisma.dp2EntregaDeEpi.findMany({ where, include: { person: { select: { name: true } }, epi: { select: { nome: true, ca: true } } }, orderBy: [{ data: "desc" }, { createdAt: "desc" }], take: 60 }),
    prisma.dp2Epi.findMany({ where, orderBy: { nome: "asc" } }),
    prisma.dp2Alocacao.findMany({ where, include: { person: { select: { name: true } } }, orderBy: [{ inicio: "desc" }], take: 60 }),
    prisma.dp2Transferencia.findMany({
      where: { tenantId: tela.tenantId, OR: [{ companyId: empresaId }, { deCompanyId: empresaId }] },
      include: { person: { select: { name: true } } },
      orderBy: { data: "desc" },
      take: 30,
    }),
    escondeSalario
      ? Promise.resolve([])
      : prisma.dp2ResilicaoProfessor.findMany({ where, include: { person: { select: { name: true } } }, orderBy: [{ data: "desc" }, { createdAt: "desc" }], take: 50 }),
    regraDaLicencaPremio(tela.tenantId, empresaId),
  ]);
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.name]));
  const hoje = hojeIso();

  // Os nomes das empresas e os eventos do eSocial das transferências (S-2299 da origem e S-2200 da sucessão).
  const idsDeEmpresas = [...new Set(transferencias.flatMap((t) => [t.companyId, t.deCompanyId]))];
  const [empresas, eventos] = transferencias.length
    ? await Promise.all([
        prisma.company.findMany({ where: { tenantId: tela.tenantId, id: { in: idsDeEmpresas } }, select: { id: true, name: true, tradeName: true, displayName: true } }),
        prisma.dp2EventoEsocial.findMany({
          where: { tenantId: tela.tenantId, personId: { in: transferencias.map((t) => t.personId) }, tipo: { in: ["S-2299", "S-2200"] }, OR: [{ referencia: { contains: "transferência" } }, { referencia: { contains: "sucessão" } }] },
          select: { personId: true, tipo: true, companyId: true, situacao: true },
          orderBy: { createdAt: "desc" },
        }),
      ])
    : [[], []];
  const nomeDaEmpresa = new Map(empresas.map((c) => [c.id, nomeExibicao(c)]));
  const situacaoDoEvento = (personId: string, tipo: string, companyId: string) => eventos.find((e) => e.personId === personId && e.tipo === tipo && e.companyId === companyId)?.situacao ?? null;

  const excluir = (acao: ItemDaLinha & { tipo: "acao" }) => acao;
  const linhas: Linha[] = [];
  for (const o of ocorrencias) {
    const nome = nomeDe.get(o.personId) ?? "Fora desta empresa";
    const apagar = (texto: string): ItemDaLinha[] =>
      tela.podeAgir ? [excluir({ tipo: "acao", rotulo: "Excluir", perigo: true, acao: excluirOcorrenciaAction, campos: { ocorrenciaId: o.id }, confirmar: { titulo: "Excluir o registro?", texto, rotulo: "Excluir" } })] : [];
    if (o.tipo === "ADVERTENCIA" || o.tipo === "SUSPENSAO") {
      linhas.push({
        id: o.id, personId: o.personId,
        nome,
        tipo: o.tipo,
        rotulo: o.tipo === "SUSPENSAO" ? "Suspensão" : "Advertência",
        tom: o.tipo === "SUSPENSAO" ? "perigo" : "atencao",
        data: o.data,
        dias: o.tipo === "SUSPENSAO" ? String(o.dias) : null,
        detalhe: o.motivo,
        itens: [{ tipo: "link", rotulo: "Documento para assinar (PDF)", href: `/api/dp2/ocorrencias/${o.id}`, download: true }, ...apagar("Sai da ficha do colaborador. Se era suspensão de um mês já calculado, calcule a folha de novo.")],
      });
    } else if (o.tipo === "LICENCA_PREMIO_GOZO" || o.tipo === "LICENCA_PREMIO_PAGA") {
      linhas.push({
        id: o.id, personId: o.personId,
        nome,
        tipo: "LICENCA",
        rotulo: `Licença-prêmio: ${(NOME_DO_USO[o.tipo as TipoDeUsoDaLicenca] ?? o.tipo).toLowerCase()}`,
        tom: "neutro",
        data: o.data,
        dias: String(o.dias),
        detalhe: o.motivo || "—",
        itens: apagar("Os dias voltam para o saldo. O S-2230 gerado e a folha já calculada não mudam sozinhos: confira o eSocial e calcule a folha de novo."),
      });
    } else if (o.tipo === "APOSENTADORIA") {
      linhas.push({
        id: o.id, personId: o.personId,
        nome,
        tipo: "APOSENTADORIA",
        rotulo: `Aposentadoria: ${(TIPOS_DE_APOSENTADORIA[o.detalhe ?? ""] ?? o.detalhe ?? "").toLowerCase()}`,
        tom: o.detalhe === "INCAPACIDADE" ? "atencao" : "neutro",
        data: o.data,
        dias: null,
        detalhe: o.beneficio ? `Benefício ${o.beneficio}` : "—",
        itens: apagar("O registro sai da ficha. O S-2230 gerado não muda sozinho: confira o eSocial."),
      });
    } else if (o.tipo === "RECESSO_ESTAGIO") {
      linhas.push({ id: o.id, personId: o.personId, nome, tipo: "RECESSO", rotulo: "Recesso de estágio", tom: "neutro", data: o.data, dias: String(o.dias), detalhe: o.motivo || "—", itens: apagar("Os dias voltam para o saldo do estagiário.") });
    }
  }
  for (const c of convocacoes) {
    const pg = pagamentoDaConvocacao(Number(c.person.dp2Vinculo?.salarioBase ?? 0), { inicio: iso(c.inicio), fim: iso(c.fim), horas: Number(c.horas) });
    const situacao = c.situacao as SituacaoDaConvocacao;
    const prazo = prazoDaResposta(iso(c.convocadaEm));
    const semResposta = situacao === "AGUARDANDO" && hoje > prazo;
    const itens: ItemDaLinha[] = [];
    if (tela.podeAgir) {
      if (situacao !== "ACEITA") itens.push({ tipo: "acao", rotulo: "Aceita", acao: responderConvocacaoAction, campos: { convocacaoId: c.id, resposta: "ACEITA", ...(semResposta ? { foraDoPrazo: "on" } : {}) } });
      if (situacao !== "RECUSADA") itens.push({ tipo: "acao", rotulo: "Recusada", acao: responderConvocacaoAction, campos: { convocacaoId: c.id, resposta: "RECUSADA" } });
      itens.push({ tipo: "acao", rotulo: "Excluir", perigo: true, acao: excluirConvocacaoAction, campos: { convocacaoId: c.id }, confirmar: { titulo: "Excluir a convocação?", texto: `A convocação de ${c.person.name} sai da lista e da folha.`, rotulo: "Excluir" } });
    }
    linhas.push({
      id: c.id,
      personId: c.personId,
      nome: c.person.name,
      tipo: "CONVOCACAO",
      rotulo: semResposta ? "Convocação sem resposta (recusa)" : `Convocação ${(NOME_DA_SITUACAO[situacao] ?? c.situacao).toLowerCase()}`,
      tom: situacao === "ACEITA" ? "sucesso" : situacao === "RECUSADA" ? "neutro" : semResposta ? "perigo" : "atencao",
      data: c.inicio,
      dias: null,
      detalhe: `${formatCalendarDate(c.inicio)} a ${formatCalendarDate(c.fim)} · ${String(Number(c.horas)).replace(".", ",")} h · ${brl(pg.remuneracao + pg.dsr)} + férias ${brl(pg.ferias + pg.terco)} + 13º ${brl(pg.decimo)}${
        situacao === "AGUARDANDO" && !semResposta ? ` · responde até ${dataBr(prazo)}` : ""
      }${c.descricao ? ` · ${c.descricao}` : ""}`,
      itens,
    });
  }
  for (const en of entregas) {
    linhas.push({
      id: en.id,
      personId: en.personId,
      nome: en.person.name,
      tipo: "EPI",
      rotulo: "Entrega de EPI",
      tom: "neutro",
      data: en.data,
      dias: null,
      detalhe: `${en.epi.nome} · CA ${en.epi.ca} · ${en.quantidade} un.`,
      itens: [
        { tipo: "link", rotulo: "Ficha de EPI (PDF)", href: `/api/dp2/epi/${en.personId}`, download: true },
        ...(tela.podeAgir
          ? [excluir({ tipo: "acao", rotulo: "Excluir", perigo: true, acao: excluirEntregaDeEpiAction, campos: { entregaId: en.id }, confirmar: { titulo: "Excluir a entrega?", texto: "Ela sai da ficha de EPI do colaborador.", rotulo: "Excluir" } })]
          : []),
      ],
    });
  }
  for (const al of alocacoes) {
    linhas.push({
      id: al.id,
      personId: al.personId,
      nome: al.person.name,
      tipo: "CESSAO",
      rotulo: NOME_DA_ALOCACAO[al.tipo as TipoDeAlocacao] ?? al.tipo,
      tom: "neutro",
      data: al.inicio,
      dias: null,
      detalhe: `${rotuloDoTomador(al)} · até ${al.fim ? formatCalendarDate(al.fim) : "hoje"}`,
      itens: tela.podeAgir
        ? [excluir({ tipo: "acao", rotulo: "Excluir", perigo: true, acao: excluirAlocacaoAction, campos: { alocacaoId: al.id }, confirmar: { titulo: "Excluir a alocação?", texto: "O colaborador deixa de aparecer nesse tomador na folha por tomador.", rotulo: "Excluir" } })]
        : [],
    });
  }
  for (const t of transferencias) {
    const s2299 = situacaoDoEvento(t.personId, "S-2299", t.deCompanyId);
    const s2200 = situacaoDoEvento(t.personId, "S-2200", t.companyId);
    const saiu = t.deCompanyId === empresaId;
    linhas.push({
      id: t.id,
      personId: t.personId,
      nome: t.person.name,
      tipo: "TRANSFERENCIA",
      rotulo: saiu ? "Transferência: saiu" : "Transferência: chegou",
      tom: "marca",
      data: t.data,
      dias: null,
      detalhe: (
        <span className="flex flex-wrap items-center gap-1.5">
          <span>
            {saiu ? `Foi para ${nomeDaEmpresa.get(t.companyId) ?? "outra empresa"}` : `Veio de ${nomeDaEmpresa.get(t.deCompanyId) ?? "outra empresa"}`} · {t.motivo}
          </span>
          <Selo tom={s2299 ? "neutro" : "atencao"}>S-2299 {s2299 ? SITUACAO_DO_EVENTO[s2299] ?? s2299.toLowerCase() : "a gerar"}</Selo>
          <Selo tom={s2200 ? "neutro" : "atencao"}>S-2200 {s2200 ? SITUACAO_DO_EVENTO[s2200] ?? s2200.toLowerCase() : "a gerar"}</Selo>
        </span>
      ),
      itens: tela.podeAgir
        ? [
            { tipo: "acao", rotulo: s2299 ? "Gerar de novo o S-2299 (origem)" : "Gerar o S-2299 no eSocial (origem)", acao: gerarEventoDaTransferenciaAction, campos: { transferenciaId: t.id, lado: "ORIGEM" } },
            { tipo: "acao", rotulo: s2200 ? "Gerar de novo o S-2200 (destino)" : "Gerar o S-2200 no eSocial (destino)", acao: gerarEventoDaTransferenciaAction, campos: { transferenciaId: t.id, lado: "DESTINO" } },
          ]
        : [],
    });
  }
  const maisNovaDe = new Map<string, string>();
  for (const r of resilicoes) if (!maisNovaDe.has(r.personId)) maisNovaDe.set(r.personId, r.id);
  for (const r of resilicoes) {
    const vb = verbasGravadas(r.verbas);
    linhas.push({
      id: r.id,
      personId: r.personId,
      nome: r.person.name,
      tipo: "RESILICAO",
      rotulo: "Resilição (redução das aulas)",
      tom: "neutro",
      data: r.data,
      dias: null,
      detalhe: `${r.aulasAntes} → ${r.aulasDepois} aulas por semana${vb ? ` · na folha ${brl(vb.naFolha)}` : ""} · no 13º ${brl(Number(r.decimoValor))}${r.motivo ? ` · ${r.motivo}` : ""}`,
      itens:
        tela.podeAgir && maisNovaDe.get(r.personId) === r.id
          ? [excluir({ tipo: "acao", rotulo: "Excluir", perigo: true, acao: excluirResilicaoAction, campos: { resilicaoId: r.id }, confirmar: { titulo: "Excluir a resilição?", texto: `O contrato de ${r.person.name} volta a ${r.aulasAntes} aulas por semana. Recalcule a competência do mês depois.`, rotulo: "Excluir" } })]
          : [],
    });
  }
  linhas.sort((a, b) => b.data.getTime() - a.data.getTime());
  const doColaborador = linhas.filter((l) => !params.colaborador || l.personId === params.colaborador);
  const visiveis = doColaborador.filter((l) => !params.tipo || l.tipo === params.tipo);
  // A tabela mostra 50 de cada vez (18/12/2026, MEL-1480): eram até ~600 linhas juntando as fontes.
  const paginas = Math.max(1, Math.ceil(visiveis.length / OCORRENCIAS_POR_PAGINA));
  const pagina = Math.min(paginaDaUrl(params.pagina), paginas);
  const naPagina = visiveis.slice((pagina - 1) * OCORRENCIAS_POR_PAGINA, pagina * OCORRENCIAS_POR_PAGINA);

  // Os saldos: licença-prêmio, recesso dos estagiários e as aulas dos professores.
  const comContrato = pessoas.filter(ativoComContrato);
  const saldosDaLicenca = regra
    ? comContrato
        .filter((p) => p.admissionDate)
        .map((p) => ({
          p,
          s: saldoDaLicencaPremio(
            iso(p.admissionDate!),
            hoje,
            regra,
            ocorrencias.filter((o) => o.personId === p.id && (o.tipo === "LICENCA_PREMIO_GOZO" || o.tipo === "LICENCA_PREMIO_PAGA")).map((o) => ({ tipo: o.tipo as TipoDeUsoDaLicenca, data: iso(o.data), dias: o.dias }))
          ),
        }))
    : [];
  const estagiarios = comContrato.filter((p) => p.dp2Vinculo?.categoria === "901");
  const intermitentes = comContrato.filter((p) => p.dp2Vinculo?.categoria === "111");
  const professores = comContrato.filter((p) => p.dp2Vinculo?.tipoSalario === "HORA_AULA");
  const aposentados = new Set(ocorrencias.filter((o) => o.tipo === "APOSENTADORIA").map((o) => o.personId));

  // O "+ Registrar ▾" (O1): uma janela por tipo, com o colaborador já escolhido quando se vem da linha (X14).
  const inicial = params.colaborador;
  const oculto = (nome: string, valor: string) => <input type="hidden" name={nome} value={valor} />;
  const bloqueio = tela.podeAgir ? undefined : (tela.semFolha ?? undefined);
  const opcoes = (lista: PessoaDoDp[], descricao?: (p: PessoaDoDp) => string) => lista.map((p) => ({ id: p.id, nome: p.name, descricao: descricao?.(p) }));
  const tipos: TipoDeRegistro[] = [
    {
      chave: "ADVERTENCIA",
      rotulo: "Advertência",
      titulo: "Registrar advertência",
      apoio: "O registro na ficha e o documento para assinatura.",
      acao: registrarOcorrenciaAction,
      rotuloDoBotao: "Registrar a advertência",
      bloqueado: tela.semFolha ?? undefined,
      campos: (
        <div className="flex flex-col gap-4">
          {oculto("companyId", empresaId)}
          {oculto("tipo", "ADVERTENCIA")}
          <CampoDeColaborador id="adv-pessoa" opcoes={opcoes(comContrato)} inicial={inicial} />
          <CampoDeDataObrigatoria id="adv-data" rotulo="Data" />
          <CampoForm label="Motivo" htmlFor="adv-motivo" required dica="O fato e quando aconteceu: vai no documento.">
            <Textarea id="adv-motivo" name="motivo" rows={3} required />
          </CampoForm>
        </div>
      ),
    },
    {
      chave: "SUSPENSAO",
      rotulo: "Suspensão",
      titulo: "Registrar suspensão",
      apoio: "Os dias da suspensão saem do salário quando a folha do mês é calculada.",
      acao: registrarOcorrenciaAction,
      rotuloDoBotao: "Registrar a suspensão",
      bloqueado: tela.semFolha ?? undefined,
      campos: (
        <div className="flex flex-col gap-4">
          {oculto("companyId", empresaId)}
          {oculto("tipo", "SUSPENSAO")}
          <CampoDeColaborador id="sus-pessoa" opcoes={opcoes(comContrato)} inicial={inicial} />
          <Grade>
            <CampoDeDataObrigatoria id="sus-data" rotulo="Primeiro dia" />
            <CampoForm label="Dias" htmlFor="sus-dias" required dica="De 1 a 30 dias seguidos.">
              <CampoComMascara id="sus-dias" name="dias" mascara="inteiro" maxDigitos={2} required />
            </CampoForm>
          </Grade>
          <CampoForm label="Motivo" htmlFor="sus-motivo" required dica="O fato e quando aconteceu: vai no documento.">
            <Textarea id="sus-motivo" name="motivo" rows={3} required />
          </CampoForm>
        </div>
      ),
    },
    {
      chave: "LICENCA",
      rotulo: "Licença-prêmio",
      titulo: "Registrar licença-prêmio",
      apoio: regra
        ? `Regra da convenção: ${regra.dias} dia(s) a cada ${regra.anos} ano(s) de casa. O gozo é licença remunerada e o S-2230 vai para a fila em DP › eSocial; o pagamento em dinheiro entra na folha do mês, sem INSS, FGTS e IRRF.`
        : undefined,
      acao: registrarLicencaPremioAction,
      rotuloDoBotao: "Registrar",
      bloqueado: bloqueio,
      indisponivel: !regra ? "A convenção da empresa não tem licença-prêmio (DP › Convenções)." : saldosDaLicenca.some(({ s }) => s.saldo > 0) ? undefined : "Ninguém com saldo de licença-prêmio.",
      campos: (
        <div className="flex flex-col gap-4">
          {oculto("companyId", empresaId)}
          {oculto("gerarS2230", "on")}
          <CampoDeColaborador
            id="lp-pessoa"
            opcoes={saldosDaLicenca.filter(({ s }) => s.saldo > 0).map(({ p, s }) => ({ id: p.id, nome: p.name, descricao: `${s.saldo} dia(s) de saldo` }))}
            inicial={inicial}
          />
          <RadioGroup
            name="tipo"
            legenda="Registro"
            variante="linha"
            valorInicial="LICENCA_PREMIO_GOZO"
            opcoes={[
              { valor: "LICENCA_PREMIO_GOZO", rotulo: "Gozo (licença remunerada)" },
              { valor: "LICENCA_PREMIO_PAGA", rotulo: "Pagamento em dinheiro" },
            ]}
          />
          <Grade>
            <CampoDeDataObrigatoria id="lp-data" rotulo="Início do gozo ou data do pagamento" dica="O pagamento entra na folha do mês desta data." />
            <CampoForm label="Dias" htmlFor="lp-dias" required>
              <CampoComMascara id="lp-dias" name="dias" mascara="inteiro" maxDigitos={3} required />
            </CampoForm>
          </Grade>
          <CampoForm label="Observação" htmlFor="lp-obs">
            <Input id="lp-obs" name="observacao" maxLength={500} />
          </CampoForm>
        </div>
      ),
    },
    {
      chave: "APOSENTADORIA",
      rotulo: "Aposentadoria",
      titulo: "Registrar aposentadoria",
      apoio:
        "O aposentado que continua trabalhando segue com INSS e FGTS normais. Na incapacidade permanente o contrato fica suspenso, e o S-2230 vai para a fila em DP › eSocial.",
      acao: registrarAposentadoriaAction,
      rotuloDoBotao: "Registrar a aposentadoria",
      bloqueado: bloqueio,
      campos: (
        <div className="flex flex-col gap-4">
          {oculto("companyId", empresaId)}
          {oculto("gerarS2230", "on")}
          <CampoDeColaborador id="ap-pessoa" opcoes={opcoes(comContrato.filter((p) => !aposentados.has(p.id)))} inicial={inicial} />
          <CampoForm label="Tipo" htmlFor="ap-tipo">
            <Select id="ap-tipo" name="tipo" defaultValue="IDADE">
              {Object.entries(TIPOS_DE_APOSENTADORIA).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </Select>
          </CampoForm>
          <Grade>
            <CampoDeDataObrigatoria id="ap-data" rotulo="Início do benefício (DIB)" dica="A data de início do benefício, na carta de concessão do INSS." />
            <CampoForm label="Número do benefício (NB)" htmlFor="ap-nb" dica="10 algarismos, da carta de concessão.">
              <CampoComMascara id="ap-nb" name="beneficio" mascara="digitos" maxDigitos={10} />
            </CampoForm>
          </Grade>
        </div>
      ),
    },
    {
      chave: "RECESSO",
      rotulo: "Recesso de estágio",
      titulo: "Registrar recesso de estágio",
      apoio: "Recesso de 30 dias a cada ano de estágio, proporcional (2,5 dias por mês completo), remunerado: a bolsa do mês continua a mesma.",
      acao: registrarRecessoAction,
      rotuloDoBotao: "Registrar o recesso",
      bloqueado: bloqueio,
      indisponivel: estagiarios.length === 0 ? "Nenhum estagiário ativo na empresa." : undefined,
      campos: (
        <div className="flex flex-col gap-4">
          {oculto("companyId", empresaId)}
          <CampoDeColaborador id="rec-pessoa" rotulo="Estagiário" opcoes={opcoes(estagiarios)} inicial={inicial} />
          <Grade>
            <CampoDeDataObrigatoria id="rec-data" rotulo="Primeiro dia" />
            <CampoForm label="Dias" htmlFor="rec-dias" required>
              <CampoComMascara id="rec-dias" name="dias" mascara="inteiro" maxDigitos={2} required />
            </CampoForm>
          </Grade>
          <CampoForm label="Observação" htmlFor="rec-motivo">
            <Input id="rec-motivo" name="motivo" maxLength={300} placeholder="Férias escolares de julho" />
          </CampoForm>
        </div>
      ),
    },
    ...(escondeSalario
      ? []
      : [
          {
            chave: "CONVOCACAO",
            rotulo: "Convocação de intermitente",
            titulo: "Registrar convocação",
            apoio: "Convocado com 3 dias corridos de antecedência, responde em 1 dia útil; sem resposta, é recusa. A aceita entra na folha do mês em que termina.",
            acao: registrarConvocacaoAction,
            rotuloDoBotao: "Registrar a convocação",
            bloqueado: bloqueio,
            indisponivel: intermitentes.length === 0 ? "Nenhum empregado intermitente (categoria 111)." : undefined,
            campos: (
              <div className="flex flex-col gap-4">
                {oculto("companyId", empresaId)}
                <CampoDeColaborador id="conv-pessoa" rotulo="Empregado" opcoes={opcoes(intermitentes, (p) => `${brl(Number(p.dp2Vinculo!.salarioBase))}/h`)} inicial={inicial} />
                <Grade>
                  <CampoForm label="Convocado em" htmlFor="conv-em" required>
                    <CampoData id="conv-em" name="convocadaEm" defaultValue={hoje} required />
                  </CampoForm>
                  <CampoForm label="Horas no período" htmlFor="conv-horas" required>
                    <CampoComMascara id="conv-horas" name="horas" mascara="decimal" casas={2} maxDigitos={3} required />
                  </CampoForm>
                  <CampoDeDataObrigatoria id="conv-inicio" rotulo="Trabalho de" name="inicio" />
                  <CampoDeDataObrigatoria id="conv-fim" rotulo="até" name="fim" />
                </Grade>
                <CampoForm label="Serviço" htmlFor="conv-desc">
                  <Input id="conv-desc" name="descricao" maxLength={160} placeholder="Atendimento no evento de fim de ano" />
                </CampoForm>
              </div>
            ),
          } satisfies TipoDeRegistro,
        ]),
    {
      chave: "EPI",
      rotulo: "Entrega de EPI",
      titulo: "Registrar entrega de EPI",
      apoio: "A entrega de cada equipamento de proteção, com o CA. A ficha de controle sai por colaborador, para assinatura (NR-6).",
      acao: registrarEntregaDeEpiAction,
      rotuloDoBotao: "Registrar a entrega",
      bloqueado: bloqueio,
      indisponivel: epis.length === 0 ? "Cadastre os EPIs em DP › Configuração da empresa." : undefined,
      campos: (
        <div className="flex flex-col gap-4">
          {oculto("companyId", empresaId)}
          <CampoDeColaborador id="epi-pessoa" opcoes={opcoes(comContrato)} inicial={inicial} />
          <CampoForm label="EPI" htmlFor="epi-epiId" required>
            <Select id="epi-epiId" name="epiId" defaultValue="" required>
              <option value="" disabled>
                Escolha…
              </option>
              {epis.map((e) => {
                const ca = situacaoDoCa(e.validadeCa ? iso(e.validadeCa) : null, hoje);
                return (
                  <option key={e.id} value={e.id}>
                    {`${e.nome} · CA ${e.ca}${ca.tom === "vencido" ? " (CA vencido)" : ""}`}
                  </option>
                );
              })}
            </Select>
          </CampoForm>
          <Grade>
            <CampoDeDataObrigatoria id="epi-data" rotulo="Data da entrega" />
            <CampoForm label="Quantidade" htmlFor="epi-quantidade">
              <CampoComMascara id="epi-quantidade" name="quantidade" mascara="inteiro" defaultValue="1" maxDigitos={3} />
            </CampoForm>
          </Grade>
        </div>
      ),
    },
    {
      chave: "CESSAO",
      rotulo: "Cessão ou trabalho temporário",
      titulo: "Registrar alocação em tomador",
      apoio: "Em qual tomador o colaborador trabalha. A folha da competência sai separada por tomador, para conferir a retenção de 11% do INSS na nota de cada um.",
      acao: registrarAlocacaoAction,
      rotuloDoBotao: "Registrar a alocação",
      bloqueado: bloqueio,
      campos: (
        <div className="flex flex-col gap-4">
          {oculto("companyId", empresaId)}
          <CampoDeColaborador id="al-pessoa" opcoes={opcoes(comContrato)} inicial={inicial} />
          <RadioGroup
            name="tipo"
            legenda="Tipo"
            variante="linha"
            valorInicial="CESSAO"
            opcoes={[
              { valor: "CESSAO", rotulo: NOME_DA_ALOCACAO.CESSAO },
              { valor: "TEMPORARIO", rotulo: NOME_DA_ALOCACAO.TEMPORARIO },
            ]}
          />
          <Grade>
            <CampoForm label="CNPJ do tomador" htmlFor="al-cnpj" required>
              <CampoComMascara id="al-cnpj" name="tomadorCnpj" mascara="cnpj" required />
            </CampoForm>
            <CampoForm label="Nome do tomador" htmlFor="al-nome" required>
              <Input id="al-nome" name="tomadorNome" maxLength={160} required />
            </CampoForm>
            <CampoDeDataObrigatoria id="al-inicio" rotulo="Início" name="inicio" />
            <CampoForm label="Fim" htmlFor="al-fim" dica="Em branco, se continua.">
              <CampoData id="al-fim" name="fim" />
            </CampoForm>
          </Grade>
        </div>
      ),
    },
    ...(escondeSalario
      ? []
      : [
          {
            chave: "RESILICAO",
            rotulo: "Resilição de professor",
            titulo: "Registrar a resilição (redução das aulas)",
            apoio:
              "A parte reduzida é paga como numa rescisão: férias vencidas e proporcionais com 1/3 e, se a convenção manda, o aviso prévio, na folha do mês da redução; o 13º proporcional dela entra no 13º do ano.",
            acao: registrarResilicaoAction,
            rotuloDoBotao: "Registrar a resilição",
            bloqueado: bloqueio,
            indisponivel: professores.length === 0 ? "Nenhum professor (hora-aula) ativo." : undefined,
            confirmar: { titulo: "Registrar a resilição?", texto: "As aulas por semana do contrato diminuem a partir da data, e as verbas da parte reduzida entram na folha do mês. Recalcule a competência depois.", rotulo: "Registrar" },
            campos: (
              <div className="flex flex-col gap-4">
                {oculto("companyId", empresaId)}
                <CampoDeColaborador id="res-pessoa" rotulo="Professor" opcoes={opcoes(professores, (p) => `${p.dp2Vinculo!.aulasSemanais ?? 0} aulas por semana`)} inicial={inicial} />
                <Grade>
                  <CampoDeDataObrigatoria id="res-data" rotulo="A partir de" dica="O 1º dia do mês: o mês inteiro já sai com as aulas novas." />
                  <CampoForm label="Aulas por semana que ficam" htmlFor="res-aulas" required>
                    <CampoComMascara id="res-aulas" name="aulasDepois" mascara="inteiro" maxDigitos={2} required />
                  </CampoForm>
                </Grade>
                <CampoForm label="Motivo" htmlFor="res-motivo">
                  <Input id="res-motivo" name="motivo" maxLength={160} placeholder="Redução de turmas" />
                </CampoForm>
                <Checkbox id="res-aviso" name="avisoPrevio" label="Pagar o aviso prévio indenizado da parte reduzida (quando a convenção manda)" />
                <Checkbox id="res-s2206" name="gerarS2206" label="Gerar o S-2206 (alteração contratual no eSocial)" defaultChecked />
              </div>
            ),
          } satisfies TipoDeRegistro,
        ]),
  ];

  const temSaldos = saldosDaLicenca.length > 0 || estagiarios.length > 0 || (!escondeSalario && professores.length > 0);
  return (
    <div className="flex flex-col gap-4">
      {temSaldos && (
        <BlocoRecolhivel
          titulo="Saldos"
          className="bg-surface"
          resumo={[
            saldosDaLicenca.length ? `${saldosDaLicenca.filter(({ s }) => s.saldo > 0).length} com licença-prêmio a gozar` : null,
            estagiarios.length ? `${estagiarios.length} estagiário(s)` : null,
            !escondeSalario && professores.length ? `${professores.length} professor(es)` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          <div className="flex flex-col gap-5 pt-1">
            {saldosDaLicenca.length > 0 && regra && (
              <div className="flex flex-col gap-2">
                <span className="c41-rotulo">
                  Licença-prêmio · {regra.dias} dia(s) a cada {regra.anos} ano(s)
                </span>
                <TabelaPadrao>
                  <table className="w-full min-w-3xl">
                    <thead>
                      <tr>
                        <th>Colaborador</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Períodos</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Direito</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Gozados</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Pagos</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Próximo período</th>
                      </tr>
                    </thead>
                    <tbody>
                      {saldosDaLicenca.map(({ p, s }) => (
                        <tr key={p.id}>
                          <td>{p.name}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{s.periodos}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{s.direito} d</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{s.gozados} d</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{s.pagos} d</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{s.saldo > 0 ? <Selo tom="sucesso">{s.saldo} d</Selo> : "0 d"}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{dataBr(s.proximoPeriodo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabelaPadrao>
              </div>
            )}
            {estagiarios.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="c41-rotulo">Recesso dos estagiários</span>
                <TabelaPadrao>
                  <table className="w-full min-w-3xl">
                    <thead>
                      <tr>
                        <th>Estagiário</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Início</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Adquirido</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Gozado</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                        <CabecalhoDeAcoes />
                      </tr>
                    </thead>
                    <tbody>
                      {estagiarios.map((p) => {
                        const r = p.admissionDate ? recessoDoEstagio(iso(p.admissionDate), hoje, ocorrencias.filter((o) => o.tipo === "RECESSO_ESTAGIO" && o.personId === p.id).map((o) => ({ dias: o.dias }))) : null;
                        return (
                          <tr key={p.id}>
                            <td>{p.name}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{p.admissionDate ? formatCalendarDate(p.admissionDate) : "—"}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{r ? `${r.adquiridos} dia(s)` : "—"}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{r ? `${r.gozados} dia(s)` : "—"}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{r ? `${r.saldo} dia(s)` : "—"}</td>
                            <td className={COLUNA_PELO_CONTEUDO}>
                              <Button href={`/api/dp2/estagio?pessoa=${p.id}`} variant="ghost" size="xs" download>
                                Termo de compromisso (PDF)
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </TabelaPadrao>
              </div>
            )}
            {!escondeSalario && professores.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="c41-rotulo">Professores</span>
                <TabelaPadrao>
                  <table className="w-full min-w-3xl">
                    <thead>
                      <tr>
                        <th>Professor</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Aulas por semana</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Hora-aula</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Hora-atividade</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Mês</th>
                      </tr>
                    </thead>
                    <tbody>
                      {professores.map((p) => {
                        const pv = p.dp2Vinculo!;
                        const ha = Number(pv.horaAtividade ?? 0);
                        return (
                          <tr key={p.id}>
                            <td>{p.name}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{pv.aulasSemanais ?? "—"}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(Number(pv.salarioBase))}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{ha ? `${String(ha).replace(".", ",")}%` : "—"}</td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(salarioDoProfessor(Number(pv.salarioBase), pv.aulasSemanais ?? 0, ha).total)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </TabelaPadrao>
              </div>
            )}
          </div>
        </BlocoRecolhivel>
      )}
      {(tela.podeAgir || tela.semFolha) && (
        <AcaoNoAlto>
          <MenuDeRegistro tipos={tipos} inicial={params.registrar} />
        </AcaoNoAlto>
      )}
      <CascoDaTabela
        contagem={contarItens(visiveis.length, "ocorrência", "ocorrências")}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              {
                chave: "tipo",
                rotulo: "Tipo",
                vazioLabel: "Todos",
                opcoes: Object.entries(TIPOS).map(([value, label]) => ({ value, label, n: doColaborador.filter((l) => l.tipo === value).length })),
              },
              { chave: "colaborador", rotulo: "Colaborador", vazioLabel: "Todos", opcoes: pessoas.map((p) => ({ value: p.id, label: p.name })) },
            ]}
          />
        }
      >
        {visiveis.length === 0 ? (
          <EmptyState
            icon={<Flag />}
            title="Nenhuma ocorrência neste recorte"
            description={
              regra || linhas.length > 0
                ? "Advertências, suspensões, licença-prêmio, aposentadoria, recessos, convocações, EPI, cessões e transferências aparecem aqui."
                : "Advertências, suspensões, aposentadoria, recessos, convocações, EPI, cessões e transferências aparecem aqui. A licença-prêmio depende da convenção (DP › Convenções)."
            }
            action={
              !regra ? (
                <Link href="/dp/convencoes" className="text-helper font-medium text-brand hover:underline">
                  Abrir as Convenções
                </Link>
              ) : undefined
            }
          />
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-3xl">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Dias</th>
                  <th>Detalhe</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {naPagina.map((l) => (
                  <tr key={`${l.tipo}-${l.id}`}>
                    <td>{l.nome}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={l.tom}>{l.rotulo}</Selo>
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatCalendarDate(l.data)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.dias ?? <span className="text-fg-muted">—</span>}</td>
                    <td>{typeof l.detalhe === "string" ? <TextoDaCelula largura="max-w-96" title={l.detalhe}>{l.detalhe}</TextoDaCelula> : l.detalhe}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                      <MenuDeAcoesDaLinha itens={l.itens} rotulo={`Mais ações da ocorrência de ${l.nome}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
      <Pagination page={pagina} totalPages={paginas} total={visiveis.length} rotulo="ocorrências" buildHref={(n) => hrefDaTela(params, { pagina: n > 1 ? String(n) : null })} />
    </div>
  );
}
