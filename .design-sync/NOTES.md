# design-sync notes — connect-41

## Repo shape

No Storybook, no build/dist step for `src/components` — this is the `package`
shape run in synth-entry mode (no real npm package, `pkg`/`globalName` are
synthetic).

**Scope since 2026-12-18 (decision 5, MEL-1473): `src/components/ui`,
`shared` and `shell` only.** `cfg.srcDir` is a list of those three dirs
(the fork reads it; the upstream schema is strict on key names, so the list
rides on the existing key). Until then the kit was the whole
`src/components` — 1,729 exports, ~1,500 of them domain screens (fiscal,
admin, kanban…) competing with the official pieces in the Claude Design
search, plus ~400 files that import server actions. Domain components and
everything else in `src/` (app pages, api routes, lib, generated Prisma
client) stay out on purpose — see "Re-sync risks".

## Known render warns

- None expected from the icon set anymore: `LockIcon`, `MailIcon`,
  `MessageIcon`, `PhoneIcon`, `UserIcon` (stroke-only SVGs the render check
  flagged as "paints nothing", a benign false positive) live in
  `components/login` and left the kit with the 2026-12-18 scope.

## Excluded files: whatever value-imports `@/app`

The fork drops, from the synth entry AND the component list, every file in
scope whose source has a value import from `@/app/…` (server actions, the app
router). `import type` doesn't count. On 2026-12-18 that is six files:
`shell/AppShell`, `shell/ChatDeIA`, `shell/FaixaDaTelaEmTeste`,
`shell/MeetingAlertOverlay`, `shell/NotificationBell` and
`shared/ProvedorDoCartaoDePerfil`. A new shell file that imports an action is
excluded on its own — no config line.

History: in July this was one `componentSrcMap: {"NotificationItem": null}`
line (the file no longer exists; the entry left the config on 2026-12-18), and
in September `KanbanItemDetail` (a server component, outside the scope now).
`componentSrcMap` is empty and was removed from the config; the fork still
honours `null` entries at entry-synthesis time if one is ever needed again.

A kept file that *imports* an excluded one (e.g. `CartaoDaPessoa` →
`ProvedorDoCartaoDePerfil`) still pulls it into the bundle through the import
graph. That is fine: the `serverActionsShim` in `bundle.mjs` stubs every
`@/app/…actions` specifier, so the action body never reaches the browser.

## Naming collisions

None left in scope. Until 2026-12-18 the kit carried `EmpresasDeleteButton`
and `PessoasDeleteButton` (both were one-line reexports of
`ui/DeleteButton` — deleted, imports point at `ui`), `AdminMenuDeMaisAcoes`
(renamed `MenuDaLinhaDoAdmin` in `admin/AcoesDoItem`) and `EntradaSelo` /
`EntradaCartao` (renamed `SeloDoSlide` / `CartaoDoSlide` in
`entrada/CarrosselDeEntrada`). The fork's `scanExportsByFile` aliasing stays
as a guard: a future same-name export across ui/shared/shell gets a
parent-dir prefix instead of silently vanishing from `window.Connect41`.

## Forks (`.design-sync/overrides/`)

