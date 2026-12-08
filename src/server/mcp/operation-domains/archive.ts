

import {archiveCreateSchema,archiveRestoreSchema,archiveDeleteSchema,archiveListSchema} from '../../archive.js';

import type {Definition} from '../canonical.js';

/** archive operation contracts. Domain services enforce current account, role and scope. */
export const archiveOperations: readonly Definition[] = [
{
        name: "kanvas.archive.list", summary: "List recoverable archived sessions, displays, and retained views when locating content hidden from normal browsing.", description: 'List your recoverable archived sessions, displays and retained views. Hidden from normal lists; retained indefinitely. Session grant restrictions still apply.', schema: archiveListSchema, readOnly: true,
        domain: "archive",
        requiredScope: "read",
        discovery: {"group":"sessions","hint":"Read recoverable archived sessions/displays/views owned by you, optionally narrowed by sessionId.","examples":[{}]},
        searchAliases: ["kanvas.archive.list"]
    },
{
        name: 'kanvas.archive.create', summary: 'Reversibly archive owned sessions, displays, or retained views when hiding content from normal browsing without permanently deleting it.',
        description: 'Owner-only reversible archive. Retained indefinitely; still counts toward storage limits. Batch retained views use targetIds (1–100 distinct IDs in one session). Restore with kanvas.archive.restore; permanent deletion is a separate operation restricted to already archived items.',
        schema: archiveCreateSchema, destructive: false, domain: 'archive', requiredScope: 'publish',
        discovery: {group:'sessions',hint:'Hide owned sessions, displays or retained views without permanent deletion.',examples:[{sessionId:'session-id',resource:'session'}]},
        searchAliases: ['kanvas.archive.create']
    },
    {
        name: 'kanvas.archive.restore', summary: 'Restore archived sessions, displays, or retained views when returning recoverable content to normal browsing with its existing identity.',
        description: 'Owner-only restore of a session, display or retained view. Restoring a session uses a session slot again. Batch retained views use targetIds (1–100 distinct IDs in one session).',
        schema: archiveRestoreSchema, domain: 'archive', requiredScope: 'publish',
        discovery: {group:'sessions',hint:'Restore recoverable archived content.',examples:[{sessionId:'session-id',resource:'session'}]},
        searchAliases: ['kanvas.archive.restore']
    },
    {
        name: 'kanvas.archive.delete', summary: 'Permanently delete already archived owned sessions, displays, or retained views when the owner explicitly requests removal.',
        description: 'Owner-only irreversible deletion of already archived items. Refuses any non-archived target with an archive-first error; never archives implicitly. Batch retained views use targetIds (1–100 distinct IDs in one session), validated atomically before removal. Shared content is deleted for everyone.',
        schema: archiveDeleteSchema, destructive: true, domain: 'archive', requiredScope: 'publish',
        discovery: {group:'sessions',hint:'Archive first, then permanently delete. Restore remains available until deletion.',examples:[{sessionId:'session-id',resource:'view',targetId:'view-id'}]},
        searchAliases: ['kanvas.archive.delete']
    }
];
