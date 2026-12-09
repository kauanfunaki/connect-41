import { notFound } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Selo } from "@/components/ui/Selo";
import { PageContainer } from "@/components/shared/PageContainer";
import { getAuthContext } from "@/lib/auth/context";
import { getModuleDef, getModuleRoute } from "@/lib/module-catalog";
import { lerTelasEmManutencao } from "@/lib/manutencao/leitura";
import { modoQueVale, passaPelaManutencao, quandoNoAviso } from "@/lib/manutencao/regras";
import { isFullWrite } from "@/lib/auth/papeis";
import { AbrirTelaParaTestar } from "@/components/shell/TelasEmManutencao";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tela em manutenção" };

/**
 * O aviso de manutenção (13/11/2026). Ninguém chega aqui pelo menu: o proxy
 * mostra esta página no lugar da tela em manutenção, sem mudar o endereço
 * (`?tela=` diz qual é). O motivo e a previsão vêm do banco, frescos — a
 * lista do proxy pode estar alguns segundos atrás. A tela fica bloqueada para
 * todos: quem conserta (Tech e Super Admin) vê aqui o "Abrir para testar".
 *
 * O título no `PageHeader` desde 04/12/2026 (MEL-1068), como toda tela: era um
 * `<h1>` à mão no meio do cartão, com o disco da ferramenta em cima. O "em
 * manutenção" ficou no selo de atenção, na linha de meta; o cartão guarda o
 * motivo, as datas e as saídas.
 */
export default async function TelaEmManutencao({ searchParams }: { searchParams: Promise<{ tela?: string }> }) {
  const { tela } = await searchParams;
  const def = tela ? getModuleDef(tela) : undefined;
  if (!tela || !def) notFound();

  const ctx = await getAuthContext();
  const { telas } = await lerTelasEmManutencao(ctx.tenantId);
  const agora = new Date();
  // Só o bloqueio mostra o aviso: a tela em teste (04/12/2026, FUN-1038) abre
  // para todos — se o proxy ainda trouxe para cá, é a lista de segundos atrás.
  const aviso = telas.find((t) => t.moduleCode === tela && modoQueVale(t, agora) === "bloqueio");
  const endereco = getModuleRoute(tela) ?? `/setor/${def.sectorCode}/${tela}`;
  // A tela fica bloqueada para todos; quem conserta abre só para si, daqui.
  const conserta = passaPelaManutencao(ctx);
  const podeLiberar = isFullWrite(ctx.role);

  if (!aviso) {
    return (
      <PageContainer>
        <PageHeader
          title={`${def.label} já saiu da manutenção`}
          subtitle="A tela foi liberada (ou passou para teste) agora há pouco. Se o aviso aparecer de novo ao abrir, espere alguns segundos e tente outra vez."
          action={<Button href={endereco}>Abrir {def.label}</Button>}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title={`${def.label} está em manutenção`}
        subtitle="A Tech está corrigindo um problema nesta tela. Enquanto isso ela fica fechada, para ninguém trabalhar com informação errada. O que já foi lançado continua guardado."
        meta={<Selo tom="atencao">Em manutenção</Selo>}
      />

      <Card className="p-6">
        <div className="flex max-w-xl flex-col gap-5">
          {aviso.motivo && (
            <div className="rounded-md border border-border bg-surface-2 px-4 py-3">
              <p className="text-fs-1 font-medium text-fg-muted">O que está sendo corrigido</p>
              <p className="mt-1 text-body text-fg whitespace-pre-line break-words">{aviso.motivo}</p>
            </div>
          )}

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-border px-4 py-3">
              <dt className="text-fs-1 text-fg-muted">Em manutenção desde</dt>
              <dd className="mt-0.5 text-ui font-medium text-fg">{quandoNoAviso(aviso.desde, agora)}</dd>
            </div>
            <div className="rounded-md border border-border px-4 py-3">
              <dt className="text-fs-1 text-fg-muted">Previsão de volta</dt>
              <dd className="mt-0.5 text-ui font-medium text-fg">
                {aviso.previsao ? (
                  <>
                    {quandoNoAviso(aviso.previsao, agora)}
                    {aviso.previsao.getTime() < agora.getTime() && <span className="block text-fs-1 font-normal text-fg-muted">Passou do previsto: a Tech está terminando.</span>}
                  </>
                ) : (
                  "Sem previsão ainda"
                )}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2">
            <Button href="/home">Voltar ao início</Button>
            <Button href={endereco} variant="secondary">
              Tentar de novo
            </Button>
          </div>

          {conserta ? (
            <div className="border-t border-border pt-5">
              <p className="text-fs-2 text-fg-secondary leading-relaxed">
                Para conferir a correção antes de liberar, abra a tela só para você. Os setores continuam vendo este aviso, e ele
                volta para você também sempre que entrar de novo na tela.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <AbrirTelaParaTestar tela={tela} />
                {podeLiberar && (
                  <Button href={`/admin/setores?setor=${encodeURIComponent(def.sectorCode)}`} variant="ghost" size="sm">
                    Liberar a tela
                  </Button>
                )}
              </div>
            </div>
          ) : (
            // O administrador de fora da Tech (09/12/2026, FUN-1169) não abre a
            // tela bloqueada, mas continua liberando em Setores e módulos.
            podeLiberar && (
              <div className="border-t border-border pt-5">
                <p className="text-fs-2 text-fg-secondary leading-relaxed">
                  Só a Tech abre a tela enquanto ela está em manutenção. Quando a correção estiver pronta, libere em Setores e módulos.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button href={`/admin/setores?setor=${encodeURIComponent(def.sectorCode)}`} variant="ghost" size="sm">
                    Liberar a tela
                  </Button>
                </div>
              </div>
            )
          )}
        </div>
      </Card>
    </PageContainer>
  );
}
