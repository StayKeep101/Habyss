-- One request per idle sync (audit round 2, R1): sync_pull also answers the two reads every sync still made on its own,
-- when the device asks for them.
--
--   brain_dump  the thoughts changed since the device's cursor, like the four tables (key `brain_dump` in p_since; an
--               empty string means "from the start")
--   shared      the open shares (key `shared` in p_since, any value): {"habit_ids", "task_ids"} shared with you, the
--               phone's pullShared list; {"owned_habit_ids", "owned_task_ids"} the ones you share, which the desktop
--               also marks as shared (src-tauri/src/cloud/sync.rs pull_shared)
--
-- Opt-in: a device that does not send those keys gets exactly what 20261126000300 returned (the same four tables, the
-- same rows), so installed apps are unaffected and never download data they would ignore.
-- Rollback: re-run supabase/migrations/20261126000300_sync_pull.sql.
create or replace function public.sync_pull(p_since jsonb default '{}'::jsonb, p_limit int default 500)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
    me uuid := auth.uid();
    lim int := least(greatest(coalesce(p_limit, 500), 1), 1000);
    t text;
    since timestamptz;
    rows jsonb;
    out jsonb := '{}'::jsonb;
    tables text[] := array['habits', 'tasks', 'habit_completions', 'day_inputs'];
begin
    if me is null then raise exception 'Sign in to sync' using errcode = '28000'; end if;
    if p_since ? 'brain_dump' then tables := tables || 'brain_dump'::text; end if;
    foreach t in array tables loop
        if to_regclass('public.' || t) is null then continue; end if;
        since := nullif(p_since ->> t, '')::timestamptz;
        execute format(
            'select coalesce(jsonb_agg(to_jsonb(r) order by r.updated_at, %s), ''[]''::jsonb)
               from (select * from public.%I
                      where user_id = $1 and ($2 is null or updated_at >= $2)
                      order by updated_at, %s limit $3) r',
            case when t = 'day_inputs' then 'r.key' else 'r.id' end, t, case when t = 'day_inputs' then 'key' else 'id' end)
        into rows using me, since, lim;
        out := out || jsonb_build_object(t, rows);
    end loop;
    if p_since ? 'shared' and to_regclass('public.shared_habits') is not null and to_regclass('public.shared_tasks') is not null then
        out := out || jsonb_build_object('shared', jsonb_build_object(
            'habit_ids', coalesce((select jsonb_agg(distinct s.habit_id) from public.shared_habits s
                                    where s.shared_with_id = me and s.status = 'accepted' and s.deleted_at is null), '[]'::jsonb),
            'task_ids', coalesce((select jsonb_agg(distinct s.task_id) from public.shared_tasks s
                                   where s.shared_with_id = me and s.status = 'accepted' and s.deleted_at is null), '[]'::jsonb),
            'owned_habit_ids', coalesce((select jsonb_agg(distinct s.habit_id) from public.shared_habits s
                                          where s.owner_id = me and s.status = 'accepted' and s.deleted_at is null), '[]'::jsonb),
            'owned_task_ids', coalesce((select jsonb_agg(distinct s.task_id) from public.shared_tasks s
                                         where s.owner_id = me and s.status = 'accepted' and s.deleted_at is null), '[]'::jsonb)));
    end if;
    return out;
end $$;
revoke all on function public.sync_pull(jsonb, int) from public, anon;
grant execute on function public.sync_pull(jsonb, int) to authenticated;
