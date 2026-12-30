# CLAUDE.md

Guidance for Claude Code in this repo. Everything here is loaded into every session, so keep it short: only rules that must always hold. Situational procedures belong in skills (`.claude/skills/`).

## Project

Recipe Box: a phone-first React + TypeScript (Vite) app for keeping recipes in one place. Its key feature: **every step shows the amounts of the ingredients it uses**, so a cook never has to scroll back to the ingredient list.

```bash
npm run dev        # start the app locally
npm test           # unit and component tests (Vitest)
npm run typecheck  # TypeScript, no emit
npm run lint       # oxlint
npm run build      # production build
npm run size       # performance budget, after a build
```

Node comes from nvm. If `npm` is not found, run `export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"` first in the same command.

A change is not done until `npm test`, `npm run typecheck` and `npm run lint` all pass (and `npm run build && npm run size` for UI changes).

## Domain rules

- A recipe has a title, a section, a type, servings, an optional source link, tags, notes, ingredients (amount, unit, name, optional note) and steps. The section (`status`) is Ideas or Tried and true: new recipes (added, pasted or copied from the sample) start in Ideas, and recipes saved before sections existed read as Tried and true (the user's decision). The type (`course`) is meal, dessert or beverage, and defaults to meal.
- Steps mark the ingredients they use with braces: `Whisk {flour} and {salt}`. A step can use part of an ingredient: `{sugar: 1/2 cup}`. When shown, each mark becomes its amount and name ("Whisk **2 cups flour** and **1 tsp salt**"). A mark that names no ingredient is shown as plain text and flagged in the editor, never dropped silently.
- Amounts are stored as exact numbers or fractions (no floating-point drift: 1/3 cup stays 1/3 cup). Scaling servings scales every amount, including amounts inside steps.
- Recipes get in by **pasting text**; the app splits it into title, ingredients and steps for the user to check. It suggests step marks where ingredient names appear; the user confirms each. The app never fetches, scrapes or copies web pages; a source link is stored only as a link, for credit. The one exception is recipe photos (below), found through the Wikimedia Commons API, which is not page scraping.
- A recipe photo is either the user's own, uploaded from their device, or one from Wikimedia Commons (the user's decision). An own photo is always re-encoded small on the device (about 224px square JPEG), which strips EXIF and GPS data; it is stored in the recipe, so it syncs only to the user's private repo, and it never goes into this public repo. Nothing about it is sent to Wikimedia.
- Commons photos are found through the Commons API only when the user presses Search, and added only when the user picks one. Only files marked public domain, CC0 or CC BY (any version; not BY-SA, NC or ND) are offered, with the license read from the API's metadata. CC BY photos show a visible credit (author, license, link to the Commons page). The chosen photo is downloaded small (about 224px square) and stored in the recipe, never hot-linked, so it syncs with the recipe and works offline (the user's decision).
- Sync: recipes live in the user's own **private** GitHub repo, one JSON file per recipe, through the GitHub REST API with a fine-grained token limited to that repo. The token is stored only in that device's browser, never in this repo, logs or error messages. A local copy keeps the app instant and usable offline; if a recipe changed on two devices, keep both: the newer edit keeps the title and the other is saved as a "(copy from other device)" recipe, so nothing is ever lost (the user's decision). All persistence and sync go through one storage module and one sync module.
- The app is public and holds no recipes of its own; any sample recipe must be original.

## Code conventions

- TypeScript strict mode. No `any`, no `@ts-ignore`.
- Pure logic lives in `src/lib/`, with unit tests. Components stay thin.
- Prefer small, focused files and plain readable code over clever abstractions.

## Accessibility (WCAG 2.2 AA, every view)

- Semantic HTML first (landmarks, one `h1`, headings in order, lists, real `<button>`/`<a>`). Use ARIA only when HTML can't express it.
- Every input has a visible `<label>`. Errors are text, tied to the field with `aria-describedby`, and never shown by color alone.
- Everything works by keyboard alone, in a logical order, with a clearly visible focus indicator.
- Contrast is at least 4.5:1 for text and 3:1 for UI parts and focus rings. Color is never the only way information is shown.
- Content that changes without a page load is announced through a polite live region or status role.
- Layout works at 320px wide and at 200% zoom without horizontal scrolling. Targets are at least 24×24px, and at least 44×44px for cook mode's own controls (the site-wide header and footer links keep the 24px minimum). Respect `prefers-reduced-motion`.
- Component tests include an automated axe check. Axe can't catch everything, so the reviewer also checks this list by reading the code.

## Performance

- JavaScript stays under 150 KB gzipped (`npm run size`, enforced in CI). Add a dependency only when it clearly earns its size.
- Nothing slow on first load: no blocking fetches before the recipe list shows (use the local copy first, then sync).

## Workflow

- For any change bigger than a small fix, use the `review-loop` skill: an implementer agent writes the change and a separate code-reviewer agent reviews it, until the reviewer approves. The agent that writes a change never approves it.
- Don't commit or push unless the user asks. Keep commits small and single-purpose.
- When finishing a task, briefly say which agents, skills or rules were used and why.

## Public repo

- This repo is public. Never commit personal details (real email addresses, phone numbers, street addresses, computer names, tokens, or personal documents), and never commit the user's recipes. Commit only with the GitHub no-reply email.
- Git hooks in `.githooks/` enforce this before each commit (enable once per clone with `git config core.hooksPath .githooks`); patterns to block live in `.git/info/private-patterns`, which is never committed. CI re-checks commit emails after a push, as a backstop.
- A Claude Code hook blocks `git commit` until test, typecheck and lint pass.

## Build order

1. Repo, tooling and rules.
2. Recipe view and cook mode with amounts in steps (original sample recipe).
3. Editor with ingredient marks.
4. Paste and parse recipe text.
5. GitHub sync.
6. Offline and home-screen install.
7. Scaling servings.
