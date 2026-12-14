# LocalBusiness JSON-LD schema validator

A JSON-LD validator for local business websites that runs entirely in the
browser. Paste a page's HTML or a JSON-LD block, and it lists what Google
documents as required or recommended for LocalBusiness and its subtypes,
Service, FAQPage, Article, Dataset and the usual supporting types, in plain
words.

**Use it:** https://arc-affiliates.github.io/localbusiness-schema-validator/
Also on the ARC Affiliates website: https://arcaffiliates.com/tools/schema-validator/

Nothing is uploaded. The page loads one file, its own rules, and checks what
you paste on your own computer.

## What it checks

| Level | Meaning |
|---|---|
| error | A property Google documents as required is missing, or a value is invalid (broken JSON, a type that does not exist on schema.org, a Dataset distribution with no `contentUrl`). |
| warning | A recommended property is missing, or a value will likely be ignored (self-serving `aggregateRating`, an `http://` `@context`, script tags inside FAQ answers). |
| note | Good practice. |

It also reads every `<script type="application/ld+json">` block in pasted
HTML, expands `@graph`, and checks across nodes on one page: duplicate `@id`s
and different telephone numbers for the same business. Addresses, E.164
phones, geo ranges, opening hours, `sameAs` links and dates are checked field
by field.

It does not fetch URLs or run a page's JavaScript, and it is not Google's Rich
Results Test: it checks structure and documented requirements, not whether a
rich result will show.

## Files

- `docs/index.html`: the page (GitHub Pages serves `docs/`).
- `docs/schema-validator.js`: the validator. No dependencies, no build step.
- `docs/schema-rules.json`: required and recommended properties per type.
  Edit this file to change what is checked.

To host it yourself, copy the three files into one folder on any static host.

## Tests

```
node test/test.mjs
```

Node 18 or newer. The tests load the script in a sandbox and run it against
fixtures: a correct Plumber, missing address, non-existent types, self-serving
ratings, broken JSON and an `@graph` with conflicting phones.

## Why this exists

[ARC Affiliates](https://arcaffiliates.com/web-design/) builds websites for
local businesses as static HTML from a generator, with a JSON-LD graph on every
page. A missing address field, a phone number in the wrong format or a schema
type that does not exist quietly costs a page its structured data. These are
the checks we run on our own builds, packaged as a page anyone can use.

## License

MIT. See `LICENSE`.
