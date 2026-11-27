/** Capture position is provenance, not a semantic change to a stable source ID. */
export function semanticNormalization(record){
 const {identity,contentHash,normalizedHash,sourceSnapshot,...semantic}=record;
 if(semantic.sourceRecordId)delete semantic.sourceLocator;
 return {...semantic,sourceSnapshot:null};
}
