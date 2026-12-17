// A "Doença convertida em acidente do trabalho" da tela do eSocial
// (01/12/2026, funcionalidade-864). Componente do servidor, num arquivo
// próprio: a tela só o põe no lugar, sem crescer.
//
// Desde 09/12/2026 (MEL-1280, escolhas X10 e X12) mora na aba Gerar: a linha
// tem "Converter em acidente", que abre uma janela com o motivo e a CAT
// (`?converter=<evento>`). Antes era um formulário aberto por linha, com os
// campos embaixo da tabela.

import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Selo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { getPrisma } from "@/lib/prisma";
import { afastamentosDosXml } from "@/lib/dp2/afastamentos";
import { ACIDENTE, DOENCA, dataBr, diasDoAfastamento, estabilidadeDoAcidente, mesesDoAfastamento } from "@/lib/dp2/doencaEmAcidente";
import { converterDoencaEmAcidenteAction } from "@/app/(app)/dp/acoes/doencaEmAcidente";
import { JanelaDoEvento } from "@/app/(app)/dp/esocial/JanelaDoEvento";

const CONVERSIVEIS = new Set(["ACEITO", "PRONTO", "PENDENCIA"]);

export async function DoencaEmAcidente({
  tenantId,
  companyId,
  podeAgir,
  converter = null,
  hrefConverter,
  fecharHref,
}: {
  tenantId: string;
  companyId: string;
  podeAgir: boolean;
  /** O `?converter=` da URL: o S-2230 cuja janela está aberta. */
  converter?: string | null;
  hrefConverter: (eventoId: string) => string;
  fecharHref: string;
}) {
  const eventos = await getPrisma().dp2EventoEsocial.findMany({
    where: { tenantId, companyId, tipo: "S-2230", situacao: { notIn: ["REJEITADO", "TESTE"] }, personId: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { id: true, personId: true, situacao: true, xml: true, person: { select: { name: true } } },
  });
  // Por pessoa e início: o motivo de agora (o S-2230 mais recente vale) e o evento a retificar.
  type Linha = { personId: string; nome: string; inicio: string; fim: string | null; motivo: string; eventoId: string | null; convertido: boolean };
  const linhas = new Map<string, Linha>();
  for (const e of eventos) {
    const [a] = afastamentosDosXml([e.xml]);
    if (!a || !e.personId) continue;
    const chave = `${e.personId}|${a.inicio}`;
    const ja = linhas.get(chave);
    linhas.set(chave, {
      personId: e.personId,
      nome: e.person?.name ?? "",
      inicio: a.inicio,
      fim: a.fim ?? ja?.fim ?? null,
      motivo: a.motivo,
      eventoId: CONVERSIVEIS.has(e.situacao) || e.situacao === "ENVIADO" ? e.id : (ja?.eventoId ?? null),
      convertido: (ja?.convertido ?? false) || (ja?.motivo === DOENCA && a.motivo === ACIDENTE) || /Convertido de doença/.test(e.xml),
    });
  }
  const lista = [...linhas.values()].filter((l) => l.motivo === DOENCA || l.motivo === ACIDENTE).sort((a, b) => b.inicio.localeCompare(a.inicio));
  if (lista.length === 0) return null;

  // As folhas que faltam para o FGTS do afastamento convertido (08/12/2026): a
  // mensagem da conversão sumia com o formulário da linha. A folha dos meses
  // pagos pelo INSS que ainda não tem a 091 da pessoa pede recálculo (e, se
  // fechada, reabertura antes).
  const hoje = new Date().toISOString().slice(0, 10);
  const convertidos = lista.filter((l) => l.convertido && l.motivo === ACIDENTE).map((l) => ({ ...l, meses: mesesDoAfastamento(l, hoje) }));
  const folhas = convertidos.some((c) => c.meses.length)
    ? await getPrisma().dp2Competencia.findMany({
        where: { tenantId, companyId, tipo: "MENSAL", OR: convertidos.flatMap((c) => c.meses) },
        select: { ano: true, mes: true, situacao: true, calculos: { where: { personId: { in: convertidos.map((c) => c.personId) } }, select: { personId: true, itens: true } } },
      })
    : [];
  const rotulo = (f: { ano: number; mes: number }) => `${String(f.mes).padStart(2, "0")}/${f.ano}`;
  // A base do FGTS no acidente: pelo papel (desde MEL-1422, rubrica 1740 da tabela do eSocial) ou pelo código antigo 091.
  const comA091 = (itens: unknown) => Array.isArray(itens) && itens.some((i) => (i as { papel?: string })?.papel === "BASE_FGTS_ACIDENTE" || (i as { codigo?: string })?.codigo === "091");
  const pendencias = convertidos
    .map((c) => {
      const doAfastamento = folhas.filter((f) => c.meses.some((m) => m.ano === f.ano && m.mes === f.mes));
      const semBase = doAfastamento.filter((f) => !comA091(f.calculos.find((k) => k.personId === c.personId)?.itens));
      return { nome: c.nome, reabrir: semBase.filter((f) => f.situacao === "FECHADA").map(rotulo), recalcular: semBase.filter((f) => f.situacao !== "FECHADA").map(rotulo) };
    })
    .filter((p) => p.reabrir.length || p.recalcular.length);

  const aberta = podeAgir && converter ? lista.find((l) => l.motivo === DOENCA && l.eventoId === converter) ?? null : null;
  return (
    <Secao
      titulo="Doença convertida em acidente do trabalho"
      contagem={lista.length}
      apoio="Quando o INSS reconhece que o afastamento por doença (motivo 03) era acidente ou doença do trabalho (01): o S-2230 sai retificado, a folha dos meses afastados passa a ter o FGTS sobre a remuneração (ao recalcular) e, no retorno, vêm 12 meses de estabilidade."
    >
      <TabelaPadrao>
        <table className="w-full min-w-[760px]">
          <thead>
            <tr>
              <th className={TH}>Colaborador</th>
              <th className={TH}>Afastamento</th>
              <th className={TH}>Motivo</th>
              <th className={TH}>Estabilidade</th>
              {podeAgir && <CabecalhoDeAcoes />}
            </tr>
          </thead>
          <tbody>
            {lista.map((l) => {
              const dias = diasDoAfastamento(l);
              const est = estabilidadeDoAcidente({ motivo: l.motivo, inicio: l.inicio, fim: l.fim });
              return (
                <tr key={`${l.personId}-${l.inicio}`} className={TR}>
                  <td className={TD}>{l.nome}</td>
                  <td className={TD}>
                    {dataBr(l.inicio)} {l.fim ? `a ${dataBr(l.fim)}` : "· segue afastado"}
                    {dias ? <span className="text-fg-muted"> ({dias} dias)</span> : null}
                  </td>
                  <td className={TD}>
                    {l.motivo === ACIDENTE ? <Selo tom="atencao">{l.convertido ? "acidente (convertido)" : "acidente do trabalho"}</Selo> : <span className="text-fg-muted">doença</span>}
                  </td>
                  <td className={TD}>
                    {!est ? (
                      <span className="text-fg-muted">{l.motivo === ACIDENTE ? "sem estabilidade (até 15 dias)" : "—"}</span>
                    ) : "aindaAfastado" in est ? (
                      "12 meses a partir do retorno"
                    ) : (
                      `até ${dataBr(est.ate)}`
                    )}
                  </td>
                  {podeAgir && (
                    <td className={`${TD} ${COLUNA_PELO_CONTEUDO}`}>
                      {l.motivo === DOENCA && l.eventoId && (
                        <Button href={hrefConverter(l.eventoId)} variant="secondary" size="xs" scroll={false}>
                          Converter em acidente
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaPadrao>
      {pendencias.map((p) => (
        <Aviso key={p.nome} tom="atencao" className="mt-4">
          FGTS do afastamento de {p.nome}:{p.recalcular.length ? ` recalcule ${p.recalcular.join(", ")}.` : ""}
          {p.reabrir.length ? ` ${p.reabrir.join(", ")} ${p.reabrir.length > 1 ? "estão fechadas" : "está fechada"}: reabra e recalcule.` : ""}
        </Aviso>
      ))}
      {aberta && (
        <JanelaDoEvento
          titulo={`Converter em acidente do trabalho · ${aberta.nome}`}
          apoio={`Afastamento de ${dataBr(aberta.inicio)}. O S-2230 sai com o motivo 01 (retificação, se já foi aceito), as folhas calculadas dos meses afastados voltam a abertas para recalcular com o FGTS, e a pessoa ganha 12 meses de estabilidade no retorno.`}
          acao={converterDoencaEmAcidenteAction}
          rotulo="Converter"
          fecharHref={fecharHref}
          largura="max-w-lg"
        >
          <input type="hidden" name="eventoId" value={aberta.eventoId!} />
          <div className="grid gap-4">
            <CampoForm label="Motivo" htmlFor="conv-motivo" required>
              <Input id="conv-motivo" name="motivo" placeholder="Ex.: INSS reconheceu o nexo (B91)" required />
            </CampoForm>
            <CampoForm label="Nº da CAT (opcional)" htmlFor="conv-cat">
              <Input id="conv-cat" name="cat" />
            </CampoForm>
          </div>
        </JanelaDoEvento>
      )}
    </Secao>
  );
}
