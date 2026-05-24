# QDS Anchor Extractor

Critical-path pipeline stage. Essay → Anchor[] → Scene Graph → Conductor → ElevenLabs → Remotion.

## Setup

```bash
pnpm install
export ANTHROPIC_API_KEY=sk-ant-...
```

## Run

```bash
pnpm extract --essay corpus/essays/essay-00-network-medicine.md
```

Second run hits cache (zero API spend). Cache lives at `.cache/anchors/<sha256>.json`.

## Test

```bash
pnpm test
```

## Architecture

```
Essay markdown + frontmatter
  → parseEssayMarkdown()        # src/anchorExtractor.ts
  → buildSystemPrompt()         # register-fidelity prompt
  → Anthropic API (claude-opus-4-7)
  → JSON parse
  → Zod validation (hard fail)
  → evidenceSpan verbatim check  # drops non-verbatim anchors
  → content-hash cache write
  → Anchor[]
```

## Anchor Schema

```typescript
{
  entity: string,              // PascalCase — "BacterialExtracellularVesicles"
  entityType: 'DefinedTerm' | 'Person' | 'Mechanism' | 'Finding' | 'Claim',
  coreClaim: string,           // ≤200 chars, one declarative sentence, essay register
  evidenceSpan: string,        // verbatim quote from essay
  corpusUri?: string,          // corpus.gengyveusa.com/terms/... for DefinedTerms
  beatWeight: number           // 0–1, taste-weighted importance for Conductor
}
```

## Anti-Slop Covenant

- Entity names preserve essay terminology in PascalCase. No flattening.
- coreClaim stays in essay register. No Wikipedia voice.
- evidenceSpan is exact substring of source. Non-verbatim anchors are dropped.
- Hard Zod validation. No silent coercion.

## Downstream

Output feeds Scene Graph (Zod schema exists) → Conductor (SedSim Beat pattern) → ElevenLabs → Remotion.
