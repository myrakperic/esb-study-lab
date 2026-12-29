-- Run ONLY in an isolated validation project. Fixtures and changes roll back.
begin;
insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','teacher-a@esb.invalid'),
 ('10000000-0000-4000-8000-000000000002','teacher-b@esb.invalid'),
 ('10000000-0000-4000-8000-000000000003','student-a@esb.invalid'),
 ('10000000-0000-4000-8000-000000000004','student-b@esb.invalid');
insert into public.esb_teacher_allowlist(email) values('teacher-a@esb.invalid'),('teacher-b@esb.invalid');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select public.esb_profile('Teacher A','');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select public.esb_profile('Teacher B','');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select public.esb_profile('Student A','A001');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
select public.esb_profile('Student B','B001');
insert into public.esb_classes(id,teacher_id,name,join_code) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Class A','TESTCLASSAAA'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Class B','TESTCLASSBBB');
insert into public.esb_catalog(id,definition) values('access-test','{"title":"Access test","minutes":8,"feedback":true,"questions":[{"domain":"finance","prompt":"2 + 2?","choices":["2","3","4","5"],"answer":"4","explanation":"Two plus two is four."}]}'::jsonb);

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$ begin
 assert public.esb_profile()->>'role'='student','Self-registration must default to student';
 assert public.esb_classes_for_me()='[]'::jsonb,'Unenrolled student must not see classes';
 begin perform public.esb_create_class('Forbidden');raise exception 'Unexpected teacher access';exception when others then if sqlerrm='Unexpected teacher access' then raise;end if;end;
 begin perform * from public.esb_catalog;raise exception 'Catalog leaked';exception when insufficient_privilege then null;end;
 begin perform * from public.esb_attempts;raise exception 'Raw attempt table leaked';exception when insufficient_privilege then null;end;
 perform public.esb_join_class('TESTCLASSAAA');
 begin perform public.esb_start_attempt('20000000-0000-4000-8000-000000000001','access-test');raise exception 'Unapproved start succeeded';exception when others then if sqlerrm='Unapproved start succeeded' then raise;end if;end;
 begin perform public.esb_enrollment('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','approved');raise exception 'Self approval succeeded';exception when others then if sqlerrm='Self approval succeeded' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select public.esb_enrollment('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','approved');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$ declare a jsonb; r jsonb; aid uuid; begin
 a=public.esb_start_attempt('20000000-0000-4000-8000-000000000001','access-test');aid=(a->>'id')::uuid;
 assert not (a->'questions'->0 ? 'answer'),'Unanswered key leaked';
 assert not (a->'questions'->0 ? 'explanation'),'Unanswered explanation leaked';
 r=public.esb_save_answer(aid,0,'{"choice":"2","correct":true,"score":100}');
 assert (r->>'correct')::boolean=false,'Client supplied correctness was trusted';
 a=public.esb_get_attempt(aid);assert (a->'answers'->'0'->>'correct')::boolean=false,'Resume must preserve server-scored response';
 assert a->'questions'->0->>'answer'='4','Checked practice item must restore feedback on resume';
 begin perform public.esb_save_answer(aid,0,'{"choice":"4"}');raise exception 'Practice answer changed after feedback';exception when others then if sqlerrm='Practice answer changed after feedback' then raise;end if;end;
 a=public.esb_close_attempt(aid,false);assert (a->'stats'->>'score')::int=0,'Tampered score must not be saved';
 a=public.esb_close_attempt(aid,false);assert (a->'stats'->>'score')::int=0,'Submission must be idempotent';
 perform set_config('esb.test_attempt',aid::text,true);
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $$ begin
 assert public.esb_my_attempts()='[]'::jsonb,'Student B saw Student A history';
 begin perform public.esb_get_attempt(current_setting('esb.test_attempt')::uuid);raise exception 'Cross-student read succeeded';exception when others then if sqlerrm='Cross-student read succeeded' then raise;end if;end;
 begin perform public.esb_save_answer(current_setting('esb.test_attempt')::uuid,0,'{"choice":"4"}');raise exception 'Cross-student write succeeded';exception when others then if sqlerrm='Cross-student write succeeded' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$ begin
 begin perform public.esb_teacher_dashboard('20000000-0000-4000-8000-000000000001');raise exception 'Other teacher saw class';exception when others then if sqlerrm='Other teacher saw class' then raise;end if;end;
 begin perform public.esb_teacher_attempt(current_setting('esb.test_attempt')::uuid);raise exception 'Other teacher saw attempt';exception when others then if sqlerrm='Other teacher saw attempt' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$ declare d jsonb;begin
 d=public.esb_teacher_dashboard('20000000-0000-4000-8000-000000000001');assert jsonb_array_length(d->'attempts')=1,'Owner must see completed attempt';
 assert d->'roster'->0->>'student_number'='A001','Owner roster should include student ID';
 assert public.esb_teacher_attempt(current_setting('esb.test_attempt')::uuid)->'answers'->'0'->>'choice'='2','Owner should see saved answer';
end $$;
set local role anon;
do $$ begin
 begin perform public.esb_my_attempts();raise exception 'Anonymous RPC access succeeded';exception when insufficient_privilege then null;end;
end $$;
rollback;