- `source-kit.mjs` — still needed: `srcDir` as a list (the scope), the
  `@/app` exclusion, the `componentSrcMap:null` entry filter, collision
  aliasing and the `MockRouterProvider` injection (see "Windows-specific build
  plumbing" for why `cfg.extraEntries` can't do it). Declared in
  `cfg.libOverrides`.
- `bundle.mjs` — broadens esbuild's `define` from the upstream
  `process.env.NODE_ENV`-only key to a full `process` object shim, and
  carries the `serverActionsShim` (see "Rebuild de 2026-09-10"). Real
  `next/link`/`next/navigation` runtime code gets bundled (not just types),
  and reads many `process.env.__NEXT_*` flags the narrow define never
  matched; browsers have no `process` global at all, so every unmatched read
  threw `ReferenceError` and broke literally every preview (100% render
  failure) until this fix. The `@ds-bundle` header / manifest contract in
  `bundleToIife`/`stampHeader` is untouched.
- `mock-router.tsx` (not a lib fork, the provider) — app router, pathname and,
  since 2026-12-18, an empty `SearchParamsContext`: `useSearchParams()`
  returns null without it, and `FiltrosDaTela` / the no-reload navigation
  call `.toString()` on it.

## Previews (2026-12-18)

Deleted: the 12 orphans whose component no longer exists (`AccessRequestForm`,
`AuthField`, `AuthShell`, `CustomFieldsSection`, `DeleteFieldButton`,
`HandoffActions`, `MessageIcon`, `PasswordField`, `PhoneIcon`,
`ToggleActiveButton`, `UserIcon`, `WorkspaceSwitcher`), and the 13 whose
component left the kit with the scope — domain (`EmpresaForm`,
`EmpresasTable`, `HandoffForm`, `ItemForm`, `KanbanBoard`, `LockIcon`,
`MailIcon`, `PessoaForm`, `PessoasTable`, `TagToggleList`,
`UsuariosTable`) or excluded for importing `@/app` (`AppShell`,
`NotificationBell`). Their `cfg.overrides` entries went with them.

Written: the pieces the screen recipes use (`docs/DESIGN-SYSTEM-RECEITAS.md`)
— `PageHeader`, `Selo`, `Aviso`, `FormFooter`, `Modal` (own 900x560
viewport, it is a fixed overlay), `FiltrosDaTela`, `SecaoDaTela` (with
`ParesRotuloValor`), `CascoDaTabela` (with `TabelaPadrao`,
`CabecalhoDeAcoes`, `TextoDaCelula`, `EmptyState`) and `FaixaDeTotais`.
Rewritten from drifted props: `CampoForm` (it was the old admin custom-field
form; `ui/CampoForm` is the label/help/error wrapper), `ProfileMenu` (it
lacked the required tenants/sectors props) and `BulkActionBar` (raw
`<button>` with `text-[12px]` → `Button`). Previews follow the same rules as
the app: role `text-*`, tokens, Tailwind scale — no fixed size or colour.

None of this is graded by a real sync run yet: **the next `/design-sync` must
rebuild** (compile-css, staging `node_modules`, bundle) and grade the new
previews.

## CSS: compiled, not raw-copied

`cssEntry` points at `.design-sync/.cache/compiled-globals.css`, NOT the raw
`src/app/globals.css`. The raw file starts with `@import "tailwindcss";` —
Tailwind v4's own PostCSS plugin syntax, not a real stylesheet import — so
copying it verbatim shipped a stylesheet that referenced a non-existent
`tailwindcss` file and defined zero real utility classes. `.ds-sync/compile-css.mjs`
runs the file through the repo's own `@tailwindcss/postcss` (the same plugin
`postcss.config.mjs` uses) to produce a real compiled stylesheet with actual
`--c41-*` token definitions and utility classes. **Re-sync must re-run this
compile step** (`node .ds-sync/compile-css.mjs`) before the converter if
`globals.css` changed — the cached compiled file does not auto-update.

## Windows-specific build plumbing (re-sync must redo this)

This repo's own directory (`src/generated/prisma`) is regenerable Prisma
output but NOT what caused the original build to fail — see below for the
actual cause. None of this is about that; it's about how `--node-modules` is
pointed for synth-entry mode on Windows:

- **`--node-modules` must NOT point at the repo's own `node_modules` with a
  junction back to the repo added inside it.** Early attempts placed a
  `node_modules/connect-41 -> <repo root>` junction directly inside the real
  `node_modules/`, which creates a filesystem cycle (repo root contains
  `node_modules`, which contains a junction back to repo root). A recursive
  `.d.ts` glob in `lib/dts.mjs`'s `exportedNames`/`findTypesRoot` (falls back
  to scanning the whole `pkgDir` when no `types`/`dist` field exists — true
  here) recurses into that cycle and OOMs Node (~4GB heap, ~5 min to crash).
  **Fix**: stage an external `node_modules`-named directory OUTSIDE the repo
  (this run used the Claude scratchpad temp dir) containing junctions to
  `react`, `react-dom`, `@types` (from the real `node_modules`) and a
  `connect-41` junction to the repo root. This directory must be literally
  named `node_modules` (not any other name) — esbuild's bare-import
  resolution for `vendorReact` depends on the parent-of-resolveDir's own
  `node_modules` lookup landing back on itself, which only works if that's
  the literal folder name.
