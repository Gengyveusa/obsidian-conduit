import Anthropic from '@anthropic-ai/sdk';

import { cacheKey, cacheRead, cacheWrite } from './cache.js';
import { type Anchor, AnchorArraySchema } from './schemas/anchor.js';

const MODEL = 'claude-opus-4-7';

export interface EssayFrontmatter {
  title: string;
  slug: string;
  definedTerms?: string[];
}

export interface EssayInput {
  frontmatter: EssayFrontmatter;
  body: string;
  raw: string;
}

function buildSystemPrompt(frontmatter: EssayFrontmatter): string {
  const definedTermsBlock =
    frontmatter.definedTerms && frontmatter.definedTerms.length > 0
      ? `\nDefined terms in the corpus glossary (use entityType "DefinedTerm" for these and set corpusUri to "https://corpus.gengyveusa.com/terms/<PascalCaseTerm>"):\n${frontmatter.definedTerms.map((t) => `- ${t}`).join('\n')}\n`
      : '';

  return `You are the QDS Anchor Extractor. Your job: read an essay and extract structured anchors — the load-bearing entities, claims, mechanisms, findings, and defined terms that a video script must faithfully represent.

REGISTER FIDELITY RULES (non-negotiable):
- Preserve the essay's exact register. Connelly Lexicon. Butters–Einstein voice. No Wikipedia flattening. No "may help support" hedging.
- coreClaim must be one declarative sentence, ≤25 words, in the essay's own voice.
- evidenceSpan must be a VERBATIM substring of the essay text. Copy-paste precision. If you cannot find an exact quote, do not fabricate one — omit that anchor.
- entity names use PascalCase for multi-word terms (e.g., "BacterialExtracellularVesicles", not "harmful bacteria").
- beatWeight reflects importance to the essay's argument arc: 1.0 = thesis-level, 0.1 = supporting detail.
${definedTermsBlock}
OUTPUT FORMAT:
Return a JSON array of anchor objects. No preamble, no markdown fencing, no commentary. Raw JSON only.

Each anchor object:
{
  "entity": "<PascalCase entity name>",
  "entityType": "DefinedTerm" | "Person" | "Mechanism" | "Finding" | "Claim",
  "coreClaim": "<one declarative sentence, ≤25 words>",
  "evidenceSpan": "<exact verbatim quote from the essay>",
  "corpusUri": "<https://corpus.gengyveusa.com/terms/PascalCaseTerm — only for DefinedTerm>",
  "beatWeight": <0.0-1.0>
}

Extract at least 5 anchors. Prioritize thesis-level claims and defined terms. Every evidenceSpan must be findable via exact string match in the source text.`;
}

export function parseEssayMarkdown(raw: string): EssayInput {
  const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!fmMatch) {
    throw new Error(
      'Essay must have YAML frontmatter delimited by --- markers',
    );
  }

  const fmBlock = fmMatch[1]!;
  const body = fmMatch[2]!;

  const title = extractFmField(fmBlock, 'title');
  const slug = extractFmField(fmBlock, 'slug');
  const definedTermsRaw = extractFmList(fmBlock, 'definedTerms');

  if (!title || !slug) {
    throw new Error('Frontmatter must include title and slug');
  }

  return {
    frontmatter: {
      title,
      slug,
      definedTerms:
        definedTermsRaw.length > 0 ? definedTermsRaw : undefined,
    },
    body,
    raw,
  };
}

function extractFmField(fm: string, key: string): string | undefined {
  const match = fm.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
  return match ? match[1]!.trim().replace(/^["']|["']$/g, '') : undefined;
}

function extractFmList(fm: string, key: string): string[] {
  const lines = fm.split('\n');
  const idx = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (idx === -1) return [];

  const inline = lines[idx]!.replace(`${key}:`, '').trim();
  if (inline.startsWith('[')) {
    return inline
      .slice(1, -1)
      .split(',')
      .map((s) => s.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean);
  }

  const result: string[] = [];
  for (let i = idx + 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.match(/^\s+-\s+/)) {
      result.push(line.replace(/^\s+-\s+/, '').trim().replace(/^["']|["']$/g, ''));
    } else {
      break;
    }
  }
  return result;
}

export interface ExtractResult {
  anchors: Anchor[];
  cached: boolean;
  hash: string;
  cachePath: string;
}

export async function extractAnchors(
  essay: EssayInput,
  options?: { apiKey?: string },
): Promise<ExtractResult> {
  const systemPrompt = buildSystemPrompt(essay.frontmatter);
  const hash = cacheKey(essay.raw, systemPrompt, MODEL);

  const cached = cacheRead<Anchor[]>(hash);
  if (cached !== null) {
    const validated = AnchorArraySchema.parse(cached);
    return {
      anchors: validated,
      cached: true,
      hash,
      cachePath: `${hash}.json`,
    };
  }

  const client = new Anthropic({ apiKey: options?.apiKey });

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 4096,
    system: systemPrompt,
    messages: [
      {
        role: 'user',
        content: `Extract anchors from this essay.\n\nTitle: ${essay.frontmatter.title}\n\n${essay.body}`,
      },
    ],
  });

  const textBlock = response.content.find((b) => b.type === 'text');
  if (!textBlock || textBlock.type !== 'text') {
    throw new Error('No text response from Anthropic API');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(textBlock.text);
  } catch {
    throw new Error(
      `Anthropic response is not valid JSON: ${textBlock.text.slice(0, 200)}`,
    );
  }

  const anchors = AnchorArraySchema.parse(parsed);

  const verifiedAnchors = anchors.filter((a) => {
    if (!essay.body.includes(a.evidenceSpan)) {
      console.warn(
        `[anchor-extractor] Dropping anchor "${a.entity}": evidenceSpan not found verbatim in essay`,
      );
      return false;
    }
    return true;
  });

  if (verifiedAnchors.length === 0) {
    throw new Error(
      'All anchors failed verbatim evidenceSpan verification. Model output did not match source text.',
    );
  }

  const finalAnchors = AnchorArraySchema.parse(verifiedAnchors);

  const path = cacheWrite(hash, finalAnchors);

  return {
    anchors: finalAnchors,
    cached: false,
    hash,
    cachePath: path,
  };
}

export { buildSystemPrompt as _buildSystemPromptForTest };
