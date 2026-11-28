## What changed

## Checks

- [ ] `node --check scripts/dev-trace.mjs` passes
- [ ] A no-key run works, and no paid request was made
- [ ] For a paid layer: the gate was checked with the key unset and set, against a stubbed `fetch`
- [ ] README waterfall and Spend tables, `AGENTS.md` and `SKILL.md` updated where behavior changed
- [ ] No keys, tokens or personal addresses in the diff, the fixtures or the output