- **Side effect**: `dirname(--node-modules)` lives outside this repo's git
  tree, so `gitWorkspaceRoot()` can't find `connect-41/.git` walking up from
  there — `cfgPath()`'s workspace-root containment check then skips
  `tsconfig` (the custom `tsconfigPathsPlugin`) and `guidelinesGlob`
  (harmless — `docs/` here is unrelated planning docs, not design
  guidelines, so skipping it is actually correct). The custom tsconfig paths
  plugin being skipped is NOT a problem in practice: esbuild has its own
  native tsconfig `paths`/`baseUrl` discovery (separate from the custom
  plugin) that walks up from each real source file and finds the true
  `tsconfig.json` through the junction via ordinary forward directory
  traversal (which junctions handle fine — only the *upward*, cycle-prone
  walk was the problem). Verified empirically: `@/...` aliased imports
  (`@/components/shared/BulkActionBar` etc.) are correctly inlined in
  `_ds_bundle.js`, not left as unresolved `require()` calls.
- The staging `node_modules` dir is NOT committed (it's outside the repo
  entirely) — a re-sync on a fresh machine must recreate it before running
  the converter. See the `--node-modules` path in the build commands below.

## Fidelity gaps closed (2026-07-04)

_Historical: the Login previews below (`AuthShell`, `GlobalSearch` aside) left the kit on 2026-12-18._

The first sync only authored per-component previews — fine for isolated pieces,
but the 3 screens actually prioritized for the redesign (Login, Shell, Kanban)
need to be evaluated as *assembled screens*, not fragments. Two gaps fixed:

- `AuthShell.tsx` preview was only the two input fields — missing "Lembrar de
  mim", "Esqueceu a senha?", the submit button, and the "Solicitar acesso"
  footer link that the real `src/app/login/page.tsx` has. Rewrote it as a full
  composition (`Login` + `LoginComErro` variant) matching the real page.
- `GlobalSearch` (the topbar search — a core piece of the Shell screen) had
  **no preview at all**. Added `GlobalSearch.tsx` (standalone) — graded good.

**A re-sync must re-run the full build pipeline** (compile-css, bundle,
Windows node_modules staging as documented above) to pick these up — editing
just the `.tsx` preview source here does not by itself update what's live in
the claude.ai/design project.

## AppShell: initially a dead end, then extracted for real (2026-07-04)

_Historical: since 2026-12-18 `AppShell` imports server actions and stays out of the kit (see "Excluded files"); its preview and viewport override were removed._

First attempt: an `AppShell.tsx` preview composed `NavItem`/`SectorNavItem`/
`WorkspaceSwitcher`/`ThemeToggle`/`GlobalSearch`/`NotificationBell`/
`ProfileMenu` into a full sidebar+topbar screen mirroring
`src/app/(app)/layout.tsx`, with a matching `cfg.overrides.AppShell` viewport
entry. That did nothing in the package shape: `.design-sync/previews/<Name>.tsx`
only binds to a component actually exported from `src/components`, and there
was no real `AppShell` export — the layout composed these pieces inline,
never extracted into its own component — so the build silently dropped the
file and the override was inert. Removed both.

