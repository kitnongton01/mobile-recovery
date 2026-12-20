create table nu_campus.room_documents(
 id uuid primary key default gen_random_uuid(),
 room uuid not null references nu_campus.rooms(id) on delete cascade,
 filename text not null, content text not null, created timestamptz default now()
);
create index room_documents_room on nu_campus.room_documents(room);
alter table nu_campus.room_documents enable row level security;
revoke all on nu_campus.room_documents from public,anon,authenticated;
create function public.nu_room_documents(actor uuid,action text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rid uuid:=(args->>'room')::uuid; host uuid;
begin
 if not exists(select from nu_campus.access_key where digest=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-campus-key','UTF8'))) then raise insufficient_privilege; end if;
 select owner into host from nu_campus.rooms where id=rid and updated>now()-interval '75 seconds' for update;
 if not found or not nu_campus.allowed(actor,rid) then raise insufficient_privilege; end if;
 if action='files' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',filename) order by created desc) from nu_campus.room_documents where room=rid),'[]'::jsonb);
 elsif action='download' then
  return (select jsonb_build_object('name',filename,'data',content) from nu_campus.room_documents where room=rid and id=(args->>'file')::uuid);
 elsif action='upload' then
  if host<>actor then raise insufficient_privilege;end if;
  if (select count(*) from nu_campus.room_documents where room=rid)>=8 then return 'false';end if;
  if octet_length(decode(args->>'data','base64')) not between 1 and 2097152 then raise invalid_parameter_value;end if;
  insert into nu_campus.room_documents(room,filename,content) values(rid,args->>'name',args->>'data');
  return 'true';
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function public.nu_room_documents(uuid,text,jsonb) from public;
grant execute on function public.nu_room_documents(uuid,text,jsonb) to anon;
