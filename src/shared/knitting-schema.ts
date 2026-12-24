import {z} from 'zod';

/** A colour chart as drawn, top row first. You knit from the bottom, so row 1 is the last one. */
export const knittingDataSchema = z.object({
  name: z.string().min(1).max(240),
  rows: z.array(z.string().min(1).max(80)).min(1).max(200),
  colours: z.record(z.string().length(1), z.string().regex(/^#[0-9a-f]{6}$/i)),
  row: z.number().int().min(1).default(1),
}).strict();
