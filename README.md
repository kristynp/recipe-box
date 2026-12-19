# Recipe Box

[![CI](https://github.com/kristynp/recipe-box/actions/workflows/ci.yml/badge.svg)](https://github.com/kristynp/recipe-box/actions/workflows/ci.yml)

A phone-first recipe app. Its main idea: **every step shows the amounts it needs**, so while you cook you never scroll back up to the ingredient list.

> Work in progress. See the build order in [`CLAUDE.md`](CLAUDE.md).

## Planned features

- **Amounts in every step.** Steps mark the ingredients they use (`Whisk {flour} and {salt}`), and the app shows "Whisk **2 cups flour** and **1 tsp salt**".
- **Cook mode** for the phone: large text, one step at a time, the screen kept awake, and checkboxes for ingredients and steps.
- **Paste a recipe** and the app splits it into ingredients and steps for you to check.
- **Change servings** and every amount updates, including those inside steps.
- **Synced** between phone and laptop through your own private GitHub repo, and usable offline.

## Accessibility and performance

The app targets **WCAG 2.2 AA**, with automated [axe](https://github.com/dequelabs/axe-core) checks in every component test. CI enforces a JavaScript size budget (150 KB gzipped) to keep the first load fast on a phone.

## How it's built

Built with [Claude Code](https://claude.com/claude-code) using a write → review → fix loop. An **implementer agent** ([`.claude/agents/implementer.md`](.claude/agents/implementer.md)) builds each change with its tests, and a separate **code-reviewer agent** ([`.claude/agents/code-reviewer.md`](.claude/agents/code-reviewer.md)) reviews it against the rules in [`CLAUDE.md`](CLAUDE.md). The agent that writes a change never approves it. I set the direction, make the product decisions and approve every commit.

## Running it locally

Requires Node.js (see `.nvmrc`).

```bash
npm install
npm run dev        # start the app
npm test           # unit and component tests
npm run typecheck  # TypeScript
npm run lint       # oxlint
npm run build && npm run size   # production build and size budget
```

## License

[MIT](LICENSE)
