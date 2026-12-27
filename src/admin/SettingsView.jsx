import { useState, useEffect } from 'react';
import { Card, Button, Icon, Display, Eyebrow, Pill, Avatar } from '../shared/index.js';
import { TEAM_INFO, TEAMS_INFO, ACTIVE_SPORTS, REC_DIVISION, useStaff, usePlayers, useFeeSettings, DEFAULT_FEE_SETTINGS, useDiscountCodes, DEFAULT_DISCOUNT_CODES, applyDiscount } from '../shared/store.js';
import { supabase } from '../shared/supabase.js';
import { ROLES, roleLabel as roleLabelOf } from '../shared/roles.js';

const NOTIF_GROUPS = [
  {
    label: 'Game day',
    items: [
      { id: 'game_reminder',  label: 'Game reminders',       sub: '48h and 24h before tip-off', email: true,  sms: true  },
      { id: 'rsvp_update',    label: 'RSVP updates',         sub: 'When a player responds',      email: true,  sms: false },
      { id: 'lineup_confirm', label: 'Lineup confirmations', sub: 'After lineup is saved',        email: false, sms: false },
    ],
  },
  {
    label: 'Roster',
    items: [
      { id: 'new_player',     label: 'New player added',     sub: 'When director adds a player', email: true,  sms: false },
      { id: 'waiver_missing', label: 'Missing waivers',      sub: 'Alert before game day',        email: true,  sms: true  },
      { id: 'status_change',  label: 'Player status change', sub: 'Active / inactive updates',    email: true,  sms: false },
    ],
  },
  {
    label: 'League',
    items: [
      { id: 'commissioner',   label: 'Admin messages',         sub: 'From league office',         email: true,  sms: false },
      { id: 'schedule_change',label: 'Schedule changes',      sub: 'Location / time updates',    email: true,  sms: true  },
    ],
  },
];

const SETTINGS_TABS = [
  { id: 'team',    label: 'Team Info',   icon: 'shield' },
  { id: 'teams',   label: 'All Teams',   icon: 'layers' },
  { id: 'coaches', label: 'Coaches & Permissions', icon: 'key' },
  { id: 'notifs',  label: 'Notifications', icon: 'bell' },
  { id: 'fees',    label: 'Fees',         icon: 'dollar-sign' },
  { id: 'account', label: 'Account',     icon: 'user' },
];

// A League Director only manages their own age group's teams/coaches and
// their own account -- the rest (team-wide info, notifications, fees)
// is admin-only.
const LEAGUE_DIRECTOR_TABS = new Set(['teams', 'coaches', 'account']);

export default function SettingsView({ profile, role, scopes, teamsInfo, customTeams, setCustomTeams, allowedTeams }) {
  const tabs = role === 'admin'
    ? SETTINGS_TABS
    : SETTINGS_TABS.filter(t => LEAGUE_DIRECTOR_TABS.has(t.id)).map(t => t.id === 'teams' ? { ...t, label: 'My Teams' } : t);
  const [tab, setTab] = useState(role === 'admin' ? 'team' : 'teams');
  const info = teamsInfo || TEAMS_INFO;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Tab nav */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            padding: '12px 20px', border: 'none', background: 'transparent', cursor: 'pointer',
            borderBottom: `2px solid ${tab === t.id ? 'var(--varsity-gold)' : 'transparent'}`,
            color: tab === t.id ? 'var(--court-navy)' : 'var(--fg-muted)',
            fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 14,
            display: 'inline-flex', alignItems: 'center', gap: 8,
            marginBottom: -1,
          }}>
            <Icon name={t.icon} size={16} />
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'team'    && <TeamInfoTab />}
      {tab === 'teams'   && <TeamsTab teamsInfo={info} role={role} scopes={scopes} customTeams={customTeams} setCustomTeams={setCustomTeams} allowedTeams={allowedTeams} />}
      {tab === 'coaches' && <CoachesTab teamsInfo={info} />}
      {tab === 'notifs'  && <NotificationsTab />}
      {tab === 'fees'    && <FeesTab />}
      {tab === 'account' && <AccountTab profile={profile} role={role} />}
    </div>
  );
}

const DIVISIONS = ['Boys K–2 House', 'Girls K–2 House', 'Boys 3–4 House', 'Girls 3–4 House', 'Boys 5–6 House', 'Girls 5–6 House', 'Boys 7–8 House', 'Girls 7–8 House', 'Boys 3–4 Select', 'Boys 5–6 Select', 'Boys 7–8 Select', 'Girls 5–6 Select', 'Girls 7–8 Select'];

