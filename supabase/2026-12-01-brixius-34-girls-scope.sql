-- James Brixius coaches both 3/4 Girls and 7/8 Girls, so his League
-- Director access should cover both age groups, not just 7/8 Girls.

insert into user_scopes (user_id, scope_type, scope_value)
select id, 'team', '3/4 Girls' from profiles where email = 'james.j.brixius@gmail.com'
on conflict (user_id, scope_type, scope_value) do nothing;
