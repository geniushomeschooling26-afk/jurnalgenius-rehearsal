// Explicit clean database contract; no fallback/retry across contracts.
// Empty mode preserves prior disposable fixture regression signatures only.
export function staffDbContractReady(env){return env?.JG_STAFF_DB_CONTRACT===undefined||env.JG_STAFF_DB_CONTRACT===''||env.JG_STAFF_DB_CONTRACT==='clean-m143';}
export function cleanStaffDbContract(env){return env?.JG_STAFF_DB_CONTRACT==='clean-m143';}
export function staffDbPayload(env,payload){
 if(!staffDbContractReady(env)||payload.p_hold_ms!==0)throw Error('STAFF_DB_CONTRACT_DENIED');
 if(!cleanStaffDbContract(env))return payload;
 const {p_hold_ms,...clean}=payload;return clean;
}
