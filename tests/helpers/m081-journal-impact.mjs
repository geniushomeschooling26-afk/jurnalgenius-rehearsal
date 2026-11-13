// M-081: TEST-ONLY planner for journal lock impact; NOT a database lock.
// Does not protect against concurrent membership edits without a journal mutex.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function month(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw Error('M081_DATE_INVALID');
  const [year,month,day]=date.split('-').map(Number);
  const actual=new Date(Date.UTC(year,month-1,day));
  if(actual.getUTCFullYear()!==year||actual.getUTCMonth()+1!==month||
      actual.getUTCDate()!==day)throw Error('M081_DATE_INVALID');
  return date.slice(0,7);
}
function normalizeStudents(ids){
  if(!Array.isArray(ids))throw Error('M081_STUDENT_SET_INVALID');
  return ids.map(id=>{
    if(typeof id!=='string'||!UUID.test(id))throw Error('M081_STUDENT_ID_INVALID');
    return id.toLowerCase();
  });
}
export function journalImpact({operation,oldStudentIds=[],newStudentIds=[],
  oldDate=null,newDate}={}){
  if(operation!=='create'&&operation!=='replace')
    throw Error('M081_OPERATION_INVALID');
  const prior=normalizeStudents(oldStudentIds);
  const next=normalizeStudents(newStudentIds);
  if(!next.length)throw Error('M081_EMPTY_NEW_STUDENT_SET');
  if(operation==='create'&&(prior.length||oldDate!==null))
    throw Error('M081_CREATE_HAS_OLD_SOURCES');
  if(operation==='replace'&&oldDate===null)
    throw Error('M081_REPLACE_MISSING_OLD_DATE');
  const months=new Set([month(newDate)]);
  if(operation==='replace')months.add(month(oldDate));
  return Object.freeze({
    studentIds:Object.freeze([...new Set([...prior,...next])].sort()),
    months:Object.freeze([...months].sort()),
  });
}
