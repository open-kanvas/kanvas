import {z} from 'zod';
/** Root account overview pagination; shared by the API and its navigation. */
export const ACCOUNT_OVERVIEW_PAGE_SIZE = 50;
/** Independent from session appearance: these settings only change account home. */
export const overviewPreferencesSchema = z.object({
  layout: z.enum(['cards', 'list', 'thumbnails']),
  showTitle: z.boolean(), showMetadata: z.boolean(), showSharing: z.boolean(),
  showDetails: z.boolean(), showThumbnail: z.boolean(),
}).strict();
export type OverviewPreferences = z.infer<typeof overviewPreferencesSchema>;
export const DEFAULT_OVERVIEW: Readonly<OverviewPreferences> = Object.freeze({
  layout: 'cards', showTitle: true, showMetadata: false, showSharing: true,
  showDetails: false, showThumbnail: true,
});
// No schema defaults on patches: omitted fields must preserve the current preference.
export const overviewPreferencesPatchSchema = overviewPreferencesSchema.partial().refine(value => Object.keys(value).length > 0, 'Supply at least one overview setting').meta({minProperties: 1});
export function mergeOverview(current?: Partial<OverviewPreferences>, patch?: Partial<OverviewPreferences>): OverviewPreferences {
  return {...DEFAULT_OVERVIEW, ...current, ...patch};
}
/** Thumbnail layout is an explicit text-free presentation; saved flags remain intact. */
export function visibleOverview(value?: Partial<OverviewPreferences>): OverviewPreferences {
  const prefs = mergeOverview(value);
  return prefs.layout === 'thumbnails' ? {...prefs, showTitle:false, showMetadata:false, showSharing:false, showDetails:false, showThumbnail:true} : prefs;
}
