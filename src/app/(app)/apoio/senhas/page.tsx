import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { getAuthContext, canManageSector } from "@/lib/auth/context";
import { formatInstantDate } from "@/lib/format";
import { BpoCredentialsList, NewCredentialModal, type CredentialRow } from "@/components/bpoSenhas/BpoCredentialsList";
import { CabecalhoDoApoio, FileiraDoApoio, temSeletorDeSetor } from "@/components/apoio/CabecalhoDoApoio";
import { criarCredencial, atualizarCredencial, excluirCredencial, revelarCredencial } from "./actions";
import { isModuleEnabled } from "@/lib/modules";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { setoresDasLinhas } from "@/lib/apoio/compartilhamento";
import { abasDoApoioDaPessoa, setorDaTelaDoApoio } from "@/lib/apoio/servidor";
import { pessoasQuePodemSerMarcadas } from "@/lib/apoio/senhasServidor";
import { abrirCampo } from "@/lib/apoio/camposCifrados";
import {
  daLinhaDoBanco,
  ondeDasCompletas,
  ondeDasSoExistencia,
  opcoesAoCriar,
  opcoesAoEditar,
  podeCompartilharCredencial,
  podeEditarCredencial,
  podeExcluirCredencial,
  podeRestringirCredencial,
  podeRevelarCredencial,
  visaoNaLista,
} from "@/lib/apoio/regrasDasSenhas";

const MODULE = "bpo_senhas";

