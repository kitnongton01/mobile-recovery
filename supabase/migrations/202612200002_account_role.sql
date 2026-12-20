alter table nu_campus.login_profiles add column role text not null default 'student' check(role in ('student','tutor'));
create function public.nu_account_role(actor uuid, action text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare chosen_role text;
begin
 if not exists(select from nu_campus.access_key where digest=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-campus-key','UTF8'))) then raise insufficient_privilege; end if;
 if action='role' then
  select role into chosen_role from nu_campus.login_profiles where uid=actor;
 elsif action='setRole' and args->>'role' in ('student','tutor') then
  update nu_campus.login_profiles set role=args->>'role' where uid=actor returning role into chosen_role;
 else raise invalid_parameter_value;
 end if;
 if chosen_role is null then raise insufficient_privilege; end if;
 return to_jsonb(chosen_role);
end $$;
revoke all on function public.nu_account_role(uuid,text,jsonb) from public;
grant execute on function public.nu_account_role(uuid,text,jsonb) to anon,authenticated;
