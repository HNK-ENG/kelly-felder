# Kelly Felder — app shell and MFEs on Vite Module Federation

The Kelly Felder storefront, split into an app shell and three React micro
frontends. The shell is the Module Federation **host**; each MFE is a **remote**
that the shell loads at runtime and that also runs on its own.

| App           | Port    | Role                        | Owns the routes                                                |
| ------------- | ------- | --------------------------- | -------------------------------------------------------------- |
| `shell`       | `5173`  | host, navbar, footer, router | —                                                              |
| `product-mfe` | `30722` | remote, exposes `./App`     | `/`, `/30722/csc/…`, `/30722/fav`, `/30722/p/:productId`       |
| `cart-mfe`    | `30723` | remote, exposes `./App`     | `/30723/cart`, `/30723/checkout/…`                             |
| `user-mfe`    | `30724` | remote, exposes `./App`     | `/30724/login`, `/30724/login/verify`, `/30724/register`, `/30724/user` |

Each MFE's URL prefix is the port it runs on, so a path tells you which MFE
owns it. The shell stays on `5173`, Vite's default, because `8000` is the
backend API (`VITE_API_BASE_URL`).

## Running it

Node.js and npm are required.

```bash
npm run install:all   # install all four apps
npm run dev:all       # run all four dev servers
```

Then open <http://localhost:5173/>.

Or build and serve the built output, which is the configuration that matters
for federation:

```bash
npm run build:all
npm run preview:all
```

A single MFE, with no shell and nothing else running:

```bash
npm run dev:product   # or dev:cart, dev:user, dev:shell
```

`typecheck:all` and `lint:all` run across all four apps. Each app also has its
own `dev`, `build`, `preview`, `typecheck`, `lint` and `format` scripts.

## How the integration works

### The shell owns the only router

`shell/src/main.tsx` renders the single `<BrowserRouter>` on the page. No MFE
mounts a router of its own in federated mode — `react-router` is declared a
federation `singleton`, so a remote's `<Routes>`, `<Link>` and router hooks read
the shell's router context and the whole page shares one history. `react` and
`react-dom` are singletons for the same reason: one React, one renderer.

Each MFE's `src/main.tsx` provides its own `<BrowserRouter>`, and that file is
the standalone entry point only. It is never part of what the shell loads, which
is why the same `App.tsx` works in both modes.

### The shell decides which MFEs are on a page

`shell/src/shellRoutes.ts` maps each URL pattern to the MFEs to mount there, in
the order their regions appear on screen:

```ts
{ path: '/30723/cart', mount: [{ mfe: CART }, { mfe: PRODUCT, page: 'recommendation' }] }
```

`shell/src/MfeOutlet.tsx` matches the current URL against that list and renders
one `<section data-mfe="…">` per entry, each wrapping a `React.lazy` import of
that remote's `./App`. An MFE that is not listed produces no DOM node at all,
and the sections are keyed by MFE name rather than position, so an MFE that
stays mounted across a navigation keeps its node and its state.

Two independent decisions sit behind every page: the shell picks which MFEs
mount, and each MFE's own `<Routes>` picks what it renders for the URL.

### Pages one MFE contributes to another's route

Some routes show a page from an MFE that does not own the URL — the product
recommendations under the shopping bag, and the login and register forms inside
checkout. Those MFEs list such pages in `src/manifest.ts`, and the shell asks
for one by name through the exposed `App`'s `page` prop:

```ts
// product-mfe/src/manifest.ts
export const sharedPages = { recommendation: RecommendationAtCart }
```

With `page` set, the MFE renders that page directly and skips its own
`<Routes>`. The names in each manifest and in the shell's `PRODUCT_PAGES` /
`USER_PAGES` are one contract — change both sides together. `Mount` is a
discriminated union, so the config cannot ask an MFE for a page it does not
export.

### What each side configures

Every remote's `vite.config.ts`:

```ts
federation({
  name: 'productMfe',
  filename: 'remoteEntry.js',
  exposes: { './App': './src/App.tsx' },
  shared: { react: { singleton: true }, 'react-dom': { singleton: true }, 'react-router': { singleton: true } },
  dts: false,
})
```

plus `cors` and `origin` on the dev server, so the shell can fetch the remote
entry and its chunks cross-origin.

The shell's `vite.config.ts` lists the same three shared packages and points at
each remote entry by URL. With `dts: false` the host does not fetch generated
types from the remotes, so `shell/src/types/remotes.d.ts` declares the remote
module shapes instead.

### Styles

The shell loads the page-wide CSS once for every MFE: Tailwind's reset, the
fonts, and the design tokens as CSS variables on `:root`. Each remote has two
CSS files:

- `src/remote.css`, imported by the exposed `App.tsx`: only the remote's utility
  classes. The tokens are imported with `theme(reference)`, so the utilities
  read the shell's variables, with the token's value as a fallback.
- `src/index.css`, imported by `main.tsx` only: the reset, fonts and tokens, for
  running the remote on its own.

The tokens come from `@hnk-eng/design-tokens`
([HNK-ENG/kf-design-tokens](https://github.com/HNK-ENG/kf-design-tokens)),
installed straight from its public GitHub repository, pinned to a commit. npm 12
blocks git dependencies by default, so each app's `.npmrc` sets
`allow-git=root`. To change a token, change it in that repository, then update
the commit in all four `package.json` files and run `npm install`.

## Trade-offs

- The layout config lives in the shell. Adding a route, or changing the order
  MFEs appear in on an existing route, needs a shell deployment even when only
  one MFE changed.
- Remote URLs are hardcoded per environment in the shell's Vite config. A
  deployment needs them replaced, or moved behind a manifest.
- The MFEs share state through `localStorage` keys and `window` events
  (`cart:changed`, `favorites:changed`), not through federation. Those keys are
  a contract across all four apps — see `src/constants/cart.ts` and
  `src/constants/favorites.ts` in each.
