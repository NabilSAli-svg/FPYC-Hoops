import { useState, useEffect, useMemo } from 'react';
import { useGames, usePlayers, usePractices, TEAM_INFO, SPORTS, activeTeamNamesFrom, useCustomTeams, mergeTeamsInfo } from '../shared/store.js';
import { canUseConsole, canView, canManageOps, visibleTeams, roleLabel, signupTabs } from '../shared/roles.js';
import { supabase } from '../shared/supabase.js';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import { useIsMobile } from '../shared/useIsMobile.js';
import DashboardView from './DashboardView.jsx';
import RosterView from './RosterView.jsx';
import ScheduleView from './ScheduleView.jsx';
import LineupView from './LineupView.jsx';
import AttendanceView from './AttendanceView.jsx';
import MessagesView from './MessagesView.jsx';
import EvaluationsView from './EvaluationsView.jsx';
import DraftBoardView from './DraftBoardView.jsx';
import SeasonView from './SeasonView.jsx';
import SettingsView from './SettingsView.jsx';
import StatsView from './StatsView.jsx';
import AnnouncementsView from './AnnouncementsView.jsx';
import PlayoffsView from './PlayoffsView.jsx';
import StaffView from './StaffView.jsx';
import MasterSchedulerView from './MasterSchedulerView.jsx';
import BudgetView from './BudgetView.jsx';
import InventoryView from './InventoryView.jsx';
import PaymentsView from './PaymentsView.jsx';
import OfficialsView from './OfficialsView.jsx';
import SignupsView from './SignupsView.jsx';
import { Button, Icon } from '../shared/index.js';
import ErrorBoundary from '../shared/ErrorBoundary.jsx';

// The team selector only makes sense on per-team pages — Dashboard through
// Stats in the sidebar. League-wide views (Scheduler, Budget, Settings, etc.)
// aren't scoped to a single team.
const TEAM_SCOPED_VIEWS = new Set([
  'dashboard', 'roster', 'schedule', 'lineup', 'attendance', 'messages', 'announcements', 'evaluations', 'stats',
]);

