-- ESB classroom records. Run once as the Supabase project owner.
-- Teacher rights come ONLY from the owner-managed allowlist, never user metadata.
create table public.esb_teacher_allowlist (email text primary key check(email=lower(email)));
create table public.esb_profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 role text not null default 'student' check(role in ('student','teacher')),
 display_name text not null check(length(display_name) between 1 and 80),
 student_number text not null default '' check(length(student_number)<=40)
);
create table public.esb_classes (
 id uuid primary key default gen_random_uuid(), teacher_id uuid not null references public.esb_profiles(id),
 name text not null check(length(name) between 1 and 80),
 join_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
 created_at timestamptz not null default now()
);
create table public.esb_enrollments (
 class_id uuid references public.esb_classes(id) on delete cascade,
 student_id uuid references public.esb_profiles(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','approved','denied')),
 requested_at timestamptz not null default now(), primary key(class_id,student_id)
);
create table public.esb_catalog (id text primary key, definition jsonb not null);
create table public.esb_attempts (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.esb_profiles(id),
 class_id uuid not null references public.esb_classes(id), test_id text not null, title text not null,
 feedback boolean not null, status text not null default 'in_progress' check(status in ('in_progress','submitted','abandoned')),
 items jsonb not null, answers jsonb not null default '{}',
 started_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 expires_at timestamptz not null, submitted_at timestamptz
);
create index esb_attempts_class_updated on public.esb_attempts(class_id,updated_at desc);
create index esb_attempts_student on public.esb_attempts(student_id,started_at desc);
create unique index esb_one_active_attempt on public.esb_attempts(student_id,class_id) where status='in_progress';
create table public.esb_join_limits (user_id uuid primary key references auth.users(id) on delete cascade, tries int not null, window_start timestamptz not null);

alter table public.esb_teacher_allowlist enable row level security;
alter table public.esb_profiles enable row level security;
alter table public.esb_classes enable row level security;
alter table public.esb_enrollments enable row level security;
alter table public.esb_catalog enable row level security;
alter table public.esb_attempts enable row level security;
alter table public.esb_join_limits enable row level security;
revoke all on public.esb_teacher_allowlist,public.esb_profiles,public.esb_classes,public.esb_enrollments,public.esb_catalog,public.esb_attempts,public.esb_join_limits from anon,authenticated;

create function public.esb_is_teacher() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.esb_profiles p join auth.users u on u.id=p.id join public.esb_teacher_allowlist a on a.email=lower(u.email) where p.id=auth.uid() and p.role='teacher');
$$;

