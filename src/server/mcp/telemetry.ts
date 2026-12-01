import {z} from 'zod';
import {AppError} from '../store.js';
import {InputError} from '../input-errors.js';
import {RenderingError} from '../rendering/errors.js';
import {safeTelemetryCode} from '../telemetry-reasons.js';

/** Observed tool failure, not the response-oriented safeError fallback.
 * Only application-owned error classes supply machine codes. Never infer a
 * cause from status, normalize arbitrary codes, or inspect message/stack text. */
export function toolTelemetryCode(error: unknown): string {
    if (error instanceof InputError || error instanceof z.ZodError)
        return 'INVALID_ARGUMENT';
    if (error instanceof AppError || error instanceof RenderingError)
        return safeTelemetryCode(error.code) ?? 'UNKNOWN_REASON';
    return 'UNKNOWN_REASON';
}