export default function AdminApp() {
  const isMobile = useIsMobile();
  const [authReady, setAuthReady] = useState(false);
  const [role, setRole] = useState(null); // see shared/roles.js
  const [coachTeam, setCoachTeam] = useState(null);
  const [coachPod, setCoachPod] = useState(null);
  const [profile, setProfile] = useState(null);
  const [scopes, setScopes] = useState([]);

  // Loads role/profile/scopes for a signed-in user -- shared by the mount
  // effect below and AdminLogin's onSuccess, since a fresh sign-in inside
  // an already-mounted AdminApp never re-runs a `[]`-dep effect. Without
  // this, logging in (as opposed to reloading into an existing session)
  // left scopes stuck at [] until the next full page reload.
  async function loadRoleAndScopes(userId) {
    // Fetched separately from the full profile row below -- a column or
    // RLS error on that wider select must never block role/scopes from
    // loading, since those are what let a non-coach role in at all.
    const { data: rows, error: profileErr } = await supabase
      .from('profiles').select('id, role, team, pod, first_name, parent_name, email, phone').eq('id', userId);
    if (profileErr) console.error('[supabase] fetch profile:', profileErr.message);
    const profile = rows?.[0] || null;

    if (profile && canUseConsole(profile.role)) {
      setRole(profile.role);
      setProfile(profile);
      const { data: scopeRows, error: scopeErr } = await supabase.from('user_scopes').select('scope_type, scope_value').eq('user_id', userId);
      if (scopeErr) console.error('[supabase] fetch user_scopes:', scopeErr.message);
      setScopes(scopeRows || []);
      if (profile.role === 'coach' && profile.team) setCoachTeam(profile.team);
      if (profile.role === 'coach' && profile.pod) setCoachPod(profile.pod);
    }
    return profile;
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) { setAuthReady(true); return; }
      await loadRoleAndScopes(session.user.id);
      setAuthReady(true);
    });
  }, []);

  const [view, setView] = useState('dashboard');
  const [scheduleInitialTab, setScheduleInitialTab] = useState('games');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openNewGame, setOpenNewGame] = useState(false);
  const [messagesAutoCompose, setMessagesAutoCompose] = useState(false);
  const [sport, setSport] = useState('basketball');
  const [selectedTeamName, setSelectedTeamName] = useState(TEAM_INFO.name);
  const [podFilter, setPodFilter] = useState('');
  const [players, setPlayers] = usePlayers();
  const [games, setGames] = useGames();
  const [practices] = usePractices();
  const [customTeams, setCustomTeams] = useCustomTeams();
  const teamsInfo = useMemo(() => mergeTeamsInfo(customTeams), [customTeams]);

  // Coaches are locked to their own team — sync sport/team selection once known.
  useEffect(() => {
    if (role !== 'coach' || !coachTeam) return;
    const ti = teamsInfo[coachTeam];
    if (ti?.sport && ti.sport !== sport) setSport(ti.sport);
    if (selectedTeamName !== coachTeam) setSelectedTeamName(coachTeam);
  }, [role, coachTeam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pod filter only means anything on K-3 3v3 -- clear it on any other
  // team so it doesn't silently carry over and hide players later.
  useEffect(() => {
    if (selectedTeamName !== 'K-3 3v3' && podFilter) setPodFilter('');
  }, [selectedTeamName]); // eslint-disable-line react-hooks/exhaustive-deps

  const sportTeams = useMemo(() => activeTeamNamesFrom(teamsInfo, sport), [teamsInfo, sport]);
  const ALL_TEAM_NAMES = useMemo(
    () => (role ? visibleTeams(role, teamsInfo, scopes, sportTeams) : []),
    [role, teamsInfo, scopes, sportTeams]
  );

  // selectedTeamName starts out hardcoded to TEAM_INFO.name ('5/6 Boys') --
  // correct for anyone else, so a scoped role (League Director, Select
  // Director, etc.) doesn't land on a team they can't actually see just
  // because it happened to match the app's default. Coaches are already
  // handled above; admins keep the default since they can see everything.
  useEffect(() => {
    if (!role || role === 'admin' || role === 'coach') return;
    if (ALL_TEAM_NAMES.length > 0 && !ALL_TEAM_NAMES.includes(selectedTeamName)) {
      setSelectedTeamName(ALL_TEAM_NAMES[0]);
    }
    // ALL_TEAM_NAMES is a fresh array every render, so this still runs on
    // every render -- it's a cheap no-op once selectedTeamName is valid.
  }, [role, ALL_TEAM_NAMES, selectedTeamName]);
  // Admin's unrestricted -- they get the "All divisions" option in Draft Board.
  // Everyone else is limited to the draftable teams they can actually see,
  // so a League Director can't pull players from outside their own age group.
  const draftableDivisions = role === 'admin'
    ? undefined
    : ALL_TEAM_NAMES.filter(name => !teamsInfo[name]?.noDraft);

  function handleSportChange(newSport) {
    if (role === 'coach') return;
    setSport(newSport);
    setSelectedTeamName(activeTeamNamesFrom(teamsInfo, newSport)[0] || '');
  }

  // A K-3 3v3 coach assigned a specific pod is locked to that pod -- every
  // other coach/team is unaffected since `pod` is only ever set on K-3 3v3
  // players and K-3 3v3 coaches. Anyone else (admin, league director, etc.)
  // can instead browse pod-by-pod via the podFilter dropdown below, which
  // defaults to showing every pod.
  const isPodLockedCoach = role === 'coach' && !!coachPod;
  const activePodFilter = isPodLockedCoach ? coachPod : podFilter;
  const teamPlayers = players.filter(p => p.team === selectedTeamName
    && (selectedTeamName !== 'K-3 3v3' || !activePodFilter || p.pod === activePodFilter));
  const teamGames   = games.filter(g => !g.team || g.team === selectedTeamName);
  const teamPractices = practices.filter(p => p.team === selectedTeamName);
  const activeTeam  = teamsInfo[selectedTeamName] || teamsInfo[TEAM_INFO.name];

  const saveScore = (id, result) =>
    setGames(gs => gs.map(g => g.id === id ? { ...g, ...result, status: 'final' } : g));

  const updateGame = (id, update) =>
    setGames(gs => gs.map(g => g.id === id ? { ...g, ...update } : g));

  const addGame = (game) => setGames(gs => [...gs, game]);

  function handleGo(target) {
    if (target === 'schedule:practices') {
      setScheduleInitialTab('practices');
      setView('schedule');
    } else if (target === 'messages:compose') {
      setMessagesAutoCompose(true);
      setView('messages');
    } else {
      setView(target);
    }
  }

  const TEAM = { name: activeTeam.name, division: activeTeam.division, number: teamPlayers.length };

  const titleMap = {
    dashboard:   { title: activeTeam.name,      breadcrumb: `${activeTeam.division} · Season 2025–26` },
    roster:      { title: 'Roster',             breadcrumb: `${activeTeam.name} · ${activeTeam.division}` },
    schedule:    { title: 'Schedule',           breadcrumb: `${activeTeam.name} · ${activeTeam.division}` },
    lineup:      { title: 'Lineup Builder',     breadcrumb: 'Sat, Dec 7 · vs. Vienna Storm' },
    attendance:  { title: 'Attendance',         breadcrumb: `${activeTeam.name} · Season 2025–26` },
    messages:      { title: 'Messages',       breadcrumb: '3 unread' },
    announcements: { title: 'Announcements', breadcrumb: 'Families see these in real time' },
    evaluations:   { title: 'Evaluations',   breadcrumb: `${activeTeam.name} · ${activeTeam.division}` },
    staff:       { title: 'Staff & Volunteers', breadcrumb: 'Coaches, board members & volunteers · all leagues' },
    playoffs:    { title: 'Playoffs',            breadcrumb: 'Manage brackets · Enter scores' },
    draftboard:  { title: 'Draft Board',        breadcrumb: `${activeTeam.division} · Season 2025–26` },
    season:      { title: 'Season',             breadcrumb: `${activeTeam.division} · Season 2025–26` },
    stats:       { title: 'Player Stats',       breadcrumb: `${activeTeam.name} · Season 2025–26` },
    scheduler:   { title: 'Master Scheduler', breadcrumb: 'Gym permits · School closings · League calendar' },
    budget:      { title: 'Budget',           breadcrumb: '2026–27 · Revenue & expenses · Actual spend tracking' },
    inventory:   { title: 'Inventory',        breadcrumb: 'Jerseys · Basketballs · Equipment · Check-out tracking' },
    payments:    { title: 'Payments',          breadcrumb: 'Player payment tracking · Collect & reconcile fees' },
    officials:   { title: 'Officials',         breadcrumb: 'Referee roster · Game assignments · Training' },
    signups:     { title: 'Sign-ups',          breadcrumb: 'Referee & volunteer applications from the website' },
    settings:    { title: 'Settings',           breadcrumb: `${(SPORTS.find(s => s.id === sport) || SPORTS[0]).tagline} · ${roleLabel(role)} console` },
  };
  const t = titleMap[view] || titleMap.dashboard;

  const topAction = view === 'dashboard'
    ? <Button kind="gold" icon="edit-3" onClick={() => handleGo('messages:compose')}>Quick note</Button>
    : view === 'schedule'
      ? <Button kind="gold" icon="calendar-plus" onClick={() => setOpenNewGame(true)}>New game</Button>
      : view === 'lineup'
        ? <Button kind="primary" icon="save">Save lineup</Button>
        : view === 'announcements'
          ? null
          : view === 'messages'
          ? <Button kind="gold" icon="edit-3" onClick={() => setMessagesAutoCompose(true)}>Compose</Button>
          : view === 'draftboard'
              ? <Button kind="gold" icon="save">Finalize teams</Button>
              : null;

  if (!authReady) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bone)' }}>
      <div style={{ fontSize: 14, color: 'var(--fg-muted)' }}>Loading…</div>
    </div>
  );

  if (!role) return <AdminLogin onSuccess={loadRoleAndScopes} />;

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bone)' }}>
      <Sidebar
        active={view}
        onNav={v => { setView(v); setScheduleInitialTab('games'); if (isMobile) setSidebarOpen(false); }}
        team={TEAM}
        sport={sport}
        onSportChange={handleSportChange}
        isMobile={isMobile}
        sidebarOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        role={role}
        profile={profile}
      />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <TopBar title={t.title} breadcrumb={t.breadcrumb} action={topAction} onMenuToggle={() => setSidebarOpen(o => !o)} />
        {/* Team selector strip — only on per-team pages */}
        {TEAM_SCOPED_VIEWS.has(view) && (
        <div style={{ borderBottom: '1px solid var(--border)', background: '#fff', padding: '10px 28px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', flexShrink: 0 }}>Team</span>

          <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
            <span style={{
              width: 10, height: 10, borderRadius: '50%', flexShrink: 0,
              background: activeTeam.color, marginRight: 8, pointerEvents: 'none',
            }} />
            <select
              value={selectedTeamName}
              onChange={e => setSelectedTeamName(e.target.value)}
              disabled={role === 'coach' && ALL_TEAM_NAMES.length <= 1}
              style={{
                appearance: 'none', WebkitAppearance: 'none',
                padding: '6px 30px 6px 4px', borderRadius: 8, border: '1.5px solid var(--border)',
                background: 'transparent', color: 'var(--fg)',
                fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 13,
                cursor: ALL_TEAM_NAMES.length > 1 ? 'pointer' : 'default',
                maxWidth: 260,
              }}
            >
              {Object.entries(
                ALL_TEAM_NAMES.reduce((acc, name) => {
                  const div = teamsInfo[name]?.division || 'Other';
                  (acc[div] ??= []).push(name);
                  return acc;
                }, {})
              ).map(([division, names]) => (
                <optgroup key={division} label={division}>
                  {names.map(name => <option key={name} value={name}>{name}</option>)}
                </optgroup>
              ))}
            </select>
            <Icon name="chevron-down" size={14} color="var(--fg-muted)" style={{ position: 'absolute', right: 8, pointerEvents: 'none' }} />
          </div>

          <span style={{ fontSize: 12, color: 'var(--fg-muted)', flexShrink: 0 }}>{activeTeam.division}</span>

          {selectedTeamName === 'K-3 3v3' && !isPodLockedCoach && (
            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <select
                value={podFilter}
                onChange={e => setPodFilter(e.target.value)}
                style={{
                  appearance: 'none', WebkitAppearance: 'none',
                  padding: '6px 26px 6px 10px', borderRadius: 8, border: '1.5px solid var(--border)',
                  background: 'transparent', color: 'var(--fg)',
                  fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 13, cursor: 'pointer',
                }}
              >
                <option value="">All pods</option>
                {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(p => <option key={p} value={p}>Pod {p}</option>)}
              </select>
              <Icon name="chevron-down" size={14} color="var(--fg-muted)" style={{ position: 'absolute', right: 8, pointerEvents: 'none' }} />
            </div>
          )}

          {isPodLockedCoach && (
            <span style={{ fontSize: 12, color: 'var(--fg-muted)', flexShrink: 0 }}>Pod {coachPod}</span>
          )}

          {role === 'admin' && (
            <span style={{ marginLeft: 'auto', flexShrink: 0, fontSize: 10, fontWeight: 800, padding: '3px 10px', borderRadius: 999, background: 'var(--varsity-gold)', color: 'var(--court-navy)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Admin
            </span>
          )}
        </div>
        )}
        <div style={{ padding: '24px 28px 64px', flex: 1 }}>
          <ErrorBoundary resetKey={view + selectedTeamName}>
          {view === 'dashboard'   && <DashboardView team={TEAM} players={teamPlayers} games={teamGames} onGo={handleGo} />}
          {view === 'roster'      && <RosterView team={TEAM} players={teamPlayers} setPlayers={setPlayers} sport={sport} teamsInfo={teamsInfo} allowedTeams={role === 'admin' ? null : ALL_TEAM_NAMES} />}
          {view === 'schedule'    && <ScheduleView games={teamGames} onScoreSave={saveScore} onGameUpdate={updateGame} onGameAdd={addGame} onGo={handleGo} initialTab={scheduleInitialTab} openNewGame={openNewGame} onNewGameClose={() => setOpenNewGame(false)} sport={sport} team={selectedTeamName} />}
          {view === 'lineup'      && <LineupView players={teamPlayers.filter(p => p.status === 'active')} games={teamGames} sport={sport} />}
          {view === 'attendance'  && <AttendanceView players={teamPlayers} games={teamGames} practices={teamPractices} />}
          {view === 'messages'       && <MessagesView autoCompose={messagesAutoCompose} onAutoComposeUsed={() => setMessagesAutoCompose(false)} teamName={selectedTeamName} allowedTeams={role === 'admin' ? null : ALL_TEAM_NAMES} />}
          {view === 'announcements'  && <AnnouncementsView players={players} />}
          {view === 'evaluations' && <EvaluationsView players={teamPlayers.filter(p => p.status !== 'inactive')} sport={sport} />}
          {view === 'staff'       && <StaffView role={role} allowedTeams={role === 'admin' ? null : ALL_TEAM_NAMES} />}
          {view === 'playoffs'    && <PlayoffsView />}
          {view === 'draftboard'  && <DraftBoardView sport={sport} allowedDivisions={draftableDivisions} customTeams={customTeams} />}
          {view === 'stats'       && <StatsView teamFilter={selectedTeamName} sport={sport} />}
          {view === 'season'      && <SeasonView games={teamGames} team={activeTeam.name} division={activeTeam.division} sport={sport} />}
          {view === 'scheduler'   && <MasterSchedulerView role={role} coachTeam={coachTeam} />}
          {view === 'budget'      && canManageOps(role) && <BudgetView />}
          {view === 'inventory'   && canManageOps(role) && <InventoryView />}
          {view === 'payments'    && canManageOps(role) && <PaymentsView players={players} setPlayers={setPlayers} />}
          {view === 'officials'   && canView(role, 'officials') && <OfficialsView />}
          {view === 'signups'     && canView(role, 'signups')   && <SignupsView tabs={signupTabs(role)} />}
          {view === 'settings'    && <SettingsView profile={profile} role={role} scopes={scopes} teamsInfo={teamsInfo} customTeams={customTeams} setCustomTeams={setCustomTeams} allowedTeams={role === 'admin' ? null : ALL_TEAM_NAMES} />}
          </ErrorBoundary>
        </div>
      </div>
    </div>
  );
}

