# Contributing to Dev Trace

Thanks for helping. Dev Trace is one engine, `scripts/dev-trace.mjs`, plus the skill files that describe it. The Python CLI in [dev-trace](https://github.com/built-for-devs/dev-trace) is separate code. A change to the waterfall often needs a matching change there, or a note in the pull request saying why it does not.

## Ground rules

- **Zero dependencies.** The engine uses Node built-ins only. Do not add a `package.json` dependency or a vendored library.
- **Public data only.** A field must come from a public source. Do not add anything that needs a private account or scraped personal contact data.
- **Every paid layer is key-gated and cost-labeled.** A layer runs only when its key is set. It is listed with its published cost in `README.md` and in the cost policy of `AGENTS.md`.
- **Expensive layers need acceptance.** Any layer that costs more than a few credits per run must be opt-in, and must keep the acceptance check that `--deep` uses. A depth ceiling is not a spending control.
- **Never write a key to output or to a file.** That includes `meta`, `--json` output and error messages.

## Checks

There is no test suite yet. Before you open a pull request:

```bash
node --check scripts/dev-trace.mjs
node scripts/dev-trace.mjs no-such-person@example.invalid --pretty
```

For a change to a paid layer, also show the gate works. Run once with the key unset and once with it set, against a stubbed `fetch`, and say in the pull request which requests were made. Do not make a live paid request to check a change.

## Adding or changing a layer

1. Put the request and the merge in `scripts/dev-trace.mjs`, in the waterfall order. Use `addField()` so the merge rules apply.
2. Skip the layer when its key is missing, and record the skip in `meta` when that helps a reader.
3. Keep `meta.depths_run` accurate. Push the depth only when it ran.
4. Update the waterfall and Spend tables in `README.md`, the cost policy in `AGENTS.md`, and `SKILL.md` if the description changed.
5. If the skill description changed, run `claude plugin validate .` with Claude Code installed.

## Pull requests

- Use conventional commit messages: `feat:`, `fix:`, `docs:`, `chore:`.
- Describe what changed, the checks you ran, and any vendor request you could not verify against a live key.
- Do not commit `.env` or any file that contains a key.
