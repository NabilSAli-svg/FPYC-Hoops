-- Dan Sharma coaches HS Boys in addition to directing 5/6 Girls, so his
-- League Director access should cover both, not just 5/6 Girls.

insert into user_scopes (user_id, scope_type, scope_value)
select id, 'team', 'HS Boys' from profiles where email = 'dansharma@gmail.com'
on conflict (user_id, scope_type, scope_value) do nothing;
