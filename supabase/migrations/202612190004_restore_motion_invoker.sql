create or replace function public.nu_motion(actor uuid,action text,args jsonb) returns jsonb language sql security invoker set search_path='' as $$select nu_campus.motion(actor,action,args)$$;
