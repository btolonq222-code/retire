# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A "Die with Zero" retirement calculator: a single self-contained HTML page, `Die with Zero 退休試算.html`. It has no build step, package manager, tests or linter. To run it, open the file in a browser. The only external dependency is Google Fonts (Figtree, Noto Sans TC).

**Publishing:** the repo is `btolonq222-code/retire` on GitHub. Every push to `main` runs `.github/workflows/pages.yml`, which copies the page to `index.html` and deploys it to https://btolonq222-code.github.io/retire/. It also deploys the files that support offline use and installing the page as an app: `manifest.webmanifest`, `sw.js` (network-first service worker, registered only over https), `icons/` and `og.png` (the social preview image). Keep the source file name and that file list in sync with the workflow. If you change what the page needs offline, bump `CACHE` in `sw.js`. If `gh` is not on PATH, it is at `C:\Program Files\GitHub CLI\gh.exe`.

All user-facing text is in Traditional Chinese (Taiwan, `zh-Hant`), and amounts are in NT$ (元). Numbers are formatted with `fmt()` (`toLocaleString('zh-TW')`) and shown in 萬/億 units by `wan()`. New copy should match this language and tone.

## Structure of the file

- **CSS is split into several `<style>` blocks.** Each one sits right before the section it styles. Theme colors are CSS variables in `:root` that use `light-dark()`. Use those variables instead of hard-coded colors (the metro SVG is the exception: it sits on the blue header).
- **All JS is in one block-scoped `<script>{ ... }</script>`**, so nothing leaks to globals. Element lookups use `$(id)`. Any user text put into `innerHTML` goes through `esc()`. The one exception is a tiny script in `<head>` that applies the saved color theme (`dwz-theme`) before first paint.
- **Two modes:** `body.quick` hides every element with class `full` and shows `.qk`. Quick mode keeps its own 4 answers in `q` (stored under `dwz-quick`). `quickState()` turns them into a full state built from `SAMPLE` defaults, with every optional feature turned off. It never touches `st` until the user presses `#qGo`. The mode is stored under `dwz-mode`. First-time visitors (nothing saved, no share link) start in quick mode.
- **Input layout:** the basic blocks are always open. The optional features are `<details class="adv" id="d-key">` blocks, and `renderTags()` fills each summary tag (`#tg-key`). A new optional feature should follow the same pattern.
- **Settings file:** `#exp` / `#impF` export and import `{app:'dwz', ver:1, state, scenarios}`. On import, the state goes through `norm()`, and new scenarios are appended without duplicates.

### State and persistence

