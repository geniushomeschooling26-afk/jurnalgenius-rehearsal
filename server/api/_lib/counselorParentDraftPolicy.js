// M-053: counselor submission is the inclusion gate for internal parent-report
// drafts. Previously verified reports remain compatible with old snapshots.
// Draft or revision-requested notes are NEVER automatically included.
// Inclusion in a preview does not publish/send any parent-facing report.
export const COUNSELOR_REPORT_INCLUDED_STATUSES=Object.freeze(['submitted','verified']);
export function counselorReadyForParentDraft(counselor){
  return Boolean(counselor&&typeof counselor==='object'
    &&!Array.isArray(counselor)
    &&COUNSELOR_REPORT_INCLUDED_STATUSES.includes(counselor.status));
}
export function includedCounselorNotes(counselor){
  return counselorReadyForParentDraft(counselor)?counselor:{};
}
