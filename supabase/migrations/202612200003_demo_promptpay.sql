create table nu_campus.demo_lessons (
 room uuid primary key, tutor uuid not null references nu_campus.players(id),
 title text not null, price integer not null check(price between 0 and 10000),
 ended timestamptz
);
create table nu_campus.demo_attendance (
 room uuid not null references nu_campus.demo_lessons(room),
 student uuid not null references nu_campus.players(id),
 reference uuid not null default gen_random_uuid() unique,
 paid timestamptz, primary key(room,student)
);
alter table nu_campus.demo_lessons enable row level security;
alter table nu_campus.demo_attendance enable row level security;
revoke all on nu_campus.demo_lessons,nu_campus.demo_attendance from public,anon,authenticated;
create function public.nu_demo_payment(actor uuid,action text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 room_id uuid := nullif(args->>'room','')::uuid;
 ref uuid := nullif(args->>'reference','')::uuid;
 amount integer := coalesce((args->>'price')::integer,0);
 result jsonb;
 lesson nu_campus.demo_lessons;
begin
 if not exists(select from nu_campus.access_key where digest=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-campus-key','UTF8'))) then raise insufficient_privilege; end if;
 if action='payCreate' then
  if amount not between 0 and 10000 or not exists(select from nu_campus.login_profiles where uid=actor and role='tutor') then raise insufficient_privilege; end if;
  result:=nu_campus.dispatch(actor,'create',args);
  room_id:=(result->>'id')::uuid;
  insert into nu_campus.demo_lessons(room,tutor,title,price) values(room_id,actor,result->>'name',amount);
  return result;
 elsif action='payJoin' then
  result:=nu_campus.dispatch(actor,'join',args);
  if result='true'::jsonb then
   insert into nu_campus.demo_attendance(room,student)
    select room,actor from nu_campus.demo_lessons where room=room_id and tutor<>actor and ended is null
    on conflict do nothing;
  end if;
  return result;
 elsif action='payClose' then
  select * into lesson from nu_campus.demo_lessons where room=room_id and tutor=actor for update;
  if not found then return nu_campus.dispatch(actor,'close',args); end if;
  result:=nu_campus.dispatch(actor,'close',args);
  update nu_campus.demo_lessons set ended=coalesce(ended,now()) where room=room_id;
  return result;
 elsif action='payments' then
  return coalesce((select jsonb_agg(jsonb_build_object('reference',a.reference,'room',l.room,'title',l.title,'price',l.price,'paid',a.paid) order by l.ended desc)
   from nu_campus.demo_attendance a join nu_campus.demo_lessons l using(room)
   where a.student=actor and l.ended is not null and l.price>0),'[]'::jsonb);
 elsif action='payConfirm' then
  update nu_campus.demo_attendance a set paid=coalesce(a.paid,now())
   from nu_campus.demo_lessons l where a.room=l.room and a.reference=ref and a.student=actor and l.ended is not null and l.price>0;
  if not found then raise insufficient_privilege; end if;
  return 'true';
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function public.nu_demo_payment(uuid,text,jsonb) from public;
grant execute on function public.nu_demo_payment(uuid,text,jsonb) to anon,authenticated;
