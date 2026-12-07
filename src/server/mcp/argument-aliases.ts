import {z} from 'zod';
import type {Definition} from './canonical.js';

/** Add a documented alternative field before validating with the original schema.
 * Conflicting fields never choose a winner. The original contract still owns all
 * bounds/refinements; transforms cannot widen authority or discard extra targets. */
function aliasObject(schema:z.ZodObject, canonical:string, alias:string, fromAlias:(value:any)=>any = value=>value, aliasSchema:z.ZodType = schema.shape[canonical]) {
  const target = schema.shape[canonical];
  // The transform strips the alias before final canonical validation.
  const extended = z.strictObject({...schema.shape,[canonical]:target.optional(),[alias]:aliasSchema.optional().describe('Alias of '+canonical+'; conflicting values are rejected.')});
  const required = target.isOptional() ? {} : {anyOf:[{required:[canonical]},{required:[alias]}]};
  return extended.meta({...schema.meta(),...required}).transform((value,ctx)=>{
    const result={...value};
    if(value[alias]!==undefined){
      const normalized=fromAlias(value[alias]);
      if(value[canonical]!==undefined && JSON.stringify(value[canonical])!==JSON.stringify(normalized)){
        ctx.addIssue({code:'custom',path:[alias],message:'Conflicting aliases. Supply one field or equivalent values.'});return z.NEVER;
      }
      result[canonical]=normalized;delete result[alias];
    }
    return result;
  }).pipe(schema);
}

export function withArgumentAliases(tool:Definition):Definition {
  let schema=tool.schema;
  if(!(schema instanceof z.ZodObject))return tool;
  let description=tool.description;
  // Canonical names express cardinality. Only a singleton can address a singular target.
  if(schema.shape.displayId && !schema.shape.displayIds){
    schema=aliasObject(schema,'displayId','displayIds',values=>values[0],z.array(schema.shape.displayId).length(1));
    description+=' displayIds is an alias of displayId only for a singleton; conflicts/multiple targets reject.';
  }else if(schema.shape.displayIds && !schema.shape.displayId){
    const original=schema;
    // Accept a bounded identifier;
    // final canonical validation retains array bounds and operation refinements.
    schema=aliasObject(original,'displayIds','displayId',value=>[value],z.string().min(1).max(128));
    description+=' displayId aliases a one-item displayIds array; conflicting aliases reject.';
  }
  return {...tool,schema,description};
}

/** Shared nested alias helper: input schema advertises aliases; output is canonical. */
export {aliasObject};
