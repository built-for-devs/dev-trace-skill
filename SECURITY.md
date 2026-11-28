# Security

## Reporting a vulnerability

Report security issues privately through GitHub: **Security → Report a vulnerability** on this repository. Please don't open a public issue.

Include what you found, how to reproduce it, and what it affects.

## Scope

In scope:

- A key written to output, to a `--json` file, to `meta`, or to an error message.
- A paid request that runs without its key, or a SixtyFour request that runs without acceptance.
- A request that sends an address or name to a host it is not meant to reach.
- Output that presents an unconfirmed identity as `verified`.

Out of scope: the accuracy of vendor data, and the rate limits, pricing or terms of third-party services.