function AdminLogin({ onSuccess }) {
  const [mode, setMode]         = useState('signin'); // 'signin' | 'signup' | 'reset'
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [info, setInfo]         = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true); setError(''); setInfo('');

    if (mode === 'reset') {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      setLoading(false);
      if (resetErr) { setError(resetErr.message); return; }
      setInfo('Password reset email sent — check your inbox.');
      setMode('signin');
      return;
    }

    if (mode === 'signup') {
      const { error: signUpErr } = await supabase.auth.signUp({ email: email.trim(), password });
      setLoading(false);
      if (signUpErr) { setError(signUpErr.message); return; }
      setInfo('Account created. Ask an admin to grant you a role, then sign in below.');
      setMode('signin');
      return;
    }

    const { error: authErr } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (authErr) { setLoading(false); setError(authErr.message); return; }

    const { data: { user } } = await supabase.auth.getUser();
    const profile = await onSuccess(user.id);
    setLoading(false);
    if (!(profile && canUseConsole(profile.role))) {
      setError('Your account does not have console access. Contact an admin.');
      await supabase.auth.signOut();
    }
  }

  const inp = { width: '100%', boxSizing: 'border-box', padding: '10px 14px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 14, fontFamily: 'var(--font-body)', outline: 'none', marginTop: 6 };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--court-navy)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: 'var(--font-body)' }}>
      <div style={{ width: '100%', maxWidth: 380 }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <img src="/assets/logo-fpyc-basketball-v3.png" alt="FPYC" style={{ height: 64, objectFit: 'contain', marginBottom: 12 }} />
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, color: '#fff', textTransform: 'uppercase' }}>Admin Console</div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>Staff access only</div>
        </div>
        <div style={{ background: '#fff', borderRadius: 16, padding: '28px 24px', boxShadow: '0 20px 60px rgba(0,0,0,0.35)' }}>
          {error && (
            <div style={{ background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.25)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: '#DC2626' }}>{error}</div>
          )}
          {info && (
            <div style={{ background: 'rgba(31,138,91,0.08)', border: '1px solid rgba(31,138,91,0.25)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: '#1F8A5B' }}>{info}</div>
          )}
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: '#374151' }}>Email</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="coach@fpyc.org" style={inp} /></div>
            {mode !== 'reset' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: '#374151' }}>Password</label>
                  {mode === 'signin' && (
                    <button type="button" onClick={() => { setMode('reset'); setError(''); setInfo(''); }} style={{ border: 'none', background: 'none', color: 'var(--court-navy)', fontWeight: 600, cursor: 'pointer', padding: 0, fontSize: 11.5 }}>
                      Forgot password?
                    </button>
                  )}
                </div>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" style={inp} />
              </div>
            )}
            <button type="submit" disabled={loading} style={{ padding: '12px', borderRadius: 10, border: 'none', background: loading ? '#9CA3AF' : 'var(--court-navy)', color: '#fff', fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 15, cursor: loading ? 'not-allowed' : 'pointer', marginTop: 4 }}>
              {loading
                ? (mode === 'signup' ? 'Creating account…' : mode === 'reset' ? 'Sending…' : 'Signing in…')
                : (mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in')}
            </button>
          </form>
          <div style={{ textAlign: 'center', marginTop: 16, fontSize: 13 }}>
            {mode === 'signin' && (
              <span style={{ color: '#6B7280' }}>New admin? <button type="button" onClick={() => { setMode('signup'); setError(''); setInfo(''); }} style={{ border: 'none', background: 'none', color: 'var(--court-navy)', fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 13 }}>Create an account</button></span>
            )}
            {mode === 'signup' && (
              <span style={{ color: '#6B7280' }}>Already have an account? <button type="button" onClick={() => { setMode('signin'); setError(''); setInfo(''); }} style={{ border: 'none', background: 'none', color: 'var(--court-navy)', fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 13 }}>Sign in</button></span>
            )}
            {mode === 'reset' && (
              <button type="button" onClick={() => { setMode('signin'); setError(''); setInfo(''); }} style={{ border: 'none', background: 'none', color: 'var(--court-navy)', fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 13 }}>← Back to sign in</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
