#!/usr/bin/env node
import { readFileSync } from 'node:fs';

import { extractAnchors, parseEssayMarkdown } from '../src/qds/anchorExtractor.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const essayIdx = args.indexOf('--essay');

  if (essayIdx === -1 || essayIdx + 1 >= args.length) {
    console.error('Usage: pnpm extract --essay <path>');
    process.exit(1);
  }

  const essayPath = args[essayIdx + 1]!;
  const raw = readFileSync(essayPath, 'utf-8');
  const essay = parseEssayMarkdown(raw);

  console.log(`Extracting anchors from: ${essay.frontmatter.title}`);

  const result = await extractAnchors(essay);

  if (result.cached) {
    console.log(`Cache hit (${result.hash.slice(0, 12)}…). Zero API spend.`);
  } else {
    console.log(`Extracted fresh. Cached at: ${result.cachePath}`);
  }

  console.log(`Anchors: ${result.anchors.length}`);
  for (const a of result.anchors) {
    console.log(
      `  [${a.entityType}] ${a.entity} (weight: ${a.beatWeight}) — ${a.coreClaim}`,
    );
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
