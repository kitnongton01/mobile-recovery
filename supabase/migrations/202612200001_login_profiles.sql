create table nu_campus.login_profiles (
 uid uuid primary key references nu_campus.players(id),
 login text unique not null,
 salt text not null,
 verifier text not null,
 profile jsonb
);
alter table nu_campus.login_profiles enable row level security;
revoke all on nu_campus.login_profiles from public,anon,authenticated;
create function public.nu_login_api(actor uuid, action text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not exists(select from nu_campus.access_key where digest=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-campus-key','UTF8'))) then raise insufficient_privilege; end if;
 if action='register' then
  if coalesce(args->>'login','')='' then raise invalid_parameter_value; end if;
  insert into nu_campus.players(id,name) values(actor,args->>'login');
  insert into nu_campus.login_profiles(uid,login,salt,verifier) values(actor,args->>'login',args->>'salt',args->>'verifier');
  return 'true';
 elsif action='credentials' then
  return (select jsonb_build_object('uid',uid,'salt',salt,'verifier',verifier) from nu_campus.login_profiles where login=args->>'login');
 elsif action='account' then
  return (select jsonb_build_object('uid',p.id,'name',p.name,'avatar',p.avatar,'profile',a.profile,'tutor',false,'balance',0,'renew',false,'until',null) from nu_campus.login_profiles a join nu_campus.players p on p.id=a.uid where a.uid=actor);
 elsif action='profile' then
  update nu_campus.login_profiles set profile=args where uid=actor;
  if not found then raise insufficient_privilege; end if;
  update nu_campus.players set name=args->>'display' where id=actor;
  return 'true';
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function public.nu_login_api(uuid,text,jsonb) from public;
grant execute on function public.nu_login_api(uuid,text,jsonb) to anon,authenticated;
