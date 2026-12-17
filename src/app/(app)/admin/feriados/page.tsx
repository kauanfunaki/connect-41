import { notFound } from "next/navigation";
import { CalendarDays, MapPin } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { LugarDaAcao } from "@/components/shared/AcaoNoAlto";
import { PageHeader } from "@/components/ui/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { dataBR, hojeIso, lerAnoIso } from "@/lib/datas/calendario";
import { feriadosNacionais, juntarFeriados } from "@/lib/datas/feriadosNacionais";
import { ROTULO_DO_TIPO, detalheDoDia, lerTipoDoDia, type DiaDoCadastro } from "@/lib/datas/diasSemExpediente";
import { AcoesDoItem } from "@/components/admin/AcoesDoItem";
import { NovoFeriado } from "@/components/admin/AddFeriadoForm";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { podeNoModulo } from "@/lib/auth/modulo";
import { acesso } from "@/lib/dp2/acoesComuns";
import { AbaLocais } from "./locais";
import { criarFeriado, excluirFeriado } from "./actions";

const iso = (d: Date) => d.toISOString().slice(0, 10);

// Só as exceções se cadastram aqui (21/10/2026, pedido do Kauan de 15/10): os
// nacionais entram sozinhos, todo ano, calculados — a importação da BrasilAPI,
// que o admin fazia na virada do ano, saiu. A lista do ano mostra os dois, e
// só a exceção tem o "⋯".
//
// Desde 07/12/2026 (FUN-1192) as exceções incluem os dias sem expediente do
// escritório: ponte, troca de feriado e férias coletivas
// (src/lib/datas/diasSemExpediente.ts).
//
// Desde 09/12/2026 (MEL-1280, escolha FER-L1) a tela tem duas abas: "Do
// escritório" (a de sempre, só do administrador) e "Locais", os feriados
// estaduais e municipais que moravam na Configuração da empresa do DP. A aba
// Locais abre para quem via o DP (e grava quem gravava feriado lá); quem só tem
// ela não vê a aba do escritório.
export default async function FeriadosPage({ searchParams }: { searchParams: Promise<{ ano?: string; aba?: string; uf?: string; origem?: string; q?: string; novo?: string; importar?: string; feriado?: string }> }) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  const doEscritorio = isFullWrite(ctx.role);
  const veLocais = await podeNoModulo(ctx, "dp2_configuracao", "ver");
  if (!doEscritorio && !veLocais) notFound();
  const aba = veLocais && (params.aba === "locais" || !doEscritorio) ? "locais" : "escritorio";

  const anoAtual = Number(hojeIso().slice(0, 4));
  const pedido = lerAnoIso(params.ano);
  const ano = pedido && pedido >= 2000 && pedido <= 2100 ? pedido : anoAtual;
  const enderecoDosLocais = (campos: Record<string, string | undefined> = {}) => {
    const q = new URLSearchParams({ aba: "locais" });
    if (params.ano) q.set("ano", params.ano);
    for (const [k, v] of Object.entries(campos)) if (v) q.set(k, v);
    return `/admin/feriados?${q}`;
  };
  const abas =
    doEscritorio && veLocais ? (
      <AbasDeLink
        aria-label="Feriados"
        ativa={aba}
        abas={[
          { chave: "escritorio", rotulo: "Do escritório", href: `/admin/feriados${params.ano ? `?ano=${params.ano}` : ""}`, icone: <CalendarDays />, dica: "Os nacionais, que entram sozinhos, e os dias do escritório" },
          { chave: "locais", rotulo: "Locais", href: enderecoDosLocais(), icone: <MapPin />, dica: "Os estaduais e municipais, por UF e município, que entram na folha do DP" },
        ]}
      />
    ) : null;
  if (aba === "locais") {
    return (
      <PageContainer>
        <PageHeader title="Feriados" action={<LugarDaAcao />} />
        {abas}
        <AbaLocais
          tenantId={ctx.tenantId}
          grava={!!(await acesso("dp2_configuracao", "agir"))}
          enderecoDaAba={enderecoDosLocais}
          p={{ ano, uf: params.uf, origem: params.origem, busca: params.q, novo: params.novo, importar: params.importar, feriado: params.feriado }}
        />
      </PageContainer>
    );
  }

  // As férias coletivas que começam no ano anterior e entram neste aparecem
  // também, e a troca aparece no ano do feriado trabalhado.
  const inicioDoAno = new Date(`${ano}-01-01`);
  const fimDoAno = new Date(`${ano + 1}-01-01`);
  const cadastrados = await getPrisma().holiday.findMany({
    where: {
      tenantId: ctx.tenantId,
      OR: [
        { date: { gte: inicioDoAno, lt: fimDoAno } },
        { date: { lt: inicioDoAno }, endDate: { gte: inicioDoAno } },
        { workedDate: { gte: inicioDoAno, lt: fimDoAno } },
      ],
    },
    orderBy: { date: "asc" },
    select: { id: true, date: true, name: true, kind: true, endDate: true, workedDate: true },
  });
  const doCadastro = new Map<string, Pick<DiaDoCadastro, "tipo" | "fim" | "feriadoTrabalhado">>(
    cadastrados.map((h) => [h.id, { tipo: lerTipoDoDia(h.kind), fim: h.endDate ? iso(h.endDate) : null, feriadoTrabalhado: h.workedDate ? iso(h.workedDate) : null }])
  );
  // O feriado que o escritório trabalha por troca → o dia da folga.
  const trabalhados = new Map(cadastrados.flatMap((h) => (h.kind === "TROCA" && h.workedDate ? [[iso(h.workedDate), iso(h.date)] as const] : [])));
  const feriados = juntarFeriados(
    feriadosNacionais(ano),
    cadastrados.map((h) => ({ id: h.id, data: iso(h.date), nome: h.name }))
  );
  const excecoes = feriados.filter((f) => !f.automatico).length;

  return (
    <PageContainer>
      <PageHeader
        title="Feriados"
        action={<NovoFeriado action={criarFeriado} />}
      />
      {abas}

      {/* MEL-944 (02/12/2026): o ano era uma fileira de abas; virou filtro,
          como manda a regra de 30/09 (aba troca a tela, ano é filtro). Segue
          em ?ano= na URL; sem ele, vale o ano atual. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
        <FiltrosDaTela
          campos={[
            {
              chave: "ano",
              rotulo: "Ano",
              vazioLabel: String(anoAtual),
              sempreVisivel: true,
              opcoes: [anoAtual - 1, anoAtual + 1].map((a) => ({ value: String(a), label: String(a) })),
            },
          ]}
        />
      </div>

      <Card className="p-0 overflow-hidden">
        <p className="px-4 py-2.5 border-b border-border text-helper text-fg-muted">
          {feriados.length - excecoes} nacionais e {excecoes} {excecoes === 1 ? "dia" : "dias"} do escritório em {ano}.
        </p>
        <div className="divide-y divide-border">
          {feriados.map((f) => {
            const dia = f.id ? doCadastro.get(f.id) : undefined;
            const folga = trabalhados.get(f.data);
            const detalhe = dia ? detalheDoDia(dia, dataBR) : folga ? `Com expediente: a folga é em ${dataBR(folga)}` : null;
            const selo = f.automatico ? "Nacional · automático" : !dia || dia.tipo === "FERIADO" ? "Do escritório" : ROTULO_DO_TIPO[dia.tipo];
            return (
              // No celular, o nome numa linha e o selo, a data e o "⋯" na de baixo
              // (pente fino de 05/12/2026, BUG-1078): lado a lado, o nome ficava
              // uma palavra por linha e o selo passava por cima dele.
              <div key={f.data} className="flex flex-col gap-1.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <div className="min-w-0">
                  <p className="break-words text-fs-3 text-fg">{f.nome}</p>
                  {detalhe && <p className="text-helper text-fg-muted">{detalhe}</p>}
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <Badge variant={f.automatico ? "neutral" : "info"}>{selo}</Badge>
                  <span className="text-fs-2 text-fg-muted tnum">{dataBR(f.data)}</span>
                  {/* Excluir no "⋯" (polimento de 30/09); o nacional não tem o que editar,
                      e o espaço fica para a data alinhar com a das exceções. */}
                  {f.id ? (
                    <AcoesDoItem
                      excluir={{
                        action: excluirFeriado.bind(null, f.id),
                        titulo: `Excluir "${f.nome}"?`,
                      }}
                    />
                  ) : (
                    <span className="w-7" aria-hidden />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </PageContainer>
  );
}
