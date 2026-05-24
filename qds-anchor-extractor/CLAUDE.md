# QDS Anchor Extractor

## What this is

Stage 1 of the QDS (Quantified Documentary System) pipeline. Reads an essay (markdown + YAML frontmatter), extracts structured anchors via Anthropic API (claude-opus-4-7), validates with Zod, caches by content hash.

Pipeline: Essay → **Anchor Extractor** → Scene Graph → Conductor (SedSim Beat) → ElevenLabs → Remotion.

## Layout

```
src/
  schemas/anchor.ts    — Zod schema (AnchorSchema, AnchorArraySchema)
  anchorExtractor.ts   — parseEssayMarkdown, extractAnchors, system prompt
  cache.ts             — SHA-256 content-hash cache (essay + prompt + model)
bin/
  extract.ts           — CLI: pnpm extract --essay <path>
corpus/essays/         — essay markdown files (frontmatter: title, slug, definedTerms[])
.cache/anchors/        — cached extraction results (gitignored JSON)
test/
  anchor.essay0.test.ts — 17 tests (schema, cache, parse, extract with mocked API)
```

## Commands

- `pnpm extract --essay <path>` — run extraction (needs ANTHROPIC_API_KEY)
- `pnpm test` — run tests (mocked, no API key needed)
- `pnpm typecheck` — type-check

## Key contracts

1. **evidenceSpan must be verbatim.** Every anchor's evidenceSpan is verified as an exact substring of the essay body. Non-verbatim anchors are dropped with a warning.
2. **Hard Zod validation.** No silent coercion. Schema failures throw.
3. **Content-hash cache.** Hash = SHA-256(essay + systemPrompt + model). Cache hit = zero API spend.
4. **Register fidelity.** System prompt enforces Connelly Lexicon, Butters-Einstein voice. No Wikipedia flattening.

## Anti-slop rules (non-negotiable)

- Entity names are PascalCase of exact essay terminology. "bacterial extracellular vesicles" → `BacterialExtracellularVesicles`, never "harmful bacteria."
- coreClaim preserves essay register. One declarative sentence, ≤25 words.
- If you can't find a verbatim quote for evidenceSpan, drop the anchor entirely.

## Dependencies

- `@anthropic-ai/sdk` 0.95.0 — API calls
- `zod` 3.25.76 — schema validation
- `tsx` (dev) — TypeScript execution for CLI
- `vitest` (dev) — tests

## Extending

- To add new entity types: edit the `entityType` enum in `src/schemas/anchor.ts`
- To change the model: edit the `MODEL` constant in `src/anchorExtractor.ts`
- To adjust the system prompt: edit `buildSystemPrompt()` in `src/anchorExtractor.ts`
- To add new essays: drop markdown with YAML frontmatter (title, slug, definedTerms[]) in `corpus/essays/`
- Downstream consumers import `Anchor` type and `AnchorArraySchema` from `src/schemas/anchor.ts`
