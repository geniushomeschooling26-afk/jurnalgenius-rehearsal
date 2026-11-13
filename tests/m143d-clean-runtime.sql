-- Synthetic staff enrollment only; actual clean RPCs after all other runtime tests.
begin;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('47000000-0000-4000-8000-000000001435','oidc:'||repeat('1',64),'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values('47000000-0000-4000-8000-000000001435','20000000-0000-4000-8000-000000000143','manage');
set local role service_role;
do $closed$
declare d text:=repeat('1',64);s uuid:='20000000-0000-4000-8000-000000000143';actor uuid:='47000000-0000-4000-8000-000000001435';v jsonb;
begin
 if not public.m138_issue_staff_session(d,actor,'oidc:'||repeat('1',64),'academic_admin') then raise exception 'M143_ARCHIVE_STAFF_ISSUE';end if;
 if public.m143_archive_access(d,'create',s,'2026-01-01',null,null,null,null,'m143-archive-blocked')->>'code' is distinct from 'ARCHIVE_BLOCKED' then raise exception 'M143_ARCHIVE_OPEN';end if;
 v:=public.m143_archive_access(d,'list',s,'2026-01-01',null,null,null,null,null);
 if v#>>'{archives,0,digestScheme}' is distinct from 'legacy-node-v1' then raise exception 'M143_LEGACY_METADATA %',v;end if;
 v:=public.m143_archive_access(d,'detail',s,'2026-01-01','60000000-0000-4000-8000-000000000143',null,null,null,null);
 if v#>>'{archive,digestScheme}' is distinct from 'legacy-node-v1' or v->'digestInput' is distinct from 'null'::jsonb then raise exception 'M143_LEGACY_ENVELOPE';end if;
 if public.m143_archive_access(d,'preview',s,'2026-01-01',null,null,null,null,null)#>>'{preview,counselor,status}' is distinct from 'submitted' then raise exception 'M143_PREVIEW';end if;
end;$closed$;
reset role;
update m136_maintenance_private.archive_write_control set writes_open=true where singleton;
set local role service_role;
do $test$
declare d text:=repeat('1',64);s uuid:='20000000-0000-4000-8000-000000000143';s2 uuid:='20000000-0000-4000-8000-000000001433';v jsonb;v2 jsonb;jan uuid;apr uuid;mar uuid;snap jsonb;
begin
 v:=public.m143_archive_access(d,'create',s,'2026-01-01',null,null,null,null,'m143-archive-jan');
 if v->>'outcome' is distinct from 'created' or v#>>'{archive,digestScheme}' is distinct from 'pg-jsonb-v1' then raise exception 'M143_ARCHIVE_CREATE %',v;end if;jan:=(v#>>'{archive,id}')::uuid;
 v2:=public.m143_archive_access(d,'create',s,'2026-01-01',null,null,null,null,'m143-archive-reuse');
 if v2->>'outcome' is distinct from 'reused' or v2->'archive' is distinct from v->'archive' then raise exception 'M143_ARCHIVE_REUSE';end if;
 snap:=public.m143_archive_access(d,'detail',s,'2026-01-01',jan,null,null,null,null)#>'{archive,snapshot}';
 if snap#>>'{counselor,status}' is distinct from 'submitted' or snap#>>'{counselor,behaviorDescription}' is distinct from 'Historical note' or snap#>>'{profile,version}' is distinct from '1' or snap#>>'{student,name}' is distinct from 'Updated Student' or snap->'finalized' is distinct from 'false'::jsonb or snap->'issuable' is distinct from 'false'::jsonb then raise exception 'M143_ARCHIVE_SOURCE_DTO %',snap;end if;
 if snap->'warnings' is null or not (snap->'missing' @> '["Belum ada catatan jurnal untuk siswa dan bulan ini"]'::jsonb) then raise exception 'M143_ARCHIVE_METADATA';end if;
 if public.m143_archive_access(d,'detail',s,'2026-02-01',jan,null,null,null,null)->>'code' is distinct from 'STAFF_SCOPE_DENIED' or public.m143_archive_access(d,'create',s2,'2026-01-01',null,null,null,null,'m143-archive-wrong-scope')->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143_ARCHIVE_SCOPE';end if;
 begin
  perform public.m143_archive_access(d,'create',s,'2027-04-01',null,null,null,null,'m143-archive-jan');
  raise exception 'M143_ARCHIVE_AUDIT_NOT_REJECTED';
 exception when unique_violation then null;end;
 v:=public.m143_archive_access(d,'list',s,'2027-04-01',null,null,null,null,null);
 if jsonb_array_length(v->'archives')<>0 then raise exception 'M143_ARCHIVE_AUDIT_ROLLBACK';end if;
 v:=public.m143_archive_access(d,'create',s,'2027-04-01',null,null,null,null,'m143-archive-apr');apr:=(v#>>'{archive,id}')::uuid;
 snap:=public.m143_archive_access(d,'detail',s,'2027-04-01',apr,null,null,null,null)#>'{archive,snapshot}';
 if snap->>'journalEntryCount' is distinct from '1' or snap#>>'{journalEntryCounts,Hadir}' is distinct from '1' or snap#>>'{activities,0,teacher}' is distinct from 'Renamed Historical Teacher' or snap#>>'{activities,0,subject}' is distinct from 'M143 Historical Subject' or snap->'counselor' is distinct from 'null'::jsonb then raise exception 'M143_ARCHIVE_JOURNAL_SOURCE %',snap;end if;
 v:=public.m143_archive_access(d,'create',s,'2027-03-01',null,null,null,null,'m143-archive-mar');mar:=(v#>>'{archive,id}')::uuid;
 snap:=public.m143_archive_access(d,'detail',s,'2027-03-01',mar,null,null,null,null)#>'{archive,snapshot}';
 if snap#>>'{attitudes,kerajinan}' is distinct from 'A' or snap->>'journalEntryCount' is distinct from '0' then raise exception 'M143_ARCHIVE_ATTITUDE_SOURCE';end if;
 v:=public.m143_archive_access(d,'export',s,'2027-04-01',apr,'pdf',null,null,'m143-archive-export-pdf');
 if v#>>'{archive,id}' is distinct from apr::text or v#>>'{archive,snapshot,journalEntryCount}' is distinct from '1' then raise exception 'M143_ARCHIVE_EXPORT';end if;
 v:=public.m143_archive_access(d,'export',s,'2027-04-01',apr,'xlsx',null,null,'m143-archive-export-xlsx');
 if v->>'success' is distinct from 'true' then raise exception 'M143_ARCHIVE_EXPORT_XLSX';end if;
 if public.m143_archive_access(d,'export',s,'2027-04-01',apr,'html',null,null,'m143-archive-invalid-format')->>'code' is distinct from 'INVALID_INPUT' then raise exception 'M143_ARCHIVE_FORMAT';end if;
 v:=public.m143_archive_access(d,'list',s,'2026-01-01',null,null,null,null,null);
 if jsonb_array_length(v->'archives')<>2 or v#>>'{archives,0,id}' is distinct from jan::text or v->>'hasMore' is distinct from 'false' then raise exception 'M143_ARCHIVE_HISTORY %',v;end if;
 if not public.m138_revoke_staff_session(d) then raise exception 'M143_ARCHIVE_REVOKE';end if;
 if public.m143_archive_access(d,'detail',s,'2026-01-01',jan,null,null,null,null)->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143_ARCHIVE_REPLAY';end if;
end;$test$;
reset role;
update m136_maintenance_private.archive_write_control set writes_open=false where singleton;
do $check$
begin
 if (select count(*) from public.student_report_draft_archives where digest_scheme='pg-jsonb-v1')<>3 or (select count(*) from public.student_report_draft_archives where digest_scheme='legacy-node-v1')<>1 then raise exception 'M143_ARCHIVE_COUNT';end if;
 if exists(select 1 from public.student_report_draft_archives where digest_scheme='pg-jsonb-v1' and snapshot_hash<>pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(snapshot_data::text,'UTF8')),'hex')) then raise exception 'M143_ARCHIVE_DIGEST';end if;
 if (select count(*) from m042_audit_prototype.academic_action_events where action='draft_snapshot_create')<>4 or (select count(*) from m042_audit_prototype.academic_action_events where action='draft_export')<>2 then raise exception 'M143_ARCHIVE_AUDITS';end if;
 begin
  update public.student_report_draft_archives set snapshot_hash=repeat('b',64) where digest_scheme='legacy-node-v1';
  raise exception 'M143_ARCHIVE_MUTABLE';
 exception when sqlstate '55000' then null;end;
end;$check$;
commit;
\echo M-143C2 runtime PASS: source-built draft, submitted counselor, versioned hash, reuse, scope, export receipt and atomic rollback