**Follow-up (same day):** extracted a real `src/components/shell/AppShell.tsx`
— a pure presentational component (sidebar + topbar, all the pieces above,
`children` slot for page content) taking every dynamic bit as props
(`tenantId`, `accessibleTenants`, `sectors`, `canOpenAdmin`, `unreadCount`,
`profileName`/`profileRoleLabel`/`profilePhotoUrl`). `src/app/(app)/layout.tsx`
now only fetches data (auth context, prisma) and renders
`<AppShell {...props}>{children}</AppShell>` — no visual JSX left inline
there. Re-authored the `AppShell.tsx` preview importing the real component and
re-added `cfg.overrides.AppShell` (`1280x800` viewport, same pattern as
`AuthShell`'s `1280x700`). **A re-sync must re-run the full build pipeline**
to pick this up — this is a real component now, so it should bind and render
like any other, but it hasn't been graded by an actual re-sync run yet as of
this note.

## Rebuild de 2026-09-10 — o que quebrou e como foi resolvido

Primeiro rebuild desde julho. O bundle estava marcado com
`ds-bundle/_ds_needs_recompile`; a recompilacao parou tres vezes, e nenhuma das
tres era a causa documentada antes.

**1. Server Actions arrastavam o servidor inteiro para o bundle.** Em julho isso
era UM componente (`NotificationItem`) e virou exclusao por config. Em setembro
eram catorze: qualquer componente client que **value-importa** uma action puxa
`@prisma/client`, o driver `mariadb`, `node:crypto`, `fs/promises`. Excluir os
catorze esvaziaria o design system justamente das telas que ele existe para
mostrar. Em vez disso, o fork `bundle.mjs` ganhou o plugin `serverActionsShim`:
todo especificador que casa `^@/app/.*actions$` para na resolucao e vira um
modulo CommonJS cujo `Proxy` responde qualquer nome exportado com uma funcao
async inerte. CJS e nao ESM porque a lista de nomes so existe em tempo de
execucao — com ESM o esbuild exigiria cada export declarado, e a lista muda a
cada action nova. A preview nunca chama a action (usa stub por contrato), entao
o corpo real nunca faz falta. O plugin entra ANTES do `tsconfigPathsPlugin`: o
`@/app/...` precisa ser interceptado como especificador, nao depois de virar
caminho de arquivo.

**2. `KanbanItemDetail` e server component.** Importa `getPrisma` direto — nao e
caso de shim, e nao tem o que fazer num bundle de navegador. Excluido por
`componentSrcMap`, pelo mesmo caminho do `NotificationItem`.

**3. Deriva de props no preview do `EmpresasTable`.** O preview passava
`statusStyle`; o componente hoje recebe `statusColor`. Indexar `undefined`
derrubava a arvore e o render check acusava `root empty` — que e a forma que
deriva de prop assume aqui. Reescrito com a `Row` atual (cliente, matriz,
regime, cidade, PF por CPF).

Resultado: build limpo, 283 componentes, `package-validate` sem erro. Os warns
que sobram sao os ja conhecidos (`LockIcon`/`PhoneIcon` thin, benignos) mais
`Badge`, que nao tem preview autorado — nenhum deles e novo.

**Previews orfaos** apontados pelo build e ainda nao tratados: `CampoForm`,
`HandoffActions` e `WorkspaceSwitcher` — os tres componentes deixaram de ser
exportados de `src/components`. Decidir entre reautorar ou apagar o preview.

## Re-sync risks

- The compiled CSS cache (`.design-sync/.cache/compiled-globals.css`) is
  gitignored and gets stale silently if `src/app/globals.css` changes —
  re-run `node .ds-sync/compile-css.mjs` before every rebuild, not just the
  first one.
- The external staging `node_modules` directory (see above) doesn't survive
  a fresh clone or a new machine — it must be recreated (4 junctions: react,
  react-dom, @types, and the repo itself) before `--node-modules` can point
  at it. Forgetting this reproduces either the vendorReact resolution error
  (wrong location) or the OOM (junction placed back inside the repo).
- `componentSrcMap`/collision-handling logic lives entirely in the
  `source-kit.mjs` fork — if design-sync ships a new upstream version of
  that adapter, diff it against the fork before adopting (per the base
  skill's fork-diff guidance) rather than blindly overwriting.
- Only `src/components/{ui,shared,shell}` is synced (`cfg.srcDir`, a list).
  A reusable piece that lives in a domain folder (e.g. `empresas/InfoRow` before
  it gave way to `ui/ParesRotuloValor`) is invisible to Claude Design until it
  moves to ui/shared — that is the point. Since 18/12/2026 (MEL-1473, lote 3)
  `shared/FiltroDaEmpresa` is in the kit; it imports `empresas/BotoesDoFoco` and
  `FaixaDoFoco`, which call Server Actions — the source-kit filter only sees
  direct `@/app` imports, so the `serverActionsShim` in the bundle has to cover
  this indirect one. Check it on the next sync.
- Authored previews use hand-written stub data/actions (server actions are
  never actually invoked in the static preview harness) — if real action
  signatures change, previews still compile (esbuild doesn't type-check) but
  may drift from the real prop contract silently. No automated check catches
  this; only re-reading the real usage sites on a future sync would.