// O Repositório de senhas é Apoio de todo setor desde 05/11/2026 (cofre por
// setor, decisão do Kauan): cada setor vê só as suas credenciais. O setor é o
// da pessoa (o que ela está usando, ou o escolhido em "Todos os setores") —
// ver `setorDaTelaDoApoio`. O módulo ligado/desligado continua valendo para o
// escritório inteiro.
//
// Senha pessoal e "todos do setor, menos…" (10/11/2026, pedido do Kauan): a
// lista vem em duas consultas, pelas regras de `regrasDasSenhas.ts` — as que a
// pessoa vê inteiras, e (só para o administrador) as pessoais dos outros, das
// quais o banco devolve só título, dono e data. A senha cifrada não é lida em
// nenhuma das duas.
export default async function SenhasPage({ searchParams }: { searchParams: Promise<{ setor?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const [{ setor: pedido }, ligado] = await Promise.all([searchParams, isModuleEnabled(ctx.tenantId, MODULE)]);
  if (!ligado) notFound();
  const [apoio, abas] = await Promise.all([setorDaTelaDoApoio(ctx, pedido), abasDoApoioDaPessoa(ctx, "senhas")]);
  if (!apoio) notFound();
  const setor = apoio.setor;
  const canManage = canManageSector(ctx, setor);
  const opcoesDeCriar = opcoesAoCriar(ctx, setor);
  const ondeSoExistencia = ondeDasSoExistencia(ctx, setor);

  const prisma = getPrisma();
  const [completas, deOutros, companies, elegiveis, { labels, options }] = await Promise.all([
    prisma.bpoCredential.findMany({
      where: ondeDasCompletas(ctx, setor),
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        companyId: true,
        username: true,
        url: true,
        notes: true,
        sectorCode: true,
        visibility: true,
        createdById: true,
        createdAt: true,
        company: { select: { name: true } },
        createdBy: { select: { name: true } },
        restrictions: { select: { userId: true, user: { select: { name: true } } } },
        compartilhamentos: { select: { sectorCode: true } },
      },
    }),
    ondeSoExistencia
      ? prisma.bpoCredential.findMany({
          where: ondeSoExistencia,
          orderBy: { createdAt: "desc" },
          select: { id: true, title: true, createdById: true, createdAt: true, createdBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
    prisma.company.findMany({
      where: { tenantId: ctx.tenantId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, logoUrl: true, cnpj: true, parentCompanyId: true },
    }),
    // Quem pode ser marcado em "menos…": só carrega para quem coordena.
    canManage ? pessoasQuePodemSerMarcadas(ctx.tenantId, setor) : Promise.resolve([]),
    getSectorMaps(ctx.tenantId),
  ]);

  // Quem marca não se marca. As marcas que já não valem (a pessoa saiu do
  // setor, ficou inativa, virou administrador) não aparecem no selo — a regra
  // também já não as conta.
  const pessoas = elegiveis.filter((p) => p.id !== ctx.userId);
  const idsElegiveis = new Set(elegiveis.map((p) => p.id));

  const linhas: { quando: Date; linha: CredentialRow }[] = [];
  for (const c of completas) {
    const regra = daLinhaDoBanco(c);
    // A consulta já filtrou; a regra confere de novo linha a linha.
    if (visaoNaLista(ctx, regra) !== "completa") continue;
    // A de outro setor (16/12/2026, FUN-1369) é só leitura aqui, mesmo para quem
    // coordena os dois: edita-se e compartilha-se na tela do setor dono.
    const deFora = c.sectorCode !== setor;
    linhas.push({
      quando: c.createdAt,
      linha: {
        id: c.id,
        title: c.title,
        companyId: c.companyId,
        companyName: c.company?.name ?? null,
        // Cifrados desde 07/12/2026 (MEL-1157); os antigos, em texto, voltam como estão.
        username: abrirCampo(c.username),
        url: abrirCampo(c.url),
        notes: c.notes,
        createdById: c.createdById,
        createdByName: c.createdBy.name,
        createdAtLabel: formatInstantDate(c.createdAt),
        visibilidade: c.visibility,
        soExistencia: false,
        // Os nomes de quem não vê só chegam para quem coordena.
        restritos: !deFora && podeRestringirCredencial(ctx, regra)
          ? c.restrictions.filter((r) => idsElegiveis.has(r.userId)).map((r) => ({ id: r.userId, name: r.user.name }))
          : [],
        pode: {
          revelar: podeRevelarCredencial(ctx, regra),
          editar: !deFora && podeEditarCredencial(ctx, regra),
          excluir: !deFora && podeExcluirCredencial(ctx, regra),
          compartilhar: !deFora && podeCompartilharCredencial(ctx, regra),
        },
        opcoesDeQuemVe: deFora ? [] : opcoesAoEditar(ctx, regra),
        deSetor: deFora ? sectorLabel(labels, c.sectorCode) : null,
        compartilhadaCom: deFora ? [] : setoresDasLinhas(c.compartilhamentos),
      },
    });
  }
  for (const c of deOutros) {
    const regra = daLinhaDoBanco({ sectorCode: setor, visibility: "PESSOAL", createdById: c.createdById });
    if (visaoNaLista(ctx, regra) !== "existencia") continue;
    linhas.push({
      quando: c.createdAt,
      linha: {
        id: c.id,
        title: c.title,
        companyId: null,
        companyName: null,
        username: null,
        url: null,
        notes: null,
        createdById: c.createdById,
        createdByName: c.createdBy.name,
        createdAtLabel: formatInstantDate(c.createdAt),
        visibilidade: "PESSOAL",
        soExistencia: true,
        restritos: [],
        pode: { revelar: false, editar: false, excluir: podeExcluirCredencial(ctx, regra), compartilhar: false },
        opcoesDeQuemVe: [],
        deSetor: null,
        compartilhadaCom: [],
      },
    });
  }
  linhas.sort((a, b) => b.quando.getTime() - a.quando.getTime());

  return (
    <PageContainer>
      {/* Sem "Voltar" (08/10/2026): é página principal, aberta pelo menu. */}
      {/* A aba Senhas do Apoio (02/12/2026, melhoria-949): o título é o da tela,
          e o "Novo …" do cabeçalho é o desta aba. */}
      <CabecalhoDoApoio
        setorRotulo={apoio.rotulo}
        comSeletor={temSeletorDeSetor(apoio)}
        fileira={<FileiraDoApoio abas={abas} ativa="senhas" apoio={apoio} />}
        acao={
          // Para todo mundo que usa o Repositório do setor (10/11/2026): quem não
          // coordena cadastra só a pessoal.
          opcoesDeCriar.length > 0 ? (
            <NewCredentialModal
              companies={companies}
              createAction={criarCredencial.bind(null, setor)}
              opcoes={opcoesDeCriar}
              pessoas={pessoas}
              setorRotulo={apoio.rotulo}
            />
          ) : undefined
        }
      />

      <BpoCredentialsList
        credentials={linhas.map((l) => l.linha)}
        companies={companies}
        canManage={canManage}
        // O vazio cita quem coordena o setor da tela (05/10/2026).
        setorRotulo={apoio.rotulo}
        pessoas={pessoas}
        rotulosDosSetores={labels}
        outrosSetores={options.filter((o) => o.value !== setor).map((o) => ({ value: o.value, label: o.label, cor: o.color }))}
        updateAction={atualizarCredencial}
        // Quem exclui cada linha vem de `pode.excluir`: o administrador
        // (13/10/2026), e o dono da pessoal (10/11/2026).
        deleteAction={excluirCredencial}
        revealAction={revelarCredencial}
      />
    </PageContainer>
  );
}
