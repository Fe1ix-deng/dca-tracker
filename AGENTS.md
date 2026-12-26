# Project guidelines

Long-term engineering guardrails for `dca-tracker` (all contributors and AI coding agents must follow without exception).

## UI copy

Avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.

## 1. Single-Cloud Architecture & Deployment Boundary

- Stack is strictly pure frontend **React 18 + Vite + Tailwind CSS** served together with **Cloudflare Workers** (`wrangler.jsonc`, static output in `dist/`).
- `/api/quotes` is handled solely by `cloudflare/worker.js` and `cloudflare/quotes.js`, calling Twelve Data directly via `env.TWELVE_DATA_API_KEY`.
- **Forbidden**: Re-introducing Vercel configuration or serverless routes (`vercel.json`, `api/*`), or hardcoding third-party proxy domains.

## 2. Local-First Data Safety & Atomic Persistence

- User portfolios and records are local-first in browser `localStorage` (`src/utils/storage.js`).
- All plan/record mutations, rebuilds, and backup imports **must** go through `persistPlanSave` (`src/utils/savePlanTransaction.js`) for multi-key atomic writes and rollback. Never bypass the transaction with ad-hoc split writes.
- Every `localStorage` access across the codebase—including `I18nProvider` (`src/i18n/index.jsx`), `ErrorBoundary` (`src/components/ErrorBoundary.jsx`), hooks, and utils—**must** be wrapped in `try/catch` with safe fallback behavior.

## 3. Modularity & Dependency Restraint

- Extract all financial engines, schedule/calendar generators, report card renderers, and draft/demo builders into standalone pure modules under `src/utils/` with dedicated unit tests (e.g. `xirr.js`, `vaBenchmark.js`, `calendarIcs.js`, `reportCardCanvas.js`, `demoPlan.js`, `newRoundDraft.js`), and keep new UI surfaces in standalone components under `src/components/`.
- **Forbidden**: Dumping complex new logic into `src/App.jsx` or `src/components/Settings.jsx`.
- **Forbidden**: Introducing heavy charting or DOM-screenshot libraries (such as `recharts` or `html2canvas`). Use lightweight native primitives (e.g. Canvas 2D at 2x resolution for PNG report export).

## 4. Bilingual Sync, Responsive Layout & Accessibility Red Lines

- Every user-facing UI or copy addition/change **must** update Chinese and English translations in `src/i18n/translations.js` (and keep `src/i18n/i18n.test.js` passing).
- Maintain **zero horizontal overflow** and **zero overlapping/occluded controls** at both desktop (`1440px`) and mobile (`390px`) viewports across both **light and dark themes**.
- After core screen or layout changes, verify desktop `1440px` and mobile `390px` (light & dark themes) in a real browser.

## 5. Verification, Secret Hygiene & Git Commit Gates

- Before committing, all four gates must pass cleanly:
  1. `npm run lint` (Biome: 0 errors, 0 warnings)
  2. `npm test` (Vitest unit & component suite)
  3. `npm run test:e2e` (Playwright E2E suite)
  4. `npm run build` (Vite production build)
- **Forbidden**: `git add -A` or `git add .` — always stage explicit file paths to avoid committing local scripts, `.env`, or verification artifacts.
- **Forbidden**: Executing `git push` unless explicitly instructed by the user.
- **Secret Hygiene**: Never commit `.env` or print/echo real secret values (such as `TWELVE_DATA_API_KEY`) in terminal output, logs, or responses.
