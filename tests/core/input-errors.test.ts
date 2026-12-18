import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { validationIssues } from '../../src/server/input-errors.js';
import { canonicalArgumentError, parseCanonicalArguments } from '../../src/server/mcp/canonical.js';
import { toolFailure } from '../../src/server/mcp/results.js';

const report = { sessionId: 'session-id', requestId: 'report-1', title: 'Observed failure', description: 'The requested behavior did not complete.' };

describe('repairable, content-free input errors', () => {
    it('names actual pairing requirements without converting strings or examples into consent', () => {
        const args = { sessionId: 'session-id', pairingId: 'pairing-id' };
        const error = canonicalArgumentError("kanvas.pairing.decide", args)!;
        expect(error.issues).toEqual([
            { path: 'approve', problem: 'Required boolean (true or false); received missing.', expected: 'boolean', received: 'missing' },
            { path: 'confirm', problem: 'Must be true only after the owner confirms the intended browser.' },
        ]);
        const result = toolFailure(error, undefined, 'discovery');
        expect(result.structuredContent).toMatchObject({ error: { schemaTool: 'kanvas_discover', schemaArguments: { catalog: 'help', action: 'get', id: 'kanvas.help.operations.discovery' }, topic: 'operations' } });
        for (const value of [{ approve: 'true', confirm: true }, { approve: true, confirm: false }, { approve: true, confirm: 'true' }]) {
            expect(parseCanonicalArguments("kanvas.pairing.decide", { ...args, ...value })).toBeUndefined();
        }
        const unknown = 'private-unrecognized-field';
        const rejected = canonicalArgumentError("kanvas.pairing.decide", { ...args, [unknown]: 'private input' })!;
        expect(JSON.stringify(toolFailure(rejected, undefined, 'discovery'))).not.toMatch(/private-unrecognized-field|private input/);
    });
    it('reports the expected type instead of applying an array size limit to a string', () => {
        const error = canonicalArgumentError("kanvas.publish", { sessionId: 'session-id', requestId: 'show-1', displayIds: 'private display source'.repeat(8) })!;
        expect(error.issues).toEqual([{ path: 'displayIds', problem: 'Expected array; received string.', expected: 'array', received: 'string' }]);
        expect(JSON.stringify(error.issues)).not.toContain('private');
        expect(error.guidance).toEqual({ schemaTool: "kanvas.guide", topic: 'operations' });
    });
    it('keeps reproduction prose and list bounds distinct, including repeated boundary validation', () => {
        const prose = '1. Open the display.\n2. Confirm the intended screen.\n'.repeat(12);
        const parsed = parseCanonicalArguments("kanvas.error.report", { ...report, steps: prose })!;
        expect(parsed.steps).toBe(prose.trim());
        expect(parseCanonicalArguments("kanvas.error.report", parsed)).toEqual(parsed);
        expect(canonicalArgumentError("kanvas.error.report", { ...report, steps: 'x'.repeat(3201) })?.issues)
            .toEqual([{ path: 'steps', problem: 'Maximum 3200 characters; submitted 3201.', maximum: 3200, actual: 3201, unit: 'characters' }]);
        expect(canonicalArgumentError("kanvas.error.report", { ...report, steps: Array(9).fill('Valid step') })?.issues)
            .toEqual([{ path: 'steps', problem: 'Maximum 8 items; submitted 9.', maximum: 8, actual: 9, unit: 'items' }]);
        expect(canonicalArgumentError("kanvas.error.report", { ...report, steps: ['x'.repeat(401)] })?.issues)
            .toEqual([{ path: 'steps[0]', problem: 'Maximum 400 characters; submitted 401.', maximum: 400, actual: 401, unit: 'characters' }]);
        expect(canonicalArgumentError("kanvas.error.report", { ...report, steps: 3 })?.issues)
            .toEqual([{ path: 'steps', problem: 'Expected array or string.' }]);
    });
});

it('keeps singular display guidance at the actual strict-object boundary', () => {
    const schema = z.strictObject({ displayIds: z.array(z.string()), context: z.strictObject({ title: z.string() }) });
    const submitted = { displayIds: ['authorized-display'], context: { title: 'Private title', displayId: 'PRIVATE_DISPLAY_VALUE' } };
    const error = schema.safeParse(submitted).error!;
    const issues = validationIssues(error, '', submitted, false, schema);
    expect(issues).toEqual([{ path: 'context.displayId', problem: 'Unsupported field.', received: 'string', allowedFields: ['title'] }]);
    expect(JSON.stringify(issues)).not.toContain('PRIVATE_DISPLAY_VALUE');
    const root = { displayIds: ['authorized-display'], displayId: 'PRIVATE_DISPLAY_VALUE', context: { title: 'Title' } };
    expect(validationIssues(schema.safeParse(root).error!, '', root, false, schema)).toEqual([{ path: 'displayId', problem: 'Unsupported singular field for this operation. Use displayIds: [the intended display ID], an array.' }]);
});

it('points navigation callers to the nested unsupported field rather than unrelated targets', () => {
 const args={sessionId:'session',displayIds:['display'],requestId:'request',expectedRevision:0,navigation:{action:'zoom',scale:1,displayId:'PRIVATE_DISPLAY_VALUE'}};
 const error=canonicalArgumentError('kanvas.navigation.control',args)!;
 expect(error.issues).toEqual([{path:'navigation.displayId',problem:'Unsupported field.',received:'string',allowedFields:['action','scope','scale','zoom','direction']}]);
 expect(JSON.stringify(toolFailure(error,undefined,'discovery','kanvas.navigation.control'))).not.toContain('PRIVATE_DISPLAY_VALUE');
 expect(parseCanonicalArguments('kanvas.navigation.control',{...args,navigation:{action:'zoom',scale:1}})).toMatchObject({displayId:'display',navigation:{action:'zoom',scale:1}});
});