create function public.esb_profile(p_name text default null,p_student_number text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.esb_profiles; r text;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 select case when exists(select 1 from public.esb_teacher_allowlist a join auth.users u on lower(u.email)=a.email where u.id=auth.uid()) then 'teacher' else 'student' end into r;
 insert into public.esb_profiles(id,role,display_name) values(auth.uid(),r,'Student') on conflict(id) do update set role=excluded.role;
 if p_name is not null then
  if length(trim(p_name)) not between 1 and 80 or length(coalesce(p_student_number,''))>40 then raise exception 'Check your name and student ID'; end if;
  update public.esb_profiles set display_name=trim(p_name),student_number=coalesce(p_student_number,'') where id=auth.uid();
 end if;
 select * into p from public.esb_profiles where id=auth.uid(); return to_jsonb(p);
end $$;

create function public.esb_create_class(p_name text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.esb_classes;
begin
 if not public.esb_is_teacher() then raise exception 'Teacher access required'; end if;
 insert into public.esb_classes(teacher_id,name) values(auth.uid(),trim(p_name)) returning * into c;
 return to_jsonb(c);
end $$;

create function public.esb_classes_for_me() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
 select c.id,c.name,c.teacher_id,case when c.teacher_id=auth.uid() and public.esb_is_teacher() then c.join_code else null end join_code,
 case when c.teacher_id=auth.uid() and public.esb_is_teacher() then 'teacher' else e.status end membership
 from public.esb_classes c left join public.esb_enrollments e on e.class_id=c.id and e.student_id=auth.uid()
 where (c.teacher_id=auth.uid() and public.esb_is_teacher()) or e.student_id=auth.uid() order by c.created_at
 ) x;
$$;

create function public.esb_join_class(p_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare cid uuid; lim public.esb_join_limits;
begin
 if auth.uid() is null or not exists(select 1 from public.esb_profiles where id=auth.uid() and role='student') then raise exception 'Student access required'; end if;
 insert into public.esb_join_limits values(auth.uid(),1,now()) on conflict(user_id) do update set tries=case when esb_join_limits.window_start<now()-interval '15 minutes' then 1 else esb_join_limits.tries+1 end,window_start=case when esb_join_limits.window_start<now()-interval '15 minutes' then now() else esb_join_limits.window_start end returning * into lim;
 if lim.tries>10 then return jsonb_build_object('error','Too many join requests. Wait 15 minutes.'); end if;
 select id into cid from public.esb_classes where join_code=upper(regexp_replace(p_code,'\s','','g'));
 if cid is null then return jsonb_build_object('error','Check the class code with your teacher.'); end if;
 insert into public.esb_enrollments(class_id,student_id) values(cid,auth.uid()) on conflict do nothing;
 return jsonb_build_object('ok',true);
end $$;

create function public.esb_enrollment(p_class uuid,p_student uuid,p_status text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.esb_is_teacher() or not exists(select 1 from public.esb_classes where id=p_class and teacher_id=auth.uid()) then raise exception 'Class owner access required'; end if;
 if p_status not in ('approved','denied') then raise exception 'Invalid enrollment status'; end if;
 update public.esb_enrollments set status=p_status where class_id=p_class and student_id=p_student;
end $$;

-- Internal scoring uses frozen server-side items, never a client-reported score.
create function public.esb_item_correct(q jsonb,a jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare pair jsonb;
begin
 if a is null or a='null'::jsonb then return false; end if;
 if q->>'type'='essay' then return null; end if;
 if q->>'type'='fill' then return exists(select 1 from jsonb_array_elements_text(q->'answers') v where lower(regexp_replace(trim(v),'\s+',' ','g'))=lower(regexp_replace(trim(a->>'choice'),'\s+',' ','g'))); end if;
 if q->>'type'='matching' then
  for pair in select value from jsonb_array_elements(q->'pairs') loop
   if coalesce(a->'values'->>(pair->>0),'')<>pair->>1 then return false; end if;
  end loop; return true;
 end if;
 return coalesce(a->>'choice' = q->>'answer',false);
end $$;

create function public.esb_stats(items jsonb,answers jsonb) returns jsonb language sql immutable set search_path='' as $$
 with q as (select value item,(ordinality-1)::text idx from jsonb_array_elements(items) with ordinality),
 s as (select item->>'domain' domain,not coalesce((item->>'unscored')::boolean,false) scored,public.esb_item_correct(item,answers->idx) correct,answers ? idx answered from q),
 d as (select domain,count(*) filter(where scored) total,count(*) filter(where scored and correct) correct from s group by domain)
 select jsonb_build_object('answered',(select count(*) from s where answered),'total',(select count(*) from s),'scored_total',(select count(*) from s where scored),'correct',(select count(*) from s where scored and correct),'score',(select coalesce(round(100.0*count(*) filter(where scored and correct)/nullif(count(*) filter(where scored),0)),0) from s),'domains',(select coalesce(jsonb_agg(to_jsonb(d)),'[]') from d));
$$;

create function public.esb_attempt_payload(a public.esb_attempts) returns jsonb language sql stable set search_path='' as $$
 select (to_jsonb(a)-'items'-'answers')||jsonb_build_object(
 'expired',a.status='in_progress' and now()>=a.expires_at,
 'questions',(select jsonb_agg(case when a.status='submitted' or (a.feedback and a.answers ? (ordinality-1)::text) then value else value-'answer'-'answers'-'explanation'-'pairs'||case when value->>'type'='matching' then jsonb_build_object('pairs',(select jsonb_agg(jsonb_build_array(p->>0,'')) from jsonb_array_elements(value->'pairs') p),'matchOptions',(select jsonb_agg(p->>1 order by random()) from jsonb_array_elements(value->'pairs') p)) else '{}'::jsonb end end order by ordinality) from jsonb_array_elements(a.items) with ordinality),
 'answers',(select coalesce(jsonb_object_agg(key,case when a.feedback or a.status='submitted' then value||jsonb_build_object('correct',public.esb_item_correct(a.items->key::int,value)) else value end),'{}') from jsonb_each(a.answers)),
 'stats',case when a.status='submitted' then public.esb_stats(a.items,a.answers) else null end);
$$;

create function public.esb_start_attempt(p_class uuid,p_test text) returns jsonb language plpgsql security definer set search_path='' as $$
declare d jsonb; a public.esb_attempts; qs jsonb;
begin
 if not exists(select 1 from public.esb_enrollments where class_id=p_class and student_id=auth.uid() and status='approved') then raise exception 'Your teacher must approve your class membership first'; end if;
 perform pg_advisory_xact_lock(hashtext(auth.uid()::text||p_class::text));
 update public.esb_attempts set status='submitted',submitted_at=now() where student_id=auth.uid() and class_id=p_class and status='in_progress' and expires_at<=now();
 select * into a from public.esb_attempts where student_id=auth.uid() and class_id=p_class and status='in_progress';
 if found then
  if a.test_id<>p_test then raise exception 'Resume or end your current attempt before starting another'; end if;
  return public.esb_attempt_payload(a);
 end if;
 select definition into d from public.esb_catalog where id=p_test;
 if d is null or jsonb_array_length(d->'questions')<1 then raise exception 'Assessment is unavailable'; end if;
 qs=d->'questions';
 if p_test like 'full-length%' then
  select jsonb_agg(value order by random()) into qs from (
   select value,row_number() over(partition by value->>'domain' order by random()) rn from jsonb_array_elements(qs)
  ) t where rn<=case value->>'domain' when 'concepts' then 12 when 'marketing' then 12 when 'production' then 10 when 'finance' then 11 else 0 end;
 end if;
 insert into public.esb_attempts(student_id,class_id,test_id,title,feedback,items,expires_at)
 values(auth.uid(),p_class,p_test,d->>'title',(d->>'feedback')::boolean,qs,now()+make_interval(mins=>(d->>'minutes')::int)) returning * into a;
 return public.esb_attempt_payload(a);
end $$;

create function public.esb_my_attempts() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.started_at desc),'[]') from (
 select id,class_id,test_id,title,status,started_at,updated_at,expires_at,submitted_at,
 case when status='submitted' then public.esb_stats(items,answers) else jsonb_build_object('answered',(select count(*) from jsonb_object_keys(answers))) end stats
 from public.esb_attempts where student_id=auth.uid() order by started_at desc limit 500) x;
$$;

create function public.esb_get_attempt(p_attempt uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.esb_attempts;
begin
 select * into a from public.esb_attempts where id=p_attempt and student_id=auth.uid();
 if not found then raise exception 'Attempt not found'; end if;
 if a.status='in_progress' and a.expires_at<=now() then update public.esb_attempts set status='submitted',submitted_at=now() where id=a.id returning * into a; end if;
 return public.esb_attempt_payload(a);
end $$;

create function public.esb_save_answer(p_attempt uuid,p_index int,p_answer jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.esb_attempts; q jsonb; clean jsonb;
begin
 select * into a from public.esb_attempts where id=p_attempt and student_id=auth.uid() for update;
 if not found or a.status<>'in_progress' then raise exception 'Attempt is closed'; end if;
 if not exists(select 1 from public.esb_enrollments where class_id=a.class_id and student_id=auth.uid() and status='approved') then raise exception 'Class access is no longer active'; end if;
 if now()>=a.expires_at then raise exception 'Time has ended. Submit the attempt.'; end if;
 if p_index<0 or p_index>=jsonb_array_length(a.items) then raise exception 'Invalid question'; end if;
 q=a.items->p_index;
 if a.feedback and a.answers ? p_index::text then raise exception 'This answer is already checked'; end if;
 if length(coalesce(p_answer->>'choice',''))>8000 then raise exception 'Response is too long'; end if;
 clean=jsonb_build_object('choice',coalesce(p_answer->>'choice',''));
 if q->>'type'='matching' then clean=clean||jsonb_build_object('values',p_answer->'values'); end if;
 if q ? 'choices' and not (q->'choices' ? (clean->>'choice')) then raise exception 'Choose a listed answer'; end if;
 if trim(clean->>'choice')='' then raise exception 'Enter an answer'; end if;
 update public.esb_attempts set answers=jsonb_set(answers,array[p_index::text],clean),updated_at=now() where id=a.id;
 return case when a.feedback then jsonb_build_object('saved',true,'correct',public.esb_item_correct(q,clean),'answer',q->>'answer','explanation',q->>'explanation') else jsonb_build_object('saved',true) end;
end $$;

create function public.esb_close_attempt(p_attempt uuid,p_abandon boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.esb_attempts;
begin
 select * into a from public.esb_attempts where id=p_attempt and student_id=auth.uid() for update;
 if not found then raise exception 'Attempt not found'; end if;
 if a.status='in_progress' then
  update public.esb_attempts set status=case when p_abandon and now()<expires_at then 'abandoned' else 'submitted' end,submitted_at=now(),updated_at=now() where id=a.id returning * into a;
 end if;
 return public.esb_attempt_payload(a);
end $$;

create function public.esb_teacher_dashboard(p_class uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare roster jsonb; attempts jsonb;
begin
 if not public.esb_is_teacher() or not exists(select 1 from public.esb_classes where id=p_class and teacher_id=auth.uid()) then raise exception 'Class owner access required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'student_number',p.student_number,'membership',e.status) order by p.display_name),'[]') into roster from public.esb_enrollments e join public.esb_profiles p on p.id=e.student_id where e.class_id=p_class;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.started_at desc),'[]') into attempts from (
 select a.id,a.student_id,a.test_id,a.title,case when a.status='in_progress' and a.expires_at<=now() then 'expired' else a.status end status,a.started_at,a.updated_at,a.expires_at,a.submitted_at,public.esb_stats(a.items,a.answers) stats
 from public.esb_attempts a where a.class_id=p_class order by a.started_at desc limit 2000) x;
 return jsonb_build_object('roster',roster,'attempts',attempts,'updated_at',now(),'limit',2000);
end $$;

create function public.esb_teacher_attempt(p_attempt uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.esb_attempts;
begin
 select t.* into a from public.esb_attempts t join public.esb_classes c on c.id=t.class_id where t.id=p_attempt and c.teacher_id=auth.uid() and public.esb_is_teacher();
 if not found then raise exception 'Attempt not found'; end if;
 return to_jsonb(a)||jsonb_build_object('stats',public.esb_stats(a.items,a.answers));
end $$;

-- No direct table access; every application operation checks identity inside an RPC.
revoke all on function public.esb_is_teacher(),public.esb_item_correct(jsonb,jsonb),public.esb_stats(jsonb,jsonb),public.esb_attempt_payload(public.esb_attempts) from public,anon,authenticated;
revoke all on function public.esb_profile(text,text),public.esb_create_class(text),public.esb_classes_for_me(),public.esb_join_class(text),public.esb_enrollment(uuid,uuid,text),public.esb_start_attempt(uuid,text),public.esb_my_attempts(),public.esb_get_attempt(uuid),public.esb_save_answer(uuid,int,jsonb),public.esb_close_attempt(uuid,boolean),public.esb_teacher_dashboard(uuid),public.esb_teacher_attempt(uuid) from public,anon;
grant execute on function public.esb_profile(text,text),public.esb_create_class(text),public.esb_classes_for_me(),public.esb_join_class(text),public.esb_enrollment(uuid,uuid,text),public.esb_start_attempt(uuid,text),public.esb_my_attempts(),public.esb_get_attempt(uuid),public.esb_save_answer(uuid,int,jsonb),public.esb_close_attempt(uuid,boolean),public.esb_teacher_dashboard(uuid),public.esb_teacher_attempt(uuid) to authenticated;
