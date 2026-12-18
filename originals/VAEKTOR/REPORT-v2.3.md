# VÆKTOR v2.3 — offline validation milestone

## Confirmed locally
- Node.js 22.16.0, TypeScript 5.8.3.
- All 8 existing regression suites passed.
- Strict TypeScript fixture passed (`tsc -p tsconfig.validation.json`).
- `npm pack` succeeded and package installed into an isolated temporary consumer using `npm install --offline --omit=dev`.
- Consumer loaded the installed package, executed WASM `exp` and typed batch `expBatchInto` successfully.
- `npm run validate:local` performs the complete sequence without GitHub or browser.

## Remaining blockers
- Actual Three.js runtime integration not executed.
- npm registry publishing not performed; package remains `private: true`.
- Strict type check uses an API fixture, not a complete downstream project or all generic inference cases.
- Commercial licence still a proposal.

## Commands
`npm run validate:local`
`npm run bench:typed`
`npm run bench:reference`