function TeamInfoTab() {
  const [info, setInfo] = useState({
    name:       TEAM_INFO.name,
    division:   TEAM_INFO.division,
    season:     'Season 2025–26',
    homeGym:    'Robinson Secondary · Gym B',
    homeGymAddr:'5035 Sideburn Rd, Fairfax, VA 22032',
    jerseyHome: 'Navy (#0A1F3D)',
    jerseyAway: 'White',
    rosterLimit: '15',
    quarterLen:  '8',
    coach:      TEAM_INFO.coach,
    coachEmail: TEAM_INFO.coachEmail,
    coachPhone: '(703) 555-0210',
    seasonStart:'Sat, Dec 7, 2025',
    seasonEnd:  'Sat, Feb 22, 2026',
  });
  const [saved, setSaved] = useState(false);

  function handleSave() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  const set = (key, val) => setInfo(i => ({ ...i, [key]: val }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 720 }}>
      {/* Identity */}
      <Card padding={22}>
        <Eyebrow style={{ marginBottom: 16 }}>Team identity</Eyebrow>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <InputField label="Team name" value={info.name} onChange={e => set('name', e.target.value)} />
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fg-soft)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Division</div>
            <select
              value={info.division}
              onChange={e => set('division', e.target.value)}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border)', fontFamily: 'var(--font-body)', fontSize: 14, background: 'var(--bone)', color: 'var(--fg)', outline: 'none' }}
            >
              {DIVISIONS.map(d => <option key={d}>{d}</option>)}
            </select>
          </div>
          <InputField label="Season" value={info.season} onChange={e => set('season', e.target.value)} />
          <InputField label="Season start" value={info.seasonStart} onChange={e => set('seasonStart', e.target.value)} />
          <InputField label="Season end" value={info.seasonEnd} onChange={e => set('seasonEnd', e.target.value)} />
        </div>
      </Card>

      {/* Gym & jerseys */}
      <Card padding={22}>
        <Eyebrow style={{ marginBottom: 16 }}>Home gym & jerseys</Eyebrow>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <InputField label="Home gym" value={info.homeGym} onChange={e => set('homeGym', e.target.value)} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <InputField label="Gym address" value={info.homeGymAddr} onChange={e => set('homeGymAddr', e.target.value)} />
          </div>
          <div>
            <InputField label="Home jersey" value={info.jerseyHome} onChange={e => set('jerseyHome', e.target.value)} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <div style={{ width: 28, height: 28, borderRadius: 6, background: '#0A1F3D', border: '1px solid var(--border)' }} />
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Worn for home games</span>
            </div>
          </div>
          <div>
            <InputField label="Away jersey" value={info.jerseyAway} onChange={e => set('jerseyAway', e.target.value)} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <div style={{ width: 28, height: 28, borderRadius: 6, background: '#fff', border: '1.5px solid var(--border)' }} />
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Worn for away games</span>
            </div>
          </div>
        </div>
      </Card>

      {/* Game format */}
      <Card padding={22}>
        <Eyebrow style={{ marginBottom: 16 }}>Game format</Eyebrow>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
          <InputField label="Roster limit" value={info.rosterLimit} onChange={e => set('rosterLimit', e.target.value)} />
          <InputField label="Quarter length (min)" value={info.quarterLen} onChange={e => set('quarterLen', e.target.value)} />
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fg-soft)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Format</div>
            <select style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border)', fontFamily: 'var(--font-body)', fontSize: 14, background: 'var(--bone)', color: 'var(--fg)', outline: 'none' }}>
              <option>4 quarters</option>
              <option>2 halves</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Coach contact */}
      <Card padding={22}>
        <Eyebrow style={{ marginBottom: 16 }}>Head coach contact</Eyebrow>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <InputField label="Name" value={info.coach} onChange={e => set('coach', e.target.value)} />
          <InputField label="Phone" value={info.coachPhone} onChange={e => set('coachPhone', e.target.value)} />
          <div style={{ gridColumn: '1 / -1' }}>
            <InputField label="Email" value={info.coachEmail} onChange={e => set('coachEmail', e.target.value)} type="email" />
          </div>
        </div>
      </Card>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button kind="gold" icon={saved ? 'check' : 'save'} onClick={handleSave}>
          {saved ? 'Saved!' : 'Save team info'}
        </Button>
      </div>

      {saved && (
        <div style={{ position: 'fixed', bottom: 28, left: '50%', transform: 'translateX(-50%)', background: 'var(--court-navy)', color: '#fff', padding: '10px 22px', borderRadius: 999, fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, zIndex: 300, boxShadow: 'var(--shadow-3)', whiteSpace: 'nowrap', pointerEvents: 'none' }}>
          <Icon name="check-circle" size={16} color="var(--varsity-gold)" /> Team info saved
        </div>
      )}
    </div>
  );
}

const NEW_TEAM_COLORS = ['#0A1F3D', '#C8102E', '#1F8A5B', '#E87722', '#7C3AED', '#0F766E', '#B45309', '#1D4ED8'];