- `st` is one object. It holds the numeric fields in `NUMS`: `a0`, `R` and `L`; the checkbox flags in `CHK` (`pe`, `cp`, `gd`, `ci`, `tt`); the selects in `SEL` (`sf`, and `hx`, which is 0, 1 or 2); and the fields in `MONEY` and `PCT`. It also holds five arrays: `items` (expense lines `{n, v, p:'m'|'y', h}`, where `h` marks a medical expense), `ev` (one-off events `{n, a, v, t:'o'|'i'}`), `ex` (experiences `{n, a1, a2, v}`, each a yearly cost from age `a1` to `a2` inclusive), `gf` (gifts to children `{n, a, v, k}`, where `k` is the child's current age) and `an` (annuity insurance `{n, a, y, v}`: a fixed nominal monthly payout `v` from age `a` for `y` years, where 0 means until `L`). Annuity payouts are income after retirement; any received before `R` go into the bank as lump sums.
- `ex`, `gf` and `an` share the generic list UI driven by `LS` / `renderList()`. `items` and `ev` have their own handlers.
- The 勞保 claim-age table (`renderLa()`) calls `calc()` with a different `la` for each row.
- It starts from a `#s=` share link (`enc`/`dec`, base64url JSON), then `localStorage` under `KEY` (`dwz-seq-v1`), then `SAMPLE`. Saved scenarios are stored separately under `SKEY` (`dwz-scn-v1`).
- **`norm()` is the single entry point for outside state** (saved state, share links and scenarios). It fills missing fields and drops unknown ones. A field missing from an older save gets its neutral value from `OLD` (so old results don't change), or otherwise the value from `SAMPLE`.
- **To add a numeric field:** add it to `SAMPLE`, to `MONEY` (shown with thousands separators) or `PCT` (shown raw, which also covers ages such as `ia`, `p2a`, `la`), and give it a matching `id` input in the HTML. If its default would change results for existing saves, add a neutral value to `OLD`. Bump `KEY` only if the meaning of an existing field changes.

### Calculation

- `calc(s, R)` is a pure function that does the whole model for one retirement age `R`. `renderCmp()`, `renderLa()` and the scenario table call it again with other ages or states, so keep it side-effect free. It returns, among other things:
  - `T` (needed at retirement), plus `Tc` (with long-term care) and `T0` (without it)
  - `pmt` (first-year monthly saving), `fv`, `pre` (accumulation curve) and `rows` (yearly detail)
  - `P` and `Q` (your and your spouse's pension) and `H` (house)
  - the drawdown simulations: `avg`, `early`, `late`, and `care` (average returns plus long-term care)
- Each year `N[a]` holds three net withdrawals: `net` (the plan), `netC` (always including long-term care) and `net0` (never including it). Lump sums go in `E` through `add()`: events, experiences, gifts, 勞保 lump sums and the house sale.
- `penCalc(o)` models 勞保 (a CPI-linked annuity if there are ≥15 years of service, otherwise a lump sum) and 勞退 (a nominal annuity from the account balance) in one person's own ages. `pension()` calls it for you. `pension2()` calls it for the spouse and sets `d = a0 - sa` to convert the spouse's ages to yours.
- `house(s, R)`: if `hx = 1` (sell and downsize), it returns one nominal inflow at age `ha`. If `hx = 2` (reverse mortgage), payouts start at `max(ha, R)` and run for `ht` years. The monthly cash is net of interest; at most 1/3 of each payout goes to interest and the rest accrues on the loan.
- Monte Carlo (`mc`, `mcRate`, `draws`): 1,000 paths of lognormal annual returns, using a seeded PRNG (`rng(20261212)`) so the same inputs always give the same answer. It is costly, so `render()` only calls `schedMC()` (debounced at 150 ms), which then calls `runMC()`. `probOf()` caches success rates for scenarios.
- Guardrails (`gd`, using `guard()`): at the start of each year the balance is compared with the average-return plan path (`avg.pts` in `calc`; in `mcRate`, a plan rebuilt from each starting amount). A spending factor is multiplied by `1 ± gc` when the balance leaves the `± gb` band. The factor carries over to later years and is clamped to 0.5–1.5. Guardrails apply to `early`, `late` and the Monte Carlo, never to `avg` or `T`.

### Rendering

`render()` is the single place that recomputes `cur = calc(st, st.R)`. It updates the result card and calls `vis()` (shows or hides the optional panels), then every `render*()` panel function, and finally `save()` and `schedMC()`. Every input handler mutates `st` and calls `render()`. `renderItems()`, `renderEvents()` and `fillFields()` rebuild the input DOM only when needed (`fillAll()` on reset, a scenario load, or add/delete), so the user keeps focus while typing.

### Model conventions (must stay consistent with the "假設與提醒" text in the page)

- Annual rates are converted to monthly with `mr(x) = (1+x)^(1/12) - 1`.
- Spending inflates yearly from today's age at `inf`. Medical items (`h`) inflate at `mi` instead. Non-medical spending is scaled by phases (`p2` from age `p2a`, `p3` from age `p3a`). Other income (`inc` from age `ia`, and 勞保) inflates; 勞退 is fixed nominal. Income is subtracted from spending (floored at 0). Withdrawals are made at the start of each month.
- One-off events, experiences and gifts are in today's money, are inflated to their age, and are applied at the start of that year. Before retirement they come out of the bank balance.
- Couple (`cp`): spending and assets are household totals, and all ages are in your age. From your age `sd`, spending is multiplied by `sw` and the pension of whoever left (`sf`: 0 = spouse, 1 = you) stops. Survivor benefits are not modeled.
- Long-term care: for the last `cy` years, `cm` (in today's money, inflated at `mi`) is added. It counts toward `T` only when `ci` is set; otherwise it appears only in the `care` check.
- Before retirement, the investment and bank balances compound separately. A monthly saving is added at the end of each month and split by `share`. It grows `sg`% each year. After retirement the two balances are merged and grow at `rr`.
- `leg` (the amount to leave behind) is in today's money and is inflated to age `L`.
- Sequence-of-returns stress test (`rets()`): `c1` and `c2` are placed in the first two years (`early`) or the last two (`late`). The other years get a return chosen so the geometric average still equals `rr`. It needs at least 4 retirement years.
- Tax and 二代健保 (`tt`): `eff(s)` subtracts `drag(s) = dy × tx / 100` (in percentage points) from `ir` and `rr`. `calc()` applies it on entry, and the Monte Carlo applies it through `draws(eff(s))`. Text that shows the return rate should use `r.rrE` / `r.irE` (the after-tax rates), formatted with `fpct()`.
- Age constraints `a0 ≤ R < L` are enforced in `setAge()` (and in `norm()` for loaded state).

If you change the math, also update the explanatory strings in `renderSteps()`, the static "假設與提醒" list and the copy-to-clipboard text (`#copy` handler), since they describe the model in words.
