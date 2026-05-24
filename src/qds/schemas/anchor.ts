import { z } from 'zod';

export const AnchorSchema = z.object({
  entity: z.string().min(1),
  entityType: z.enum([
    'DefinedTerm',
    'Person',
    'Mechanism',
    'Finding',
    'Claim',
  ]),
  coreClaim: z.string().max(200),
  evidenceSpan: z.string().min(1),
  corpusUri: z.string().url().optional(),
  beatWeight: z.number().min(0).max(1),
});

export type Anchor = z.infer<typeof AnchorSchema>;

export const AnchorArraySchema = z.array(AnchorSchema).min(1);
