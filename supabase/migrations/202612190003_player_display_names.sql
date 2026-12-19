create or replace function public.nu_campus_api(actor uuid,action text,args jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if action='name' then return nu_campus.rename_player(actor,args->>'name');end if;
 return nu_campus.dispatch(actor,action,args);
end $$;
create function nu_campus.rename_player(actor uuid, n text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from nu_campus.access_key where digest=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-campus-key','UTF8'))) then raise insufficient_privilege;end if;
 n:=trim(n);
 if n is null or char_length(n) not between 2 and 24 or n ~ '[[:cntrl:]<>]' then raise invalid_parameter_value;end if;
 update nu_campus.players set name=n where id=actor;
 if not found then raise invalid_parameter_value;end if;
 return 'true';
end $$;
revoke all on function nu_campus.rename_player from public,authenticated;
grant execute on function nu_campus.rename_player to anon;
create or replace function public.nu_motion(actor uuid,action text,args jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare r jsonb; a jsonb;
begin
 r:=nu_campus.motion(actor,action,args);
 if r ? 'all' then
 select coalesce(jsonb_agg(item||jsonb_build_array(p.name)),'[]') into a from jsonb_array_elements(r->'all') item join nu_campus.players p on p.id=(item->>0)::uuid;
 r:=jsonb_set(r,'{all}',a);
 end if;
 return r;
end $$;
