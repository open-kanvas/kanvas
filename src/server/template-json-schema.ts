import {z} from 'zod';
import type {TemplateId} from '../shared/types.js';
import {templateViewSchema} from '../shared/view-schemas.js';
import {compactSchemaReferences} from '../shared/json-schema.js';

// Compaction of the presentation and split-screen contracts takes seconds of CPU
// and blocks the event loop. The result depends only on the template, so it is
// built once for each process. Each caller gets its own copy.
const compacted = new Map<TemplateId, Record<string, unknown>>();

/** The compacted JSON Schema for one template view. */
export function templateJsonSchema(template: TemplateId): Record<string, unknown> {
  let schema = compacted.get(template);
  if (!schema) {
    schema = compactSchemaReferences(z.toJSONSchema(templateViewSchema(template), { unrepresentable: 'any', io: 'input', reused: 'ref' }));
    compacted.set(template, schema);
  }
  return structuredClone(schema);
}
