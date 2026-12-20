create index accounts_due_renewal on nu_campus.accounts(paid_until) where renew;
create or replace function nu_campus.dispatch(actor uuid, action text, args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r nu_campus.rooms;
 rid uuid := nullif(args->>'room','')::uuid;
 target uuid := nullif(args->>'to','')::uuid;
 body text:=left(trim(args->>'text'),500);
 result jsonb; learner uuid;
begin
 if not exists(select 1 from nu_campus.access_key where digest=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-campus-key','UTF8'))) then raise insufficient_privilege; end if;
 -- Settle expired memberships before either cleanup path can cascade-delete
 -- a live room. The locked due rows are rechecked on concurrent updates.
 if action in ('account','state','cleanup') then
  with due as (
   select a.uid from nu_campus.accounts a
   where a.renew and a.paid_until<=now() and (
    (a.uid=actor and action<>'cleanup') or
    (action<>'account' and exists(select from nu_campus.rooms live
      where live.owner=a.uid and live.updated>now()-interval '75 seconds'))
   ) order by a.uid for update
  )
  update nu_campus.accounts a set
   paid_until=case when a.balance>=129 then now()+interval '1 month' else a.paid_until end,
   balance=case when a.balance>=129 then a.balance-129 else a.balance end,
   renew=a.balance>=129
  from due where a.uid=due.uid;
 elsif action='cancelPlan' then
  update nu_campus.accounts set renew=false where uid=actor;
  return 'true';
 end if;
 if action='register' then
  insert into nu_campus.players(id,name) values(actor,args->>'login');
  insert into nu_campus.accounts(uid,login,salt,verifier,balance) values(actor,args->>'login',args->>'salt',args->>'verifier',case when args->>'sandbox'='true' then 500 else 0 end);
  return 'true';
 elsif action='credentials' then
  return (select jsonb_build_object('uid',uid,'salt',salt,'verifier',verifier) from nu_campus.accounts where login=args->>'login');
 elsif action='account' then
  return (select jsonb_build_object('uid',uid,'name',p.name,'avatar',p.avatar,'profile',profile,'balance',balance,'first',first_purchase,'renew',renew,'until',paid_until,'tutor',nu_campus.active_tutor(uid)) from nu_campus.accounts join nu_campus.players p on p.id=uid where uid=actor);
 elsif action='profile' then
  update nu_campus.accounts set profile=args where uid=actor;
  if not found then raise insufficient_privilege;end if;
  update nu_campus.players set name=args->>'display' where id=actor;
  return 'true';
 end if;
 if action<>'logout' and not exists(select from nu_campus.accounts where uid=actor and profile is not null) then raise insufficient_privilege;end if;
 if action='wallet' then
  return jsonb_build_object('balance',(select balance from nu_campus.accounts where uid=actor),
    'history',coalesce((select jsonb_agg(x order by created desc) from
      (select kind,amount,bank,fee_satang,created from nu_campus.wallet_events where uid=actor order by created desc limit 10) x),'[]'));
 elsif action='transfer' then
  declare
   coins integer:=(args->>'amount')::int;
   destination text:=args->>'bank';
   operation text:=args->>'kind';
   tx uuid:=(args->>'request')::uuid;
  begin
   perform uid from nu_campus.accounts where uid=actor for update;
   if exists(select from nu_campus.wallet_events where uid=actor and request=tx) then return 'true';end if;
   if coins not between 1 and 100000 or destination not in ('demo','extra') or operation not in ('deposit','withdraw') then return 'false';end if;
   update nu_campus.accounts set balance=balance+case when operation='deposit' then coins else -coins end
    where uid=actor and (operation='deposit' or balance>=coins);
   if not found then return 'false'; end if;
   insert into nu_campus.wallet_events(uid,request,kind,amount,bank,fee_satang)
   values(actor,tx,operation,coins,destination,case when operation='deposit' then 0 when destination='extra' then 9*coins else 8*coins end);
   return 'true';
  end;
 end if;
 if action='subscribe' then
  update nu_campus.accounts set first_purchase=coalesce(first_purchase,now()),renew=true,paid_until=now()+interval '1 month',balance=balance-129 where uid=actor and balance>=129 and (paid_until is null or paid_until<=now());
  return to_jsonb(found);
 end if;
 if action='cleanup' then
  delete from nu_campus.rooms where updated<=now()-interval '75 seconds' or not nu_campus.active_tutor(owner);
  return 'true';
 end if;
 if action in ('start','upload','files','download','live') then
  select * into r from nu_campus.rooms where id=rid and updated>now()-interval '75 seconds' and nu_campus.active_tutor(owner) for update;
  if not found or not nu_campus.allowed(actor,rid) then raise insufficient_privilege;end if;
  if action='files' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',filename)) from nu_campus.materials where room=rid),'[]');
  elsif action='download' then
   return (select jsonb_build_object('name',filename,'data',content) from nu_campus.materials where room=rid and id=(args->>'file')::uuid);
  end if;
  if r.owner<>actor then raise insufficient_privilege;end if;
  if action='upload' then
   if (select count(*) from nu_campus.materials where room=rid)>=8 then return 'false';end if;
   insert into nu_campus.materials(room,filename,content) values(rid,args->>'name',args->>'data');
   insert into nu_campus.file_log values(args->>'name');
   return 'true';
  elsif action='start' then
   if r.started then return 'true';end if;
   update nu_campus.rooms set started=true where id=rid returning * into r;
   for learner in select player from nu_campus.admitted where room=rid and until_at>now() order by player for update loop
    -- Admission lasts longer than live presence. Remove disconnected
    -- waiters so returning learners must explicitly join the ongoing room.
    if not exists(select from nu_campus.presence p
      where p.zone=rid::text and p.player=learner and p.touched>now()-interval '12 seconds')
      or not nu_campus.allowed(learner,rid) then
     delete from nu_campus.admitted where room=rid and player=learner;
    elsif not nu_campus.charge(r,learner) then
     delete from nu_campus.admitted where room=rid and player=learner;
    end if;
   end loop;
   return 'true';
  end if;
 end if;
 if action='avatar' then update nu_campus.players set avatar=(args->>'avatar')::int where id=actor;return true::text::jsonb;end if;
 if action='logout' then delete from nu_campus.admitted where player=actor;update nu_campus.players set seen='-infinity' where id=actor;delete from nu_campus.rooms where owner=actor;return 'true';end if;
 if action='note' then
  delete from nu_campus.notes where author=actor or expires<=now();
  if coalesce(body,'')<>'' then insert into nu_campus.notes(author,content) values(actor,body); end if;
  return 'true';
 elsif action='lock' then
  update nu_campus.rooms set locked=(args->>'locked')::boolean where owner=actor and id=rid;
  return to_jsonb(found);
 elsif action='join' then
  select * into r from nu_campus.rooms where id=rid and updated>now()-interval '75 seconds' for update;
  if not found or not nu_campus.active_tutor(r.owner) or (args->>'phase') is distinct from (case when r.started then 'ongoing' else 'prepare' end) or (args->>'fee')::int is distinct from r.fee then return 'false'; end if;
  if r.owner=actor then return 'true'; end if;
  if r.locked or (r.friends_only and not nu_campus.is_friend(actor,r.owner)) then return 'false'; end if;
  if r.secret is not null and r.secret is distinct from args->>'proof' then return 'false'; end if;
  if r.started then
   if not nu_campus.charge(r,actor) then return 'false'; end if;
  elsif not exists(select from nu_campus.accounts where uid=actor and balance>=r.fee) then return 'false';
  end if;
  insert into nu_campus.admitted(player,room) values(actor,rid)
   on conflict(player) do update set room=excluded.room,until_at=now()+interval '90 seconds';
  return 'true';
 elsif action='depart' then
  delete from nu_campus.admitted where player=actor and room=rid;
  return 'true';
 elsif action='create' then
  if not nu_campus.active_tutor(actor) then raise insufficient_privilege;end if;
  perform 1 from nu_campus.accounts where uid=actor for update;
  if exists(select from nu_campus.rooms where owner=actor and updated>now()-interval '75 seconds') then raise invalid_parameter_value;end if;
  if coalesce(trim(args->>'name'),'')='' then raise invalid_parameter_value;end if;
  delete from nu_campus.rooms where owner=actor;
  insert into nu_campus.rooms(owner,name,friends_only,secret,fee) values(actor,left(trim(args->>'name'),60),coalesce((args->>'friends')::boolean,false),args->>'proof',(args->>'fee')::int) returning * into r;
  return to_jsonb(r)-'secret';
 elsif action='live' then
  update nu_campus.rooms set link=args->>'link',updated=now() where owner=actor and id=rid;
 elsif action='close' then delete from nu_campus.rooms where owner=actor and id=rid;
 elsif action='state' then
  delete from nu_campus.rooms where updated<=now()-interval '75 seconds' or not nu_campus.active_tutor(owner);
  update nu_campus.players set seen=now() where id=actor and (seen is null or seen<now()-interval '8 seconds');
  update nu_campus.rooms set updated=now() where id=rid and owner=actor and updated<now()-interval '12 seconds';
  update nu_campus.admitted set until_at=now()+interval '90 seconds' where player=actor and room=rid and until_at between now() and now()+interval '60 seconds';
  return jsonb_build_object(
   'notes',coalesce((select jsonb_agg(jsonb_build_object('id',author,'name',p.name,'text',content,'expires',extract(epoch from expires)*1000) order by expires desc)
    from nu_campus.notes join nu_campus.players p on p.id=author where expires>now() and (author=actor or nu_campus.is_friend(actor,author))),'[]'),
   'people',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)) from nu_campus.players where id<>actor and avatar is not null and seen>now()-interval '35 seconds'),'[]'),
   'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'owner',owner,'tutor',p.name,'link',case when started and a.id=rid and nu_campus.allowed(actor,a.id) then link else '' end,
    'fee',fee,'phase',case when started then 'ongoing' else 'prepare' end,'paid',exists(select from nu_campus.receipts where room=a.id and student=actor),
    'joined',nu_campus.allowed(actor,a.id),'locked',locked,'friends',friends_only,'password',secret is not null,
    'eligible',not friends_only or owner=actor or nu_campus.is_friend(actor,owner),
    'count',1+(select count(*) from nu_campus.presence pr where pr.zone=a.id::text and pr.player<>a.owner and pr.touched>now()-interval '12 seconds'))) from nu_campus.rooms a join nu_campus.players p on p.id=a.owner where updated>now()-interval '75 seconds'),'[]'),
   'messages',coalesce((select jsonb_agg(item order by created) from (select m.created,jsonb_build_object('id',m.id,'from',sender,'to',recipient,'sender',s.name,'recipient',t.name,'text',m.body,'room',room,'status',status,'read',opened,'time',extract(epoch from created)*1000) item from nu_campus.messages m join nu_campus.players s on s.id=sender join nu_campus.players t on t.id=recipient where actor in(sender,recipient) order by m.created desc limit 100) recent),'[]'));
 elsif action='send' then
  if rid is not null then select * into strict r from nu_campus.rooms where id=rid and owner=actor and updated>now()-interval '75 seconds';body=r.name;end if;
  if target is null or target=actor or coalesce(body,'')='' then raise invalid_parameter_value;end if;
  insert into nu_campus.messages(sender,recipient,body,room,status) values(actor,target,body,rid,case when rid is null then '' else 'pending' end);
 elsif action='reply' then
  update nu_campus.messages set status=args->>'status',opened=true where id=(args->>'id')::uuid and recipient=actor and status='pending' and args->>'status' in ('accepted','declined');
 elsif action='read' then update nu_campus.messages set opened=true where recipient=actor and room is null and not opened;return 'true';
 else raise invalid_parameter_value;
 end if;
 if not found then raise invalid_parameter_value;end if;
 return 'true';
end $$;
