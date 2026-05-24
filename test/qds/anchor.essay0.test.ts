import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  _buildSystemPromptForTest,
  extractAnchors,
  parseEssayMarkdown,
} from '../../src/qds/anchorExtractor';
import { cacheKey, cacheRead, cacheWrite } from '../../src/qds/cache';
import { AnchorArraySchema, type Anchor } from '../../src/qds/schemas/anchor';

const ESSAY_PATH = join(
  __dirname,
  '../../corpus/essays/essay-00-network-medicine.md',
);

const ESSAY_RAW = readFileSync(ESSAY_PATH, 'utf-8');

const MOCK_ANCHORS: Anchor[] = [
  {
    entity: 'NetworkMedicine',
    entityType: 'DefinedTerm',
    coreClaim:
      'Diseases are perturbations of the human interactome and no perturbation is local.',
    evidenceSpan:
      'Diseases are perturbations of the human interactome — the complete map of molecular interactions within a cell — and no perturbation is local.',
    corpusUri: 'https://corpus.gengyveusa.com/terms/NetworkMedicine',
    beatWeight: 1.0,
  },
  {
    entity: 'Interactome',
    entityType: 'DefinedTerm',
    coreClaim:
      'The human interactome follows a scale-free topology with hub proteins.',
    evidenceSpan:
      'the human interactome follows a scale-free topology: a small number of hub proteins participate in hundreds of interactions, while most proteins interact with only a few partners',
    corpusUri: 'https://corpus.gengyveusa.com/terms/Interactome',
    beatWeight: 0.9,
  },
  {
    entity: 'Diseasome',
    entityType: 'DefinedTerm',
    coreClaim:
      'The diseasome links diseases to shared genes in overlapping network modules.',
    evidenceSpan:
      'the first diseasome — a bipartite network linking diseases to their associated genes — and revealed that diseases sharing genes cluster into overlapping modules',
    corpusUri: 'https://corpus.gengyveusa.com/terms/Diseasome',
    beatWeight: 0.8,
  },
  {
    entity: 'BacterialExtracellularVesicles',
    entityType: 'DefinedTerm',
    coreClaim:
      'Bacterial extracellular vesicles carry cargo that modulates host signaling.',
    evidenceSpan:
      'Bacterial extracellular vesicles — nano-scale lipid bilayer particles shed by gut microbiota — carry cargo that directly modulates host signaling pathways',
    corpusUri:
      'https://corpus.gengyveusa.com/terms/BacterialExtracellularVesicles',
    beatWeight: 0.7,
  },
  {
    entity: 'AlbertLászlóBarabási',
    entityType: 'Person',
    coreClaim:
      'Barabási demonstrated scale-free topology governs disease network behavior.',
    evidenceSpan:
      'Albert-László Barabási demonstrated that the human interactome follows a scale-free topology',
    beatWeight: 0.6,
  },
  {
    entity: 'Polypharmacology',
    entityType: 'Mechanism',
    coreClaim:
      'Polypharmacology modulates multiple nodes as networks route around single targets.',
    evidenceSpan:
      'Polypharmacology — designing ligands that modulate multiple nodes simultaneously — is the logical consequence of network medicine',
    beatWeight: 0.5,
  },
  {
    entity: 'ConnellyConjecture',
    entityType: 'Claim',
    coreClaim:
      'Every chronic disease is a network perturbation; diagnosis becomes subgraph classification.',
    evidenceSpan:
      'If every chronic disease is a network perturbation, then the taxonomy of disease is a taxonomy of perturbation patterns',
    beatWeight: 0.9,
  },
];

// ─── Frontmatter parsing ──────────────────────────────────────────────────

describe('parseEssayMarkdown', () => {
  it('extracts title, slug, and definedTerms from frontmatter', () => {
    const essay = parseEssayMarkdown(ESSAY_RAW);
    expect(essay.frontmatter.title).toBe(
      'Network Medicine: A Complexity-First Framework for Human Disease',
    );
    expect(essay.frontmatter.slug).toBe('network-medicine');
    expect(essay.frontmatter.definedTerms).toContain('NetworkMedicine');
    expect(essay.frontmatter.definedTerms).toContain(
      'BacterialExtracellularVesicles',
    );
    expect(essay.frontmatter.definedTerms).toHaveLength(5);
  });

  it('extracts body without frontmatter delimiters', () => {
    const essay = parseEssayMarkdown(ESSAY_RAW);
    expect(essay.body).toContain('# Network Medicine');
    expect(essay.body).not.toContain('---');
  });

  it('throws on missing frontmatter', () => {
    expect(() => parseEssayMarkdown('no frontmatter here')).toThrow(
      'YAML frontmatter',
    );
  });

  it('throws on missing required fields', () => {
    expect(() =>
      parseEssayMarkdown('---\ntitle: Foo\n---\nbody'),
    ).toThrow('slug');
  });
});

