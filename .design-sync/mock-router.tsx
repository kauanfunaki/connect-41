import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

const mockRouter = {
  back() {},
  forward() {},
  refresh() {},
  push() {},
  replace() {},
  prefetch() {},
};

// `useSearchParams()` devolve null sem este contexto, e as peças de filtro
// (`FiltrosDaTela`, a navegação sem recarregar) leem `.toString()` dele.
const semParametros = new URLSearchParams();

export function MockRouterProvider({ children }: { children: React.ReactNode }) {
  return (
    <AppRouterContext.Provider value={mockRouter}>
      <PathnameContext.Provider value="/">
        <SearchParamsContext.Provider value={semParametros}>{children}</SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