function TeamsTab({ teamsInfo, role, scopes = [], customTeams = [], setCustomTeams, allowedTeams }) {
  const [players] = usePlayers();
  const info = teamsInfo || TEAMS_INFO;
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState('');
  const [division, setDivision] = useState('');
  const [createError, setCreateError] = useState('');

  // A League Director can only create teams in their own age group(s) --
  // the same scope_value(s) their user_scopes rows already grant them. A
  // director can be scoped to more than one age group (e.g. someone who
  // directs both 3/4 Girls and 7/8 Girls), so this is a list, not a single
  // value, and they pick which one a new team belongs to.
  const myAgeGroups = [...new Set(
    scopes.filter(s => s.scope_type === 'team' || s.scope_type === 'age_group').map(s => s.scope_value)
  )];
  const myAgeGroup = myAgeGroups[0] || '';
  const [selectedAgeGroup, setSelectedAgeGroup] = useState('');
  const activeAgeGroup = selectedAgeGroup || myAgeGroup;
  const myPool = info[activeAgeGroup]; // the house league itself, e.g. '5/6 Girls'
  const canCreate = role === 'admin' || (role === 'league_director' && myAgeGroup);
  const activeSportIds = new Set(ACTIVE_SPORTS.map(s => s.id));
  const divisionOptions = [...new Set(
    Object.values(info).filter(t => activeSportIds.has(t.sport || 'basketball')).map(t => t.division).filter(Boolean)
  )];

  // House leagues (pool: true) aren't teams -- they're the unassigned player
  // pool a draft splits into real teams -- so they never show up here. Teams
  // for a disabled sport (e.g. football, soccer are currently off) stay out
  // of this list too -- real teams, just not running right now.
  const teams = Object.values(info)
    .filter(t => !t.archived && !t.pool && activeSportIds.has(t.sport || 'basketball'))
    .filter(t => !allowedTeams || allowedTeams.includes(t.name))
    .map(t => ({
      ...t,
      players: players.filter(p => p.team === t.name).length,
    }));

  async function handleCreate(e) {
    e.preventDefault();
    setCreateError('');
    const trimmed = name.trim();
    if (!trimmed) { setCreateError('Team name is required.'); return; }
    if (info[trimmed]) { setCreateError(`A team named "${trimmed}" already exists.`); return; }
    // A director's new team belongs to their league's real division (e.g.
    // "Winter Rec"), not the age group itself -- the age group is only the
    // RLS scope key (age_group) that lets them manage it.
    const teamDivision = role === 'admin' ? division : (myPool?.division || REC_DIVISION);
    if (!teamDivision) { setCreateError('No division set -- enter one.'); return; }
    const row = {
      id: 'team-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      name: trimmed,
      division: teamDivision,
      sport: 'basketball',
      color: NEW_TEAM_COLORS[customTeams.length % NEW_TEAM_COLORS.length],
      age_group: role === 'admin' ? teamDivision : activeAgeGroup,
      coach: 'Coach',
      no_draft: false,
      archived: false,
    };
    const { error } = await setCustomTeams(prev => [...prev, row]);
    if (!error) {
      setName(''); setDivision(''); setShowNew(false);
    } else {
      setCreateError(`Could not create team: ${error.message}`);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <Display size={22}>{allowedTeams ? 'My teams' : 'All teams'}</Display>
          <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 4 }}>
            {allowedTeams ? `${teams.length} team${teams.length === 1 ? '' : 's'} in your age group` : `${teams.length} teams across the program`}
          </div>
        </div>
        {canCreate && !showNew && (
          <Button kind="gold" icon="plus" onClick={() => { setShowNew(true); setDivision(role === 'admin' ? '' : myAgeGroup); setSelectedAgeGroup(myAgeGroup); }}>New team</Button>
        )}
      </div>

      {showNew && (
        <Card style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Display size={18}>Create a team</Display>
          {createError && (
            <div style={{ background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.25)', borderRadius: 8, padding: '8px 12px', fontSize: 13, color: '#DC2626' }}>{createError}</div>
          )}
          <form onSubmit={handleCreate} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 200px' }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#374151' }}>Team name</label>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="5/6 Girls B" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 14, marginTop: 4 }} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#374151' }}>{role === 'admin' ? 'Division' : 'Age group'}</label>
              {role === 'admin' ? (
                <input value={division} onChange={e => setDivision(e.target.value)} list="division-options" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 14, marginTop: 4 }} />
              ) : myAgeGroups.length > 1 ? (
                <select value={activeAgeGroup} onChange={e => setSelectedAgeGroup(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 14, marginTop: 4 }}>
                  {myAgeGroups.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
              ) : (
                <div style={{ padding: '8px 12px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 14, marginTop: 4, color: 'var(--fg-muted)' }}>{myAgeGroup}</div>
              )}
              <datalist id="division-options">
                {divisionOptions.map(d => <option key={d} value={d} />)}
              </datalist>
            </div>
            <Button kind="primary" type="submit">Create</Button>
            <Button kind="ghost" type="button" onClick={() => setShowNew(false)}>Cancel</Button>
          </form>
        </Card>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
        {teams.map(team => (
          <Card key={team.id} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <Display size={22}>{team.name}</Display>
                <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 4 }}>{team.division}</div>
              </div>
              <div style={{ width: 14, height: 14, borderRadius: '50%', background: team.color, flexShrink: 0 }} />
            </div>
            <div style={{ display: 'flex', gap: 20, fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="user" size={14} color="var(--fg-muted)" />
                <span>{team.coach}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="users" size={14} color="var(--fg-muted)" />
                <span>{team.players} players</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

const PROGRAM_ORDER = ['Recreation', 'Select', 'Training', 'Operations'];

function CoachesTab({ teamsInfo }) {
  const info = teamsInfo || TEAMS_INFO;
  // A coach gets assigned to a real, drafted team, not the house-league pool
  // itself -- same pool: true teams hidden from the Teams list.
  const allTeamOptions = Object.keys(info).filter(t => !info[t].archived && !info[t].pool);
  const [staff] = useStaff();
  const [profiles, setProfiles] = useState({});
  const [scopesByUserId, setScopesByUserId] = useState({});
  const [busyEmail, setBusyEmail] = useState(null);
  const [activeProgram, setActiveProgram] = useState('All');

  useEffect(() => {
    supabase.from('profiles').select('id,email,role,team,pod').then(({ data, error }) => {
      if (error) { console.error('[supabase] fetch profiles:', error.message); return; }
      const map = {};
      (data || []).forEach(p => { map[(p.email || '').toLowerCase()] = p; });
      setProfiles(map);
    });
    // Real scope grants for a scoped role (League Director, etc.) -- a
    // person can hold more than one, unlike the single team/age group a
    // coach's profile.team carries.
    supabase.from('user_scopes').select('user_id,scope_type,scope_value').then(({ data, error }) => {
      if (error) { console.error('[supabase] fetch user_scopes:', error.message); return; }
      const map = {};
      (data || []).forEach(s => { (map[s.user_id] ??= []).push(s); });
      setScopesByUserId(map);
    });
  }, []);

  // Group staff by email; coaches with no email get a unique key per id.
  // A person can belong to more than one program (e.g. a Select coach who
  // also trains) -- every program and role/team they appear under is kept
  // on their one entry, instead of duplicating them into a row per program.
  const people = [];
  const seen = new Map();
  for (const s of staff) {
    const key = s.email ? s.email.toLowerCase() : `__noemail__${s.id}`;
    if (seen.has(key)) {
      const existing = seen.get(key);
      const already = existing.assignments.some(a => a.role === s.role && a.team === s.team && a.program === s.program);
      if (!already) existing.assignments.push({ role: s.role, team: s.team, program: s.program });
      if (s.program && !existing.programs.includes(s.program)) existing.programs.push(s.program);
    } else {
      const entry = { id: s.id, name: s.name, email: s.email || '', phone: s.phone, assignments: [{ role: s.role, team: s.team, program: s.program }], programs: s.program ? [s.program] : [] };
      seen.set(key, entry);
      people.push(entry);
    }
  }

  async function setCoachRole(email, newRole) {
    const key = email.toLowerCase();
    const profile = profiles[key];
    if (!profile) return;
    setBusyEmail(key);
    const { error } = await supabase.from('profiles').update({ role: newRole }).eq('id', profile.id);
    if (error) {
      console.error('[supabase] update profile role:', error.message);
    } else {
      setProfiles(p => ({ ...p, [key]: { ...profile, role: newRole } }));
    }
    setBusyEmail(null);
  }

  async function setCoachTeam(email, team) {
    const key = email.toLowerCase();
    const profile = profiles[key];
    if (!profile) return;
    // Clear any pod assignment on a team change -- a pod only means
    // something within K-3 3v3, so it can't carry over to a new team.
    const { error } = await supabase.from('profiles').update({ team, pod: null }).eq('id', profile.id);
    if (error) {
      console.error('[supabase] update profile team:', error.message);
    } else {
      setProfiles(p => ({ ...p, [key]: { ...profile, team, pod: null } }));
    }
  }

  async function setCoachPod(email, pod) {
    const key = email.toLowerCase();
    const profile = profiles[key];
    if (!profile) return;
    const { error } = await supabase.from('profiles').update({ pod: pod || null }).eq('id', profile.id);
    if (error) {
      console.error('[supabase] update profile pod:', error.message);
    } else {
      setProfiles(p => ({ ...p, [key]: { ...profile, pod: pod || null } }));
    }
  }

  const rows = activeProgram === 'All' ? people : people.filter(p => p.programs.includes(activeProgram));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <Display size={22}>Coaches & staff</Display>
        <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 4 }}>
          Manage app access and team assignments. Coaches log in at /admin with their email and password.
        </div>
      </div>

      {/* Program filter — narrows the list without duplicating anyone into it */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {['All', ...PROGRAM_ORDER].map(p => (
          <button key={p} onClick={() => setActiveProgram(p)} style={{
            padding: '6px 14px', borderRadius: 999, border: '1px solid var(--border)', cursor: 'pointer',
            background: activeProgram === p ? 'var(--court-navy)' : '#fff',
            color: activeProgram === p ? '#fff' : 'var(--fg)',
            fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 13,
          }}>
            {p} {p === 'All' ? `(${people.length})` : `(${people.filter(x => x.programs.includes(p)).length})`}
          </button>
        ))}
      </div>

      <Card padding={0} style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 640 }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: `240px 1fr 170px 170px`,
          padding: '10px 18px',
          background: 'var(--bone)',
          borderBottom: '1px solid var(--border)',
          fontSize: 10, letterSpacing: '0.10em', textTransform: 'uppercase', color: 'var(--fg-muted)', fontWeight: 700, gap: 8,
        }}>
          <div>Name</div>
          <div>Roles &amp; teams</div>
          <div>Assigned team</div>
          <div>Access</div>
        </div>

        {rows.length === 0 && (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-muted)', fontSize: 13 }}>No one in this program yet.</div>
        )}

        {rows.map((person, i) => {
          const key = person.email ? person.email.toLowerCase() : `__noemail__${person.id}`;
          const profile = person.email ? profiles[person.email.toLowerCase()] : null;
          const isAdmin = profile?.role === 'admin';
          const isCoach = profile?.role === 'coach';
          const hasAccess = isAdmin || isCoach;
          // When a program filter is active, only show that program's
          // badges/team on this row -- otherwise a person in multiple
          // programs still shows every tag regardless of which one you
          // filtered to.
          const visibleAssignments = activeProgram === 'All'
            ? person.assignments
            : person.assignments.filter(a => a.program === activeProgram);
          // Scoped roles (League Director, etc.) can hold more than one
          // scope -- show every real user_scopes grant, not just a guess
          // from their staff-directory assignments.
          const realScopes = !isAdmin && !isCoach && profile ? (scopesByUserId[profile.id] || []) : [];
          const scopedTeam = realScopes.length > 0 ? realScopes.map(s => s.scope_value).join(', ') : null;
          return (
            <div key={key} style={{
              display: 'grid',
              gridTemplateColumns: `240px 1fr 170px 170px`,
              padding: '14px 18px',
              borderBottom: i < rows.length - 1 ? '1px solid var(--border)' : 'none',
              alignItems: 'center', gap: 8,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Avatar name={person.name} size={32} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{person.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--fg-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{person.email || <span style={{ fontStyle: 'italic' }}>no email</span>}</div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {visibleAssignments.map((a, ai) => (
                  <Pill key={ai} kind="neutral">{a.role}{a.team ? ` · ${a.team}` : ''}</Pill>
                ))}
              </div>

              <div>
                {profile && isCoach ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <select
                      value={profile.team || ''}
                      onChange={e => setCoachTeam(person.email, e.target.value)}
                      style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--fg)', width: '100%' }}
                    >
                      <option value="">— unassigned —</option>
                      {allTeamOptions.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    {profile.team === 'K-3 3v3' && (
                      <select
                        value={profile.pod || ''}
                        onChange={e => setCoachPod(person.email, e.target.value)}
                        style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--fg)', width: '100%' }}
                      >
                        <option value="">All pods</option>
                        {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(p => <option key={p} value={p}>Pod {p}</option>)}
                      </select>
                    )}
                  </div>
                ) : profile && isAdmin ? (
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>All teams</span>
                ) : scopedTeam ? (
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)', fontStyle: 'italic' }}>{scopedTeam} (scoped)</span>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>—</span>
                )}
              </div>

              <div>
                {profile ? (
                  <select
                    value={profile.role || ''}
                    onChange={e => setCoachRole(person.email, e.target.value)}
                    disabled={busyEmail === key}
                    style={{
                      fontSize: 12, padding: '4px 8px', borderRadius: 6, width: '100%', fontWeight: 700,
                      border: `1px solid ${isAdmin ? '#E8B322' : hasAccess ? 'var(--court-navy)' : 'var(--border)'}`,
                      background: isAdmin ? '#FFF9E8' : hasAccess ? 'rgba(10,31,61,0.06)' : 'var(--surface)',
                      color: isAdmin ? '#916B00' : hasAccess ? 'var(--court-navy)' : 'var(--fg)',
                    }}
                  >
                    {Object.values(ROLES).map(r => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)' }} title={person.email ? 'No account yet — they must sign up first' : 'Add an email address to enable login'}>
                    {person.email ? 'No account' : 'Needs email'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        </div>
      </Card>
    </div>
  );
}

function TestSendCard() {
  const [testEmail, setTestEmail] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [status, setStatus] = useState({ email: '', sms: '' });
  const [busy, setBusy] = useState({ email: false, sms: false });

  async function describeError(error, data) {
    if (error?.context) {
      try {
        const body = await error.context.clone().json();
        return JSON.stringify(body.error || body);
      } catch {
        try { return await error.context.clone().text(); } catch { /* fall through */ }
      }
    }
    if (data?.error) return JSON.stringify(data.error);
    return error?.message || 'Send failed';
  }

  async function sendTestEmail() {
    if (!testEmail.trim()) return;
    setBusy(b => ({ ...b, email: true }));
    setStatus(s => ({ ...s, email: '' }));
    try {
      const { data, error } = await supabase.functions.invoke('send-email', {
        body: { to: testEmail.trim(), subject: 'FPYC Hoops test email', text: 'This is a test email from the FPYC Hoops admin console.' },
      });
      if (error || data?.success === false) throw new Error(await describeError(error, data));
      setStatus(s => ({ ...s, email: 'Test email sent!' }));
    } catch (err) {
      setStatus(s => ({ ...s, email: `Failed: ${err.message || err}` }));
    } finally {
      setBusy(b => ({ ...b, email: false }));
    }
  }

  async function sendTestSms() {
    if (!testPhone.trim()) return;
    setBusy(b => ({ ...b, sms: true }));
    setStatus(s => ({ ...s, sms: '' }));
    try {
      const { data, error } = await supabase.functions.invoke('send-sms', {
        body: { to: testPhone.trim(), body: 'This is a test text from the FPYC Hoops admin console.' },
      });
      if (error || data?.success === false) throw new Error(await describeError(error, data));
      setStatus(s => ({ ...s, sms: 'Test text sent!' }));
    } catch (err) {
      setStatus(s => ({ ...s, sms: `Failed: ${err.message || err}` }));
    } finally {
      setBusy(b => ({ ...b, sms: false }));
    }
  }

  return (
    <Card>
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Send a test message</div>
      <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginBottom: 12 }}>Verify your email and SMS providers are working.</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input style={{ flex: 1, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }} placeholder="test@example.com" value={testEmail} onChange={e => setTestEmail(e.target.value)} />
            <Button kind="quiet" icon="mail" disabled={busy.email || !testEmail.trim()} onClick={sendTestEmail}>{busy.email ? 'Sending…' : 'Send test email'}</Button>
          </div>
          {status.email && <div style={{ fontSize: 12, marginTop: 6, color: status.email.startsWith('Failed') ? 'var(--basketball-orange)' : 'var(--fg-muted)' }}>{status.email}</div>}
        </div>
        <div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input style={{ flex: 1, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }} placeholder="(703) 555-0123" value={testPhone} onChange={e => setTestPhone(e.target.value)} />
            <Button kind="quiet" icon="message-circle" disabled={busy.sms || !testPhone.trim()} onClick={sendTestSms}>{busy.sms ? 'Sending…' : 'Send test text'}</Button>
          </div>
          {status.sms && <div style={{ fontSize: 12, marginTop: 6, color: status.sms.startsWith('Failed') ? 'var(--basketball-orange)' : 'var(--fg-muted)' }}>{status.sms}</div>}
        </div>
      </div>
    </Card>
  );
}

function NotificationsTab() {
  const [prefs, setPrefs] = useState(() => {
    const map = {};
    NOTIF_GROUPS.forEach(g => g.items.forEach(item => {
      map[item.id] = { email: item.email, sms: item.sms };
    }));
    return map;
  });

  const toggle = (id, channel) => {
    setPrefs(prev => ({ ...prev, [id]: { ...prev[id], [channel]: !prev[id][channel] } }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 720 }}>
      <div>
        <Display size={22}>Notification preferences</Display>
        <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 4 }}>Choose how and when you receive alerts for your team.</div>
      </div>

      {/* Channel info */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Card style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(10,31,61,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon name="mail" size={20} color="var(--court-navy)" />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Email</div>
            <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 2 }}>mdavis@example.com</div>
            <Button kind="quiet" size="sm" style={{ marginTop: 6, padding: 0, fontSize: 12 }}>Change email</Button>
          </div>
        </Card>
        <Card style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(232,119,34,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon name="message-circle" size={20} color="var(--basketball-orange)" />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Text / SMS</div>
            <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 2 }}>(703) 555-0210</div>
            <Button kind="quiet" size="sm" style={{ marginTop: 6, padding: 0, fontSize: 12 }}>Change phone</Button>
          </div>
        </Card>
      </div>

      <TestSendCard />

      {/* Preference table */}
      {NOTIF_GROUPS.map(group => (
        <div key={group.label}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--fg-muted)', marginBottom: 10 }}>{group.label}</div>
          <Card padding={0}>
            {group.items.map((item, i) => (
              <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 18px', borderBottom: i < group.items.length - 1 ? '1px solid var(--border)' : 'none' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{item.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>{item.sub}</div>
                </div>
                <div style={{ display: 'flex', gap: 12 }}>
                  <Toggle label="Email" on={prefs[item.id]?.email} onToggle={() => toggle(item.id, 'email')} />
                  <Toggle label="SMS" on={prefs[item.id]?.sms} onToggle={() => toggle(item.id, 'sms')} orange />
                </div>
              </div>
            ))}
          </Card>
        </div>
      ))}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button kind="gold" icon="save">Save preferences</Button>
      </div>
    </div>
  );
}

function AccountTab({ profile: authProfile, role }) {
  const [account, setAccount] = useState({
    name: authProfile?.parent_name || authProfile?.first_name || '',
    email: authProfile?.email || '',
    phone: authProfile?.phone || '',
  });
  const [passwords, setPasswords] = useState({ current: '', next: '' });
  const [saved, setSaved] = useState(false);

  async function handleSave() {
    if (authProfile?.id) {
      await supabase.from('profiles').update({ parent_name: account.name, phone: account.phone }).eq('id', authProfile.id);
    }
    setSaved(true);
    setPasswords({ current: '', next: '' });
    setTimeout(() => setSaved(false), 2500);
  }

  const displayRole = roleLabelOf(role);
  const initials = (account.name || 'Coach').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 520 }}>
      <Display size={22}>Account</Display>
      <Card>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 20 }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--varsity-gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 22, color: 'var(--court-navy)' }}>{initials}</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>{account.name || 'Coach'}</div>
            <div style={{ fontSize: 13, color: 'var(--fg-muted)' }}>{displayRole} · FPYC Season 2025–26</div>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <InputField label="Full name" value={account.name} onChange={e => setAccount(p => ({ ...p, name: e.target.value }))} />
          <InputField label="Email" value={account.email} type="email" disabled />
          <InputField label="Phone" value={account.phone} onChange={e => setAccount(p => ({ ...p, phone: e.target.value }))} type="tel" />
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fg-muted)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>Change password</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <InputField label="Current password" type="password" placeholder="••••••••" value={passwords.current} onChange={e => setPasswords(p => ({ ...p, current: e.target.value }))} />
              <InputField label="New password" type="password" placeholder="••••••••" value={passwords.next} onChange={e => setPasswords(p => ({ ...p, next: e.target.value }))} />
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 20, justifyContent: 'flex-end' }}>
          <Button kind="ghost" onClick={() => setPasswords({ current: '', next: '' })}>Cancel</Button>
          <Button kind="gold" icon={saved ? 'check' : 'save'} onClick={handleSave}>{saved ? 'Saved!' : 'Save changes'}</Button>
        </div>
      </Card>

      <Card>
        <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--foul-red)', marginBottom: 8 }}>Danger zone</div>
        <div style={{ fontSize: 13, color: 'var(--fg-soft)', marginBottom: 14 }}>These actions are permanent and cannot be undone.</div>
        <Button kind="danger" icon="log-out">Sign out of all devices</Button>
      </Card>

      {saved && (
        <div style={{ position: 'fixed', bottom: 28, left: '50%', transform: 'translateX(-50%)', background: 'var(--court-navy)', color: '#fff', padding: '10px 22px', borderRadius: 999, fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, zIndex: 300, boxShadow: 'var(--shadow-3)', whiteSpace: 'nowrap', pointerEvents: 'none' }}>
          <Icon name="check-circle" size={16} color="var(--varsity-gold)" /> Account updated
        </div>
      )}
    </div>
  );
}

