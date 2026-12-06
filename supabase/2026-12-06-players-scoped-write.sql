-- League Directors can only read players (players_staff_read), with no
-- write policy scoped to them -- only players_admin_write (admins only).
-- That's why Dan (a league director, not an admin) gets "new row violates
-- row-level security policy for table players" when reassigning a player
-- to one of his teams (a custom team, "Team Sharma") in the roster editor.
--
-- Can't just check has_scope(..., team) directly like staff_scoped_write
-- does: a custom team's players.team value is its *name* ("Team Sharma"),
-- while a director's scope is their age group ("5/6 Girls", stored as
-- scope_type='team' -- see 2026-11-08-league-directors-setup.sql). So a
-- custom team's name has to be resolved to its age_group first, the same
-- way custom_teams_write_scoped resolves it for the custom_teams table
-- itself. A built-in (non-custom) team's players.team value already *is*
-- its age group, so the direct has_scope check still covers those.
--
-- Admin keeps full access via the existing players_admin_write policy.

drop policy if exists "players_scoped_write" on public.players;
create policy "players_scoped_write" on public.players for all
  using (
    public.has_scope('team', team) or public.has_scope('age_group', team)
    or exists (
      select 1 from public.custom_teams ct
      where ct.name = players.team
        and (public.has_scope('team', ct.age_group) or public.has_scope('age_group', ct.age_group))
    )
  )
  with check (
    public.has_scope('team', team) or public.has_scope('age_group', team)
    or exists (
      select 1 from public.custom_teams ct
      where ct.name = players.team
        and (public.has_scope('team', ct.age_group) or public.has_scope('age_group', ct.age_group))
    )
  );
