-- M-143E3C4D candidate: retire seven historical raw audit read exceptions.
-- Preserve immutable rows, all existing restricted append owners, and RPCs.
-- This pack is rehearsal-only. No hosted ACL change or audit export endpoint.
revoke select on table
 public.m140_counselor_write_audits,
 public.m142_counselor_admin_audits,
 public.m107_master_write_audits,
 public.m124_student_create_audits,
 public.m126_student_mutation_audits,
 public.m101_academic_write_audits,
 public.m104_journal_write_audits
 from public,anon,authenticated,service_role;