function Toggle({ label, on, onToggle, orange }) {
  const activeColor = orange ? 'var(--basketball-orange)' : 'var(--court-navy)';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--fg-muted)' }}>{label}</div>
      <button onClick={onToggle} style={{
        width: 42, height: 24, borderRadius: 999, border: 'none', cursor: 'pointer',
        background: on ? activeColor : 'var(--border)',
        position: 'relative', transition: 'all 200ms',
        flexShrink: 0,
      }}>
        <span style={{
          position: 'absolute', top: 3, left: on ? 21 : 3, width: 18, height: 18,
          borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
          transition: 'left 200ms',
        }} />
      </button>
    </div>
  );
}

function InputField({ label, value, placeholder, type = 'text', onChange, disabled }) {
  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fg-soft)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
      <input type={type} value={value ?? ''} placeholder={placeholder} onChange={onChange} disabled={disabled}
        style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border)', fontFamily: 'var(--font-body)', fontSize: 14, color: disabled ? 'var(--fg-muted)' : 'var(--fg)', outline: 'none', background: disabled ? 'var(--border)' : 'var(--bone)', boxSizing: 'border-box', cursor: disabled ? 'not-allowed' : 'text' }} />
    </div>
  );
}


// ── Fees Tab ──────────────────────────────────────────────────────────────────