// ─── Zod schema ───────────────────────────────────────────────────────────

describe('AnchorSchema validation', () => {
  it('validates well-formed anchors', () => {
    const result = AnchorArraySchema.safeParse(MOCK_ANCHORS);
    expect(result.success).toBe(true);
  });

  it('rejects empty entity', () => {
    const bad = [{ ...MOCK_ANCHORS[0]!, entity: '' }];
    const result = AnchorArraySchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects beatWeight > 1', () => {
    const bad = [{ ...MOCK_ANCHORS[0]!, beatWeight: 1.5 }];
    const result = AnchorArraySchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects beatWeight < 0', () => {
    const bad = [{ ...MOCK_ANCHORS[0]!, beatWeight: -0.1 }];
    const result = AnchorArraySchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects invalid entityType', () => {
    const bad = [{ ...MOCK_ANCHORS[0]!, entityType: 'Widget' }];
    const result = AnchorArraySchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects empty array', () => {
    const result = AnchorArraySchema.safeParse([]);
    expect(result.success).toBe(false);
  });
});

// ─── Cache ────────────────────────────────────────────────────────────────

describe('content-hash cache', () => {
  it('produces deterministic hash for same inputs', () => {
    const h1 = cacheKey('essay', 'prompt', 'model');
    const h2 = cacheKey('essay', 'prompt', 'model');
    expect(h1).toBe(h2);
  });

  it('produces different hash when any input changes', () => {
    const h1 = cacheKey('essay', 'prompt', 'model-a');
    const h2 = cacheKey('essay', 'prompt', 'model-b');
    expect(h1).not.toBe(h2);
  });
});

// ─── System prompt ────────────────────────────────────────────────────────

describe('system prompt construction', () => {
  it('includes defined terms when provided', () => {
    const prompt = _buildSystemPromptForTest({
      title: 'Test',
      slug: 'test',
      definedTerms: ['NetworkMedicine', 'Interactome'],
    });
    expect(prompt).toContain('NetworkMedicine');
    expect(prompt).toContain('Interactome');
    expect(prompt).toContain('DefinedTerm');
  });

  it('omits defined terms block when none provided', () => {
    const prompt = _buildSystemPromptForTest({
      title: 'Test',
      slug: 'test',
    });
    expect(prompt).not.toContain('Defined terms in the corpus glossary');
  });
});

// ─── Extraction (mocked API) ──────────────────────────────────────────────

vi.mock('@anthropic-ai/sdk', () => {
  return {
    default: vi.fn(),
  };
});

const CACHE_DIR = join(process.cwd(), '.cache', 'anchors');

describe('extractAnchors', () => {
  beforeAll(() => {
    rmSync(CACHE_DIR, { recursive: true, force: true });
  });

  afterAll(() => {
    rmSync(CACHE_DIR, { recursive: true, force: true });
  });
  it('calls Anthropic API and returns validated anchors', async () => {
    const { default: MockAnthropic } = await import('@anthropic-ai/sdk');
    const mockCreate = vi.fn().mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify(MOCK_ANCHORS) }],
    });
    vi.mocked(MockAnthropic).mockImplementation(
      () =>
        ({
          messages: { create: mockCreate },
        }) as never,
    );

    const essay = parseEssayMarkdown(ESSAY_RAW);
    const result = await extractAnchors(essay);

    expect(result.anchors.length).toBeGreaterThanOrEqual(5);
    expect(result.cached).toBe(false);

    for (const anchor of result.anchors) {
      expect(essay.body).toContain(anchor.evidenceSpan);
    }

    expect(mockCreate).toHaveBeenCalledOnce();
  });

  it('verifies every evidenceSpan is verbatim from the essay', () => {
    const essay = parseEssayMarkdown(ESSAY_RAW);
    for (const anchor of MOCK_ANCHORS) {
      expect(
        essay.body.includes(anchor.evidenceSpan),
        `evidenceSpan for "${anchor.entity}" not found verbatim in essay`,
      ).toBe(true);
    }
  });

  it('returns cached result on second call with same inputs', async () => {
    const essay = parseEssayMarkdown(ESSAY_RAW);
    const systemPrompt = _buildSystemPromptForTest(essay.frontmatter);
    const hash = cacheKey(essay.raw, systemPrompt, 'claude-opus-4-7');

    cacheWrite(hash, MOCK_ANCHORS);

    const result = await extractAnchors(essay);
    expect(result.cached).toBe(true);
    expect(result.anchors).toHaveLength(MOCK_ANCHORS.length);
  });
});
