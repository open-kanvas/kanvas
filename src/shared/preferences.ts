import {overviewPreferencesPatchSchema} from './account-overview.js';
import { z } from 'zod';
import { type SessionConfig } from './types.js';
import { STYLE_PRESETS } from './styles.js';
import { readingFields } from './reading.js';
import { regionalFields } from './regional.js';
export const configPatchSchema = z.object({
  ...regionalFields, ...readingFields,
  showTitle: z.boolean().optional(),
  showCaption: z.boolean().optional(),
  showControls: z.boolean().optional(),
  syncMode: z.enum(['independent','presenter','shared']).optional(),
  presenterViewerId: z.string().max(128).regex(/^[a-zA-Z0-9_-]*$/).optional(),
  theme: z.enum(['dark','light','system']).optional(),
  style: z.enum(STYLE_PRESETS.map(value => value.id) as [string, ...string[]]).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
}).strict().refine(value=>Object.keys(value).length>0, 'Supply at least one setting').meta({ minProperties: 1 });
export const DEFAULT_CONFIG: SessionConfig = { theme:'dark', style:'ocean', accent:'#38bdf8', showTitle:true, showCaption:false, showControls:false };
export function mergeConfig(current: SessionConfig, patch: Partial<SessionConfig>): SessionConfig {
  const style = patch.style ? STYLE_PRESETS.find(x=>x.id===patch.style) : undefined;
  return {...current, ...patch, ...(style && !patch.accent ? {accent:style.accent}:{})};
}

export const preferencesUpdateSchema = z.object({
  requestId: z.string().min(1).max(128).optional().describe('Stable key for identical preference retries; reuse with different input is rejected.'),
  expectedRevision: z.number().int().nonnegative().optional(),
  config: configPatchSchema.optional(),
  overview: overviewPreferencesPatchSchema.optional(),
}).strict().refine(value => value.config !== undefined || value.overview !== undefined, 'Supply config or overview settings');
