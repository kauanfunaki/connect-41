import { Suspense } from "react";
import { redirect } from "next/navigation";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import type { AuthContext } from "@/lib/auth/context";
import { FiscalPagina } from "@/components/fiscal/previa/FiscalPagina";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { doMotor, prepararTelaDoMotor, type TelaDoMotor } from "@/lib/fiscal/motor/tela";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import { abaDaEntrega, nuncaPreValidados } from "@/lib/fiscal/motor/enviarEEntrega";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { CAMINHO_DA_ENTREGA, OQueFoiEntregueMotor, SpedGeradosMotor } from "@/components/fiscal/motor/EntregaMotor";
import { ValidacaoMotor } from "@/components/fiscal/motor/ValidacaoMotor";
import { CarregandoLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { hrefDoMotor } from "@/lib/fiscal/motor/url";
import { CAMINHO_DAS_QUESTOES, MODULO_DAS_QUESTOES } from "@/lib/fiscal/sped/questoes";
import { contarQuestoesQueBloqueiam } from "@/lib/fiscal/sped/questoesServidor";

const CARREGANDO = { arquivos: "os SPED gerados", validacao: "a validação", entregas: "o que foi entregue" } as const;

/**
 * Entrega do Fiscal (04/12/2026, MIG-1056, desenho B): uma tela com as abas
 * SPED gerados, Validação e O que foi entregue (`?aba=entregas`, o endereço
 * de antes e o do menu). A aba Validação traz no canto o número de EFD
 * ICMS/IPI da competência que nunca passaram pela pré-validação.
 *
 * SPED da Domínio (a lista dos arquivos da Domínio e o Nosso × Dela) ficou de
 * fora: a API do motor para o Connect não tem leitura do arquivo da Domínio
 * nem da comparação. O "Marcar o da Domínio" continua em O que foi entregue.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_entregas");
  const params = await searchParams;
  if (await modoDoFiscal(ctx) === "motor") {
    const tela = await prepararTelaDoMotor(params);
    if (tela) {
      const aba = abaDaEntrega(typeof params.aba === "string" ? params.aba : undefined);
      const [regerar, entregas, escrita, nunca, bloqueiam] = await Promise.all([podeNoModulo(ctx, "fiscal_operacao", "agir"), podeNoModulo(ctx, "fiscal_entregas", "agir"), escritaNaTela(ctx, tela.motor, "fiscal_entregas"), naoPreValidados(tela), questoesQueBloqueiam(ctx, tela)]);
      return <CascoDoMotor tela={tela} caminho={CAMINHO_DA_ENTREGA} abas={[
        { chave: "arquivos", rotulo: "SPED gerados" },
        { chave: "validacao", rotulo: "Validação", ...(nunca ? { contagem: nunca } : {}) },
        { chave: "entregas", rotulo: "O que foi entregue" },
      ]} aba={aba} titulo="SPED gerados">
        {bloqueiam && aba !== "entregas" && <Aviso tom="atencao" className="mb-5"><span className="flex flex-wrap items-center justify-between gap-3">
          <span>{bloqueiam.n === 1 ? "1 questão aberta bloqueia" : `${bloqueiam.n} questões abertas bloqueiam`} a entrega desta competência.</span>
          {bloqueiam.href && <Button size="sm" variant="secondary" href={bloqueiam.href}>Ver as questões</Button>}
        </span></Aviso>}
        <Suspense key={JSON.stringify(params)} fallback={<CarregandoLeitura oQue={CARREGANDO[aba]} />}>
          {aba === "entregas" ? <OQueFoiEntregueMotor tela={tela} params={params} escrita={escrita} />
            : aba === "validacao" ? <ValidacaoMotor tela={tela} params={params} validar={escrita} />
              : <SpedGeradosMotor tela={tela} params={params} permiteRegerar={regerar && tela.motor.escrita} permiteEntregas={entregas && tela.motor.escrita} validar={escrita} />}
        </Suspense>
      </CascoDoMotor>;
    }
  }
  if (params.aba === "dominio") redirect("/sped-fiscal/motor/entregas?aba=entregas");
  return <Suspense fallback={<p className="text-ui text-fg-secondary">Carregando prévia fiscal…</p>}><FiscalPagina pagina="entregas" /></Suspense>;
}

/**
 * As questões fiscais abertas que bloqueiam a entrega no recorte do alto (05/12/2026,
 * MIG-1056): o aviso das abas SPED gerados e Validação. O link só vai para quem
 * abre a tela das questões. Sem nenhuma (ou sem a tabela), nulo.
 */
async function questoesQueBloqueiam(ctx: AuthContext, tela: TelaDoMotor): Promise<{ n: number; href: string | null } | null> {
  const { contexto } = tela;
  if (!contexto) return null;
  try {
    const [n, ve] = await Promise.all([
      contarQuestoesQueBloqueiam(ctx.tenantId, { raiz: contexto.raiz, companyId: tela.estabelecimento?.companyId ?? null, competencia: contexto.competencia }),
      podeNoModulo(ctx, MODULO_DAS_QUESTOES, "ver"),
    ]);
    if (!n) return null;
    return { n, href: ve ? hrefDoMotor(CAMINHO_DAS_QUESTOES, contexto, { todas: 1, situacao: "bloqueiam" }) : null };
  } catch (err) {
    // O aviso é de apoio: se a contagem falhar, a Entrega abre sem ele.
    console.error("[fiscal/questoes] contagem da Entrega", err);
    return null;
  }
}

/**
 * Quantos EFD ICMS/IPI da competência (e do estabelecimento do filtro, quando
 * há) nunca passaram pela pré-validação: o número da aba Validação. Leitura
 * leve; se falhar, a aba fica sem número.
 */
async function naoPreValidados(tela: TelaDoMotor): Promise<number> {
  const { contexto, motor, mapa } = tela;
  if (!contexto) return 0;
  const lista = await doMotor(() => motor.cliente.listarArquivos(contexto.raiz, { competencia: contexto.competencia, obrigacao: "icms_ipi", cnpj: tela.estabelecimento?.cnpj, limite: 100 }));
  if (lista.erro !== null) return 0;
  const visiveis = new Set(mapa.visiveis.map((e) => e.cnpj));
  return nuncaPreValidados(lista.dados.itens.filter((a) => visiveis.has(a.cnpj))).nunca;
}
