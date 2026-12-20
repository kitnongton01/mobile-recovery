alter table nu_campus.demo_lessons add column opened_at timestamptz;
alter table nu_campus.demo_lessons alter column opened_at set default now();

-- All amounts in satang. No real payment provider.
create table nu_campus.demo_wallets (
 uid uuid primary key references nu_campus.players(id),
 balance bigint not null default 0 check(balance >= 0),
 earnings bigint not null default 0 check(earnings between 0 and balance)
);
create table nu_campus.demo_wallet_events (
 uid uuid references nu_campus.demo_wallets(uid), request_id uuid,
 kind text not null, amount bigint not null, fee bigint not null default 0,
 created_at timestamptz default now(), primary key(uid, request_id)
);
alter table nu_campus.demo_wallets enable row level security;
alter table nu_campus.demo_wallet_events enable row level security;
revoke all on nu_campus.demo_wallets,nu_campus.demo_wallet_events from public,anon,authenticated;

-- The existing payment RPC locks the attendance row and validates its owner.
create function nu_campus.settle_demo_lesson() returns trigger language plpgsql set search_path='' as $$
declare teacher uuid; cost bigint;
begin
 select tutor, price*100 into strict teacher,cost from nu_campus.demo_lessons
 where room=new.room and ended is not null and price>0 and tutor<>new.student;
 insert into nu_campus.demo_wallets(uid) select unnest(array[teacher,new.student]) order by 1 on conflict do nothing;
 perform uid from nu_campus.demo_wallets where uid in (teacher,new.student) order by uid for update;
 update nu_campus.demo_wallets set balance=balance-cost, earnings=greatest(0,earnings-cost)
 where uid=new.student and balance>=cost;
 if not found then raise exception using errcode='NW001',message='Insufficient demo balance'; end if;
 update nu_campus.demo_wallets set balance=balance+cost, earnings=earnings+cost where uid=teacher;
 insert into nu_campus.demo_wallet_events(uid,request_id,kind,amount)
 values(new.student,new.reference,'payment',-cost),(teacher,new.reference,'income',cost);
 return new;
end $$;
create trigger settle_demo_lesson after update of paid on nu_campus.demo_attendance
 for each row when (old.paid is null and new.paid is not null) execute function nu_campus.settle_demo_lesson();

create function public.nu_demo_wallet(actor uuid,action text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare w nu_campus.demo_wallets; tutor_mode boolean; amt bigint; charge bigint:=0; earned bigint; rid uuid;
begin
 if not exists(select from nu_campus.access_key where digest=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-campus-key','UTF8'))) then raise insufficient_privilege; end if;
 if action='lessonSummary' then
  return (select jsonb_build_object('title',l.title,'price',l.price,
   'minutes',ceil(extract(epoch from (l.ended-l.opened_at))/60),
   'students',(select coalesce(jsonb_agg(jsonb_build_object('id',a.reference,'name',p.name,'paid',a.paid is not null)
    order by p.name,a.reference),'[]'::jsonb) from nu_campus.demo_attendance a
    join nu_campus.players p on p.id=a.student where a.room=l.room))
   from nu_campus.demo_lessons l where l.room=(args->>'room')::uuid and l.tutor=actor and l.ended is not null);
 end if;
 select role='tutor' into strict tutor_mode from nu_campus.login_profiles where uid=actor for share;
 insert into nu_campus.demo_wallets(uid) values(actor) on conflict do nothing;
 select * into strict w from nu_campus.demo_wallets where uid=actor for update;
 if action in ('deposit','withdraw') then
  amt:=(args->>'amount')::bigint;
  rid:=(args->>'request')::uuid;
  if amt is null or amt not between 1 and 10000000 or rid is null then raise invalid_parameter_value; end if;
  if exists(select from nu_campus.demo_wallet_events where uid=actor and request_id=rid) then raise invalid_parameter_value; end if;
  if action='withdraw' then
   if amt>w.balance then raise exception using errcode='NW001',message='Insufficient demo balance'; end if;
   earned:=least(amt,w.earnings);
   charge:=(8*(case when tutor_mode then amt else earned end)+50)/100;
   if charge is distinct from (args->>'fee')::bigint then raise invalid_parameter_value; end if;
   w.earnings:=w.earnings-earned;
   amt:=-amt;
  end if;
  update nu_campus.demo_wallets set balance=balance+amt, earnings=w.earnings where uid=actor returning * into w;
  insert into nu_campus.demo_wallet_events(uid,request_id,kind,amount,fee) values(actor,rid,action,amt,charge);
 elsif action<>'demoWallet' then raise invalid_parameter_value;
 end if;
 return jsonb_build_object('balance',w.balance,'earnings',w.earnings,'tutor',tutor_mode,'fee',charge);
end $$;
revoke all on function public.nu_demo_wallet(uuid,text,jsonb) from public;
grant execute on function public.nu_demo_wallet(uuid,text,jsonb) to anon,authenticated;
