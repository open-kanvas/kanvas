import {z} from 'zod';
import type {Definition} from '../canonical.js';
import {id, requestId, revision} from '../operation-fields.js';

/** Knitting chart operations. */
export const knittingOperations: readonly Definition[] = [{
  name: 'kanvas.knitting.row',
  summary: 'Move a displayed knitting chart to the next, previous or a given row when someone is knitting and asks for it.',
  description: 'Moves the highlighted row; the pattern itself is never changed. move:"to" needs row. Row 1 is at the bottom.',
  schema: z.strictObject({
    sessionId: id, displayId: id, requestId, expectedRevision: revision.optional(),
    move: z.enum(['next', 'back', 'to']), row: z.number().int().min(1).optional(),
  }).refine(a => (a.move === 'to') === (a.row !== undefined), 'Only move:"to" takes a row'),
  idempotent: true, domain: 'knitting', requiredScope: 'publish',
  discovery: {group: 'controls', hint: 'Say "next row" while your hands are busy.', examples: [
    {sessionId: 'session-id', displayId: 'display-id', requestId: 'row-15', move: 'next'}]},
  searchAliases: ['kanvas.knitting.row'],
}];
