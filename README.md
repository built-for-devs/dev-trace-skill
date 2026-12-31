<h1 align="center">Dev Trace</h1>

<p align="center">
  Turn an email address into a cited public profile, with a confidence score and a source on every field.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#the-waterfall">Waterfall</a> ·
  <a href="#spend">Spend</a> ·
  <a href="#install-as-a-skill">Install as a skill</a> ·
  <a href="https://github.com/built-for-devs/dev-trace">Python CLI</a> ·
  <a href="LICENSE">MIT</a>
</p>

---

Dev Trace is a Node command-line tool and an agent skill. Give it an email address and it runs a fixed sequence of public-source lookups, called a waterfall: validate the address, check Gravatar and the company's homepage, find the GitHub account, verify the address with Hunter, and then add company and person detail from paid providers if you have keys for them. It returns one JSON profile. Each field records its value, its confidence, and the sources that produced it.

It is for people doing prospect or signup research who have an address and want to know who it belongs to, from public sources only. It is a separate implementation from the [Python CLI, dev-trace](https://github.com/built-for-devs/dev-trace). The two differ in flags, layers, cost behavior and JSON shape. See [How it differs from dev-trace](#how-it-differs-from-dev-trace).

A few rules hold for every run:

- **Free without keys.** Validation, Gravatar, the homepage check and GitHub run with no keys. Each paid provider runs only when its key is set.
- **The deepest layer needs acceptance.** SixtyFour runs only with `--deep`, a SixtyFour key, an acceptance (see [Acceptance](#acceptance-for-sixtyfour)), and an address whose domain has an MX record.
- **Labelled matches.** `match_status` is `verified`, `probable` or `unverified_candidates`. Check `sources` and `conflict` before you rely on a field.
- **No invented fields.** A field appears only when a source returns it.

## Quick start

1. Install Node 18 or newer. The engine uses only Node built-ins. It was checked on Node 18.20.8 and 24.2.0.

2. Clone the repository. There is nothing to install.

   ```bash
   git clone https://github.com/built-for-devs/dev-trace-skill
   cd dev-trace-skill
   ```

3. Run a lookup. This example uses a domain that does not exist, so no source matches and no key is used:

   ```bash
   node scripts/dev-trace.mjs no-such-person@example.invalid --pretty
   ```

   To look up a real address, use one you are authorized to look up. The free layers will query Gravatar and GitHub about it.

4. Optional: add keys. See [Keys](#keys).

With no provider keys configured, the run above returns output like this (trimmed). It does not request `--deep`, so depth 5 and `sixtyfour_confidence` are absent:

```json
{
  "meta": {
    "email": "no-such-person@example.invalid",
    "depths_run": [0, 1, 2],
    "match_status": "unverified_candidates",
    "errors": ["domain: fetch failed"],
    "generated_at": "2026-11-28T22:49:58.480Z",
    "validation": { "syntax": true, "mx": false, "disposable": false }
  },
  "profile": {}
}
```

## The profile

Every field has the same shape:

```json
{ "value": "...", "confidence": 0.85, "sources": ["github"], "conflict": null }
```

- `confidence` is 0 to 1. When a second source returns the same value, the field keeps the higher confidence and adds the source.
- When a source returns a different value, the more confident value is kept as `value`. The other value is kept in `conflict`, with its sources. Only the first competing value is kept.
- `sources` lists the providers that returned the value, as strings.
- `conflict` is `null`, or an object with the competing `value` and its `sources`.

Several layers can set the same field. The merge rules above decide which value stays.

Which fields appear depends on which layers ran:

| Field | Set by |
|---|---|
| `name`, `location`, `avatar`, `social_<service>` | Gravatar (depth 1). Name and location also from GitHub, Hunter and SixtyFour. |
| `company_name`, `company_description`, `company_domain` | Homepage check (depth 1, company domains only). Also from GitHub, Tabstack, Hunter and SixtyFour. |
| `github_login`, `social_github`, `bio`, `website`, `github_public_repos`, `github_followers` | GitHub (depth 2) |
| `company_industry`, `company_size`, `company_location`, `company_social_<host>` | Tabstack (depth 3, company domains only) |
| `role`, `seniority`, `social_linkedin`, `social_twitter` | Hunter person enrichment (depth 4) |
| `bio` (cited, with `meta.bio_sources`) | Tabstack research |
| `phone`, `email_found` | SixtyFour (depth 5, with `--deep`) |

Gravatar sets one `social_<service>` field for each account on the profile. Tabstack sets `company_social_<host>` for each company link it returns. Google redirect links are dropped.

## The waterfall

Layers run in the order below and merge into one profile. Depths that the ceiling excludes and optional layers without a key may be absent from `meta`.

| Depth | Layer | Source | Key | Runs by default |
|---|---|---|---|---|
| 0 | validate | Syntax, MX lookup, disposable-domain list | none | yes |
| 1 | surface | Gravatar; homepage title and description for company domains | none | yes, if the ceiling is at least 1 |
| 1 | verify | Hunter email verifier | `HUNTER_API_KEY` | yes, if key is set |
| 2 | profile | GitHub: email search, public profile, languages, repository count | none (`GITHUB_TOKEN` raises rate limits) | yes, if the ceiling is at least 2 |
| 3 | enriched | Tabstack company extract (`/v1/extract/json`) | `TABSTACK_API_KEY` | yes, if key is set, for company domains |
| 4 | person | Hunter person enrichment (`/v2/people/find`) | `HUNTER_API_KEY` | yes, if key is set |
| 5 | deep | SixtyFour people intelligence | `SIXTYFOUR_API_KEY` | only with `--deep` (see [Acceptance](#acceptance-for-sixtyfour)) |
| bio | synthesis | Tabstack research (`/v1/research`), cited | `TABSTACK_API_KEY` | yes, if key is set and a name was found, unless `--no-bio` |

`--max-depth N` sets the ceiling for depths 0 to 4. The default is 4. It does not limit the bio step or depth 5. `DEV_TRACE_MAX_DEPTH` sets the same ceiling from the environment, and the flag overrides it.

Depth 1's homepage check and depth 3 (Tabstack company extract) do not run for free-mail domains. The bio step has no domain check. It runs for a free-mail address too, as long as a name was found. A name can come from Gravatar, GitHub, Hunter or SixtyFour.

## Spend

Free layers make requests to Gravatar, GitHub and DNS. The paid providers are Hunter, Tabstack and SixtyFour. Credit costs below are the vendors' published figures, checked 2026-11-28. Dollar amounts depend on your plan, so check the vendor page before you budget.

| Call | Runs when | Published cost |
|---|---|---|
| Hunter email verifier | `HUNTER_API_KEY` set, depth 1 or higher | 0.5 credit per call |
| Hunter people find | `HUNTER_API_KEY` set, depth 4 (default ceiling) | 0.2 credit per call |
| Tabstack company extract | `TABSTACK_API_KEY` set, depth 3 (default ceiling), company domain | 50 credits per call (Extract JSON) |
| Tabstack bio research | `TABSTACK_API_KEY` set, a name found, not `--no-bio` | 250 credits (`fast`), 350 (`balanced`). Tabstack's published table does not list `deep` or `max`. |
| SixtyFour people intelligence | `--deep`, `SIXTYFOUR_API_KEY`, acceptance, MX record | Per row, by tier: `low` 1 credit (the default), `medium` 20, `high` 40 |

Tabstack notes that Research may run a variable number of actions per task. A bio can therefore cost more than the listed figure. SixtyFour deducts credits as paid work completes.

For one default run with all three keys, a corporate address and a name found upstream, the published per-call costs add up to 300.7 credits: 0.5 for verification, 0.2 for person enrichment, 50 for the company extract and 250 for a `fast` bio. A `--deep` pull is extra.

Plans: Hunter's free plan includes 50 credits a month. Tabstack gives new accounts 10,000 free credits.

To run with no vendor spend, leave `HUNTER_API_KEY`, `TABSTACK_API_KEY` and `SIXTYFOUR_API_KEY` unset in the environment and in both `.env` locations. A depth ceiling alone is not a spending cap. Hunter runs at depth 1, and the bio step and `--deep` are gated separately.

## Acceptance for SixtyFour

`--deep` runs the SixtyFour layer only when all of these hold:

1. `--deep` is on the command line.
2. `SIXTYFOUR_API_KEY` is set.
3. Either `DEV_TRACE_ALLOW_DEEP` is set to `1`, `true`, `yes` or `on` (in any case), or the run is interactive and the person confirms the prompt with `y` or `yes`. The prompt only appears when stdin and stderr are both terminals.
4. The domain is not on the disposable list, and it has an MX record.

If you pass `--deep` without the key or acceptance, or the address fails the domain check, no SixtyFour request is made. The reason is recorded in `meta.errors`.

Once the request is made, the engine submits a people-intelligence job and polls its status every 10 seconds, for up to 12 minutes. The job receives the address and any name, title, company, location and LinkedIn URL already found. The `--tier` flag sets the research depth.

`--max-depth` does not block depth 5. Setting `--max-depth 0` with `--deep` still runs SixtyFour if the conditions above hold.

## Keys

Every key is optional. Set only the ones you have. The engine reads a `.env` file from the skill root or from `scripts/`, or it reads the environment. `.env` is gitignored.

```bash
cp .env.example .env    # then add the keys you have
```

| Variable | Unlocks |
|---|---|
| `GITHUB_TOKEN` | Higher GitHub rate limit (60 requests an hour without a token, 5,000 with one). Also enables the contribution count. |
| `HUNTER_API_KEY` | Depth 1 verification and depth 4 person enrichment |
| `TABSTACK_API_KEY` | Depth 3 company extract and the cited bio |
| `SIXTYFOUR_API_KEY` | Depth 5, with `--deep` and acceptance |
| `DEV_TRACE_ALLOW_DEEP` | Standing acceptance for depth 5. See [Acceptance](#acceptance-for-sixtyfour). |
| `DEV_TRACE_MAX_DEPTH` | Default ceiling for depths 0 to 4 |

Get keys from [github.com/settings/tokens](https://github.com/settings/tokens?utm_source=dev-trace-skill&utm_medium=github&utm_campaign=skill), [hunter.io/api-keys](https://hunter.io/api-keys?utm_source=dev-trace-skill&utm_medium=github&utm_campaign=skill), [tabstack.ai](https://tabstack.ai/?utm_source=dev-trace-skill&utm_medium=github&utm_campaign=skill) and [sixtyfour.ai](https://sixtyfour.ai/?utm_source=dev-trace-skill&utm_medium=github&utm_campaign=skill).

## Usage

```bash
node scripts/dev-trace.mjs <email> [options]
```

| Option | Effect |
|---|---|
| `--pretty` | Indent the JSON |
| `--json <path>` | Write the JSON to a file and print a confirmation to stderr |
| `--max-depth N` | Ceiling for depths 0 to 4. Default 4, or `DEV_TRACE_MAX_DEPTH` if set. |
| `--deep` | Run depth 5 (SixtyFour), subject to [Acceptance](#acceptance-for-sixtyfour) |
| `--tier low\|medium\|high` | SixtyFour research tier. Default `low`. |
| `--no-bio` | Skip the Tabstack research bio |
| `--bio-mode fast\|balanced\|deep\|max` | Tabstack research mode for the bio. Default `fast`. |

## Output

`meta` describes the run. `profile` holds the fields.

- `depths_run` lists the numbered depths that ran. A depth can run and still find nothing.
- `match_status`:
  - `verified` when Hunter reports the address as valid or deliverable. This is a mailbox check. The engine sets the identity flag from the same Hunter result, so a deliverable address reads `verified` even when no GitHub, Gravatar or person match was found. Check `profile` before you rely on it.
  - `probable` when an identity was found from Gravatar, GitHub, Hunter person enrichment or SixtyFour, and Hunter did not confirm the address.
  - `unverified_candidates` otherwise.
- `verification` holds Hunter's status, result and score when Hunter responds.
- `errors` lists recorded provider failures (for example, a GitHub HTTP 503) and explicit skips such as `--deep` without a key. `rate_limited` lists providers that reported throttling. Empty lists are omitted; a provider failure does not stop the waterfall.
- `bio_sources` lists the URLs the Tabstack bio cites.
- `generated_at` is the run's timestamp.

Treat an unverified match as a candidate, not a confirmed identity. The output contains the address you looked up. Keep it private.

## Privacy

- **Gravatar** receives the SHA-256 hash of the lowercased address in the URL.
- **GitHub** receives the address in an email search. The engine takes the first public account it returns for that search.
- **Hunter** receives the address for verification and for person enrichment.
- **Tabstack** receives the company's domain as an `https://` URL for the extract. The bio request includes the address in its text, as well as the name, company and role it has found.
- **SixtyFour** receives the address and any name, title, company, location and LinkedIn URL already found. Only run it on addresses you are allowed to send to that vendor.

## Install as a skill

Dev Trace is a self-contained skill folder. Clone it into the directory your agent loads skills from:

```bash
git clone https://github.com/built-for-devs/dev-trace-skill ~/.claude/skills/dev-trace
```

For Claude Code that is `~/.claude/skills/` for every project, or `.claude/skills/` for one project. The agent reads `SKILL.md` and runs the engine.

Or install it from the Claude Code plugin marketplace:

```bash
/plugin marketplace add built-for-devs/dev-trace-skill
/plugin install dev-trace@built-for-devs
```

The plugin manifest validates with `claude plugin validate .`, which finds the `dev-trace:dev-trace` skill.

## Using with other agents

Any agent that can run a shell command can run the engine. Claude Code reads `SKILL.md`. Agents that read `AGENTS.md` should use that file. It has the same cost policy and usage notes for agents other than Claude Code.

## Headless and autonomous use

The engine needs no `.env` file when keys come from the environment. Set the keys however your platform injects secrets.

- **SixtyFour needs a key and acceptance.** If the key is missing or the cost has not been accepted, `--deep` is skipped and the reason is recorded in `meta.errors`. Setting `DEV_TRACE_ALLOW_DEEP=1` in an environment accepts the SixtyFour cost for every run in that environment.
- **Cap the default depth.** `DEV_TRACE_MAX_DEPTH=2` stops the numbered layers at depth 2, so Tabstack company extract and Hunter person enrichment do not run. Hunter verification still runs at depth 1 when its key is set. The Tabstack bio is not limited by this setting, so use `--no-bio` or unset `TABSTACK_API_KEY` to stop it.
- **Output** goes to stdout unless you pass `--json <path>`. See `meta.errors` and `meta.rate_limited` for recorded provider failures, skips, and rate limits.
- **Runtime** needs Node 18 or newer.

## How it differs from dev-trace

Both tools implement the same waterfall idea. They are maintained separately, and a fix in one does not reach the other.

| | [dev-trace](https://github.com/built-for-devs/dev-trace) (Python) | dev-trace-skill (this repo) |
|---|---|---|
| Runtime | Python 3.10 or newer. Needs `requests`. `python-dotenv` loads `.env`, and `dnspython` enables MX checks; both are optional at runtime. | Node 18 or newer. No dependencies. |
| Invocation | `python3 trace.py <email>` | `node scripts/dev-trace.mjs <email>`, or a Claude Code skill |
| Hunter person enrichment | Not implemented | Depth 4 |
| Tabstack bio (`/research`) | Not implemented | Runs when a name is found, unless `--no-bio` |
| SixtyFour | Depth 4. Runs on every default run with a key. No flag, prompt or MX check. | Depth 5. Runs only with `--deep`, plus acceptance and an MX record. |
| Gravatar lookup | MD5 of the address | SHA-256 of the address |
| Ceiling variable | None | `DEV_TRACE_MAX_DEPTH` |
| Output | Field envelope with `conflicts` as a list. `meta.depths` is a map. | Field envelope with `conflict` as one object or `null`. `meta.depths_run` is a list. Sources are strings. |
| Writes files | No | Yes, with `--json <path>` |

If you need one behavior, check the table before you assume the other tool does the same thing.

## Vendor status

The Hunter request shapes match Hunter's published API. The Tabstack and SixtyFour request shapes have not been run against a live key. Tabstack's documentation lists `/extract/json` and `/research`, which the engine uses, but the `/v1` base path is not confirmed. SixtyFour's documentation shows `POST /v1/people/intelligence` with an `x-api-key` header and a `wait_seconds` field. This engine instead submits to `/people-intelligence-async` and polls `/job-status/<id>`. That path was not confirmed against SixtyFour's reference, so check it before you rely on depth 5 output.

## Development

There is no install step and no dependency. Before you open a pull request, check the engine's syntax, run the tests and run a no-key lookup. The tests stub DNS and `fetch`, so they need no network and no keys:

```bash
node --check scripts/dev-trace.mjs
node --test
node scripts/dev-trace.mjs no-such-person@example.invalid --pretty
```

Layout:

```
scripts/dev-trace.mjs          the engine: waterfall, merge rules, paid layers
scripts/dev-trace.test.mjs     tests, with DNS and fetch stubbed
scripts/disposable-domains.txt disposable-address domains (depth 0)
scripts/free-providers.txt     free-mail domains (skipped for company lookups)
SKILL.md                       skill description for Claude Code
AGENTS.md                      instructions for other agents
.env.example                   key template (values empty)
.claude-plugin/                plugin and marketplace manifests
```

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Keep the engine dependency-free: Node built-ins only. Every new layer needs a key gate and a cost label in the README and in `AGENTS.md`.

## Security

Report security issues privately. See [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).

Hunter, Tabstack, SixtyFour and GitHub are independent services. Bring your own keys and accounts.