function FeesTab() {
  const [feeSettings, setFeeSettings] = useFeeSettings();
  const [players, setPlayers] = usePlayers();
  const [saved, setSaved] = useState(false);
  const [applied, setApplied] = useState(false);

  const programs = feeSettings.programs || DEFAULT_FEE_SETTINGS.programs;

  function updateFee(id, val) {
    setFeeSettings(prev => ({
      ...prev,
      programs: prev.programs.map(p => p.id === id ? { ...p, fee: Math.max(0, parseInt(val) || 0) } : p),
    }));
    setSaved(false);
  }

  function addProgram() {
    setFeeSettings(prev => ({
      ...prev,
      programs: [...prev.programs, { id: 'prog_' + Date.now(), label: 'New Program', fee: 0 }],
    }));
  }

  function updateLabel(id, label) {
    setFeeSettings(prev => ({
      ...prev,
      programs: prev.programs.map(p => p.id === id ? { ...p, label } : p),
    }));
    setSaved(false);
  }

  function removeProgram(id) {
    setFeeSettings(prev => ({ ...prev, programs: prev.programs.filter(p => p.id !== id) }));
  }

  function save() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  function applyToAllPlayers() {
    const feeMap = {};
    programs.forEach(p => { feeMap[p.label.toLowerCase()] = p.fee; });
    setPlayers(prev => prev.map(p => {
      const prog = (p.program || '').toLowerCase();
      const matchedFee = programs.find(fp => fp.label.toLowerCase() === prog || prog.includes(fp.label.toLowerCase()));
      if (matchedFee === undefined) return p;
      if (p.amountOwed !== undefined && p.amountOwed !== 0) return p; // don't overwrite if already set
      return { ...p, amountOwed: matchedFee.fee };
    }));
    setApplied(true);
    setTimeout(() => setApplied(false), 2500);
  }

  function applyToAllPlayersForce() {
    setPlayers(prev => prev.map(p => {
      const matchedFee = programs.find(fp =>
        fp.label.toLowerCase() === (p.program || '').toLowerCase() ||
        (p.program || '').toLowerCase().includes(fp.label.toLowerCase())
      );
      if (!matchedFee) return p;
      return { ...p, amountOwed: matchedFee.fee };
    }));
    setApplied(true);
    setTimeout(() => setApplied(false), 2500);
  }

  const inp = { border: '1px solid var(--border)', borderRadius: 6, padding: '7px 10px', fontFamily: 'var(--font-body)', fontSize: 13, background: '#fff', boxSizing: 'border-box' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 560 }}>
      <Card padding={20}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div>
            <Eyebrow>Program Fees</Eyebrow>
            <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 4 }}>Set the registration fee for each program. Used to auto-populate Amount Owed in Payments.</div>
          </div>
          {saved && <span style={{ fontSize: 12, color: '#22C55E', fontWeight: 700 }}>✓ Saved</span>}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          {programs.map(p => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                style={{ ...inp, flex: 1 }}
                value={p.label}
                onChange={e => updateLabel(p.id, e.target.value)}
                placeholder="Program name"
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <span style={{ fontSize: 13, color: 'var(--fg-muted)', fontWeight: 700 }}>$</span>
                <input
                  style={{ ...inp, width: 90, textAlign: 'right', fontWeight: 700 }}
                  type="number"
                  min={0}
                  value={p.fee}
                  onChange={e => updateFee(p.id, e.target.value)}
                />
              </div>
              <button onClick={() => removeProgram(p.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--fg-muted)', padding: 4, flexShrink: 0 }}>
                <Icon name="x" size={14} />
              </button>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button onClick={addProgram} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--basketball-orange)', fontWeight: 700, fontSize: 13, padding: 0 }}>+ Add program</button>
          <div style={{ flex: 1 }} />
          <Button kind="gold" onClick={save}>Save fees</Button>
        </div>
      </Card>

      <Card padding={20}>
        <Eyebrow style={{ marginBottom: 8 }}>Apply to Payments</Eyebrow>
        <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginBottom: 16 }}>
          Auto-populate the Amount Owed column in Payments based on each player's program. Players who already have an amount set will be skipped unless you force-overwrite.
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button kind="primary" onClick={applyToAllPlayers}>Apply to players with $0 owed</Button>
          <Button kind="quiet" onClick={applyToAllPlayersForce}>Overwrite all</Button>
          {applied && <span style={{ fontSize: 12, color: '#22C55E', fontWeight: 700 }}>✓ Applied</span>}
        </div>
      </Card>

      <DiscountCodesCard />
    </div>
  );
}

// ── Discount Codes Card ───────────────────────────────────────────────────────

function DiscountCodesCard() {
  const [codes, setCodes] = useDiscountCodes();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ code: '', label: '', type: 'fixed', amount: 0, maxUses: '', note: '' });
  const [saved, setSaved] = useState(false);

  const inp = { border: '1px solid var(--border)', borderRadius: 6, padding: '7px 10px', fontFamily: 'var(--font-body)', fontSize: 13, background: '#fff', boxSizing: 'border-box' };

  function addCode() {
    if (!form.code.trim() || !form.label.trim()) return;
    setCodes(prev => [...prev, {
      id: 'dc_' + Date.now(),
      code: form.code.trim().toUpperCase(),
      label: form.label.trim(),
      type: form.type,
      amount: parseFloat(form.amount) || 0,
      maxUses: form.maxUses ? parseInt(form.maxUses) : null,
      usedCount: 0,
      active: true,
      note: form.note.trim(),
    }]);
    setForm({ code: '', label: '', type: 'fixed', amount: 0, maxUses: '', note: '' });
    setAdding(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function toggleActive(id) {
    setCodes(prev => prev.map(c => c.id === id ? { ...c, active: !c.active } : c));
  }

  function deleteCode(id) {
    setCodes(prev => prev.filter(c => c.id !== id));
  }

  function updateAmount(id, val) {
    setCodes(prev => prev.map(c => c.id === id ? { ...c, amount: parseFloat(val) || 0 } : c));
  }

  return (
    <Card padding={20}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <Eyebrow>Discount Codes</Eyebrow>
          <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 4 }}>Applied per player in the Payments view.</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {saved && <span style={{ fontSize: 12, color: '#22C55E', fontWeight: 700 }}>✓ Saved</span>}
          <Button kind="primary" onClick={() => setAdding(a => !a)}>{adding ? 'Cancel' : '+ Add code'}</Button>
        </div>
      </div>

      {adding && (
        <div style={{ background: 'var(--bone)', borderRadius: 8, padding: 14, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Code *</div>
              <input style={{ ...inp, width: '100%', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.08em' }} value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder="SIBLING" />
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Label *</div>
              <input style={{ ...inp, width: '100%' }} value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder="Sibling Discount" />
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Type</div>
              <select style={{ ...inp, width: '100%' }} value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                <option value="fixed">Fixed $ off</option>
                <option value="percent">Percent % off</option>
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {form.type === 'fixed' ? 'Amount ($)' : 'Percent (%)'}
              </div>
              <input style={{ ...inp, width: '100%' }} type="number" min={0} max={form.type === 'percent' ? 100 : undefined} value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Max uses (blank = unlimited)</div>
              <input style={{ ...inp, width: '100%' }} type="number" min={1} value={form.maxUses} onChange={e => setForm(f => ({ ...f, maxUses: e.target.value }))} placeholder="Unlimited" />
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Note</div>
              <input style={{ ...inp, width: '100%' }} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="Optional internal note" />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button kind="gold" onClick={addCode}>Save code</Button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {codes.length === 0 && <div style={{ padding: '20px 0', textAlign: 'center', fontSize: 13, color: 'var(--fg-muted)' }}>No discount codes yet.</div>}
        {codes.map((c, i) => (
          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: i < codes.length - 1 ? '1px solid var(--border)' : 'none', opacity: c.active ? 1 : 0.45 }}>
            <div style={{ background: c.active ? 'var(--court-navy)' : 'var(--bone)', color: c.active ? '#fff' : 'var(--fg-muted)', fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 700, letterSpacing: '0.1em', padding: '4px 10px', borderRadius: 6, flexShrink: 0 }}>{c.code}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{c.label}</div>
              <div style={{ fontSize: 11, color: 'var(--fg-muted)' }}>
                {c.type === 'fixed' ? `$${c.amount} off` : `${c.amount}% off`}
                {c.maxUses ? ` · max ${c.maxUses} uses` : ' · unlimited'} · {c.usedCount} used
                {c.note ? ` · ${c.note}` : ''}
              </div>
            </div>
            <input
              type="number"
              min={0}
              value={c.amount}
              onChange={e => updateAmount(c.id, e.target.value)}
              title={c.type === 'fixed' ? 'Dollar amount off' : 'Percent off'}
              style={{ ...inp, width: 70, textAlign: 'right', fontWeight: 700, flexShrink: 0 }}
            />
            <span style={{ fontSize: 12, color: 'var(--fg-muted)', flexShrink: 0 }}>{c.type === 'fixed' ? '$' : '%'}</span>
            <button onClick={() => toggleActive(c.id)} title={c.active ? 'Deactivate' : 'Activate'} style={{ border: 'none', background: 'none', cursor: 'pointer', color: c.active ? '#22C55E' : 'var(--fg-muted)', padding: 4, flexShrink: 0 }}>
              <Icon name={c.active ? 'toggle-right' : 'toggle-left'} size={20} />
            </button>
            <button onClick={() => deleteCode(c.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--fg-muted)', padding: 4, flexShrink: 0 }}>
              <Icon name="trash-2" size={14} />
            </button>
          </div>
        ))}
      </div>
    </Card>
  );
}
