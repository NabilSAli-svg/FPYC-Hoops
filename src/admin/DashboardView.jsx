import { useState, useEffect, useRef } from 'react';
import { Card, Pill, Button, Icon, Eyebrow, Display, Skeleton } from '../shared/index.js';
import { usePractices, useAnnouncements, useAttendance, useBlackoutDates, nextScheduledGame, recentFinalGames, CLINIC_DIVISION } from '../shared/store.js';
import { useIsMobile } from '../shared/useIsMobile.js';

const MONTH_MAP = { Jan:0, Feb:1, Mar:2, Apr:3, May:4, Jun:5, Jul:6, Aug:7, Sep:8, Oct:9, Nov:10, Dec:11 };

// Mirrors MasterSchedulerView's own date parsing -- a practice's `date` is a
// display string ("Sun, Dec 13"), not an ISO date, and blackout_dates are
// keyed by ISO, so this is what lets the two be compared at all.
function practiceDateIso(p) {
  if (!p.date) return null;
  const m = p.date.match(/\w{3},\s+(\w{3})\s+(\d+)/);
  if (!m) return null;
  const mo = MONTH_MAP[m[1]];
  if (mo == null) return null;
  const now = new Date();
  const year = mo < now.getMonth() - 6 ? now.getFullYear() + 1 : now.getFullYear();
  return `${year}-${String(mo + 1).padStart(2, '0')}-${String(parseInt(m[2])).padStart(2, '0')}`;
}

export default function DashboardView({ team, players, games, onGo }) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 700);
    return () => clearTimeout(t);
  }, []);

  if (loading) return <DashboardSkeleton />;
  return <div className="skel-content"><DashboardContent team={team} players={players} games={games} onGo={onGo} /></div>;
}

function DashboardContent({ team, players, games, onGo }) {
  const [practices]     = usePractices();
  const [announcements] = useAnnouncements();
  const [attendanceRows] = useAttendance();
  const [blackouts]     = useBlackoutDates();

  // Upcoming blackout dates that actually collide with one of this team's
  // own scheduled practices (not just any closure league-wide) -- today
  // through 21 days out, so the banner stays a heads-up, not a changelog.
  const teamPractices = practices.filter(p => p.team === team.name);
  const todayIso = (() => { const d = new Date(); d.setHours(0,0,0,0); return d.toISOString().slice(0,10); })();
  const horizonIso = (() => { const d = new Date(); d.setDate(d.getDate() + 21); d.setHours(0,0,0,0); return d.toISOString().slice(0,10); })();
  const upcomingBlackouts = [];
  teamPractices.forEach(p => {
    const iso = practiceDateIso(p);
    if (!iso || iso < todayIso || iso > horizonIso) return;
    const hit = blackouts.find(b => b.date === iso && (b.scope === 'all' || b.scope === p.gym));
    if (hit) upcomingBlackouts.push({ date: p.date, gym: p.gym, reason: hit.reason, key: `${hit.id}-${p.id}` });
  });
  upcomingBlackouts.sort((a, b) => (practiceDateIso({ date: a.date }) || '').localeCompare(practiceDateIso({ date: b.date }) || ''));
  const attendance = {};
  attendanceRows.forEach(r => {
    (attendance[r.player_id] ??= {})[r.session_id] = r.status;
  });
  const isMobile        = useIsMobile();

  const next   = nextScheduledGame(games);
  const countdown = next?.countdown ?? (() => {
    if (!next?.month || !next?.date) return '—';
    const months = { Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11 };
    const now = new Date();
    let gameDate = new Date(now.getFullYear(), months[next.month], next.date);
    if (gameDate < now && now - gameDate > 1000 * 60 * 60 * 24 * 180) gameDate.setFullYear(gameDate.getFullYear() + 1);
    return Math.max(0, Math.ceil((gameDate - now) / (1000 * 60 * 60 * 24)));
  })();
  const recent = recentFinalGames(games).slice(0, 3);

  // Compute real attendance per practice session
  const activePlayers = players.filter(p => p.status === 'active');
  const recentPractices = [...practices].slice(-4);
  const practiceAttendance = recentPractices.map(p => {
    const present = activePlayers.filter(pl => (attendance[pl.id]?.[p.id] ?? 'none') === 'present').length;
    return { label: (p.date || '').split(', ')[1] || p.date, value: present, id: p.id };
  });
  const avgAtt = practiceAttendance.length
    ? Math.round(practiceAttendance.reduce((s, p) => s + p.value, 0) / practiceAttendance.length)
    : 0;
  const attPct = activePlayers.length ? Math.round((avgAtt / activePlayers.length) * 100) : 0;

  // Live stats
  const finalGames = games.filter(g => g.status === 'final');
  const wins = finalGames.filter(g => g.us > g.them).length;
  const ppg  = finalGames.length ? (finalGames.reduce((s, g) => s + g.us, 0) / finalGames.length).toFixed(1) : '—';

  // Admin announcements (all-families), most recent first
  const leagueAnnouncements = announcements
    .filter(a => a.target === 'All families')
    .slice()
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 3);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Blackout date banner — only fires when a closure actually hits one
          of this team's own scheduled practices, so it stays a real alert
          instead of noise about gyms this team never uses. */}
      {upcomingBlackouts.length > 0 && (
        <Card padding="14px 18px" style={{ background: '#FFF4E5', border: '1px solid var(--basketball-orange)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <Icon name="alert-triangle" size={18} color="var(--basketball-orange)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--fg)' }}>
                {upcomingBlackouts.length === 1 ? 'Upcoming practice affected by a gym closure' : `${upcomingBlackouts.length} upcoming practices affected by gym closures`}
              </div>
              {upcomingBlackouts.map(b => (
                <div key={b.key} style={{ fontSize: 12.5, color: 'var(--fg-soft)' }}>
                  <strong>{b.date}</strong> at {b.gym} — {b.reason || 'gym closed'}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Season quick stats */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: 12 }}>
        {[
          { label: 'Record',        value: `${wins}–${finalGames.length - wins}`, icon: 'bar-chart-2',   color: 'var(--court-navy)'        },
          { label: 'Avg score',     value: ppg,                                   icon: 'trending-up',   color: 'var(--status-win)'        },
          { label: 'Roster',        value: activePlayers.length,                  icon: 'users',         color: 'var(--court-navy)'        },
          { label: 'Avg attendance',value: `${attPct}%`,                          icon: 'check-square',  color: attPct >= 80 ? 'var(--status-win)' : 'var(--basketball-orange)' },
        ].map(s => (
          <Card key={s.label} padding="14px 16px">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <Eyebrow>{s.label}</Eyebrow>
              <Icon name={s.icon} size={14} color={s.color} />
            </div>
            <Display size={28} color={s.color}>{s.value}</Display>
          </Card>
        ))}
      </div>

      {/* Season info card — only relevant to the Fall Skills Clinic teams */}
      {team.division === CLINIC_DIVISION && <SeasonInfoCard isMobile={isMobile} onGo={onGo} />}

    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.6fr 1fr', gap: 20 }}>
      {/* Next game hero */}
      {!next ? (
        <Card padding="32px 26px" style={{ gridColumn: '1 / -1', textAlign: 'center' }}>
          <Icon name="calendar" size={32} color="var(--border)" />
          <div style={{ fontWeight: 700, fontSize: 15, marginTop: 12, color: 'var(--fg)' }}>No upcoming games scheduled</div>
          <div style={{ fontSize: 13, color: 'var(--fg-soft)', marginTop: 4, marginBottom: 16 }}>Add games to the schedule to see the next matchup here.</div>
          <Button kind="gold" icon="plus" onClick={() => onGo('schedule')}>Add a game</Button>
        </Card>
      ) : (
      <Card padding={0} style={{ overflow: 'hidden', gridColumn: '1 / -1' }}>
        <div style={{
          background: 'var(--court-navy)',
          color: '#fff',
          padding: '22px 26px',
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : '1fr auto 1fr',
          gap: isMobile ? 16 : 28,
          alignItems: 'center',
          backgroundImage: 'radial-gradient(circle at 92% 10%, rgba(255,199,44,0.12), transparent 50%), radial-gradient(circle at 8% 90%, rgba(232,119,34,0.10), transparent 55%)',
        }}>
          <div>
            <Eyebrow color="var(--varsity-gold)">Next game · {next.day}</Eyebrow>
            <Display size={40} color="#fff" style={{ marginTop: 6 }}>{next.opponent}</Display>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 10, fontSize: 13, color: 'rgba(255,255,255,0.78)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon name="map-pin" size={14} />{next.location}
              </span>
              <span style={{ width: 3, height: 3, borderRadius: '50%', background: 'rgba(255,255,255,0.4)' }} />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon name="clock" size={14} />{next.time}
              </span>
            </div>
          </div>
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
            padding: '0 24px', borderLeft: '1px solid rgba(255,255,255,0.10)', borderRight: '1px solid rgba(255,255,255,0.10)',
          }}>
            <Eyebrow color="rgba(255,255,255,0.5)">Tip-off in</Eyebrow>
            <Display size={56} color="var(--varsity-gold)">{countdown}</Display>
            <Eyebrow color="rgba(255,255,255,0.5)">days</Eyebrow>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end' }}>
            <Pill kind="gold">Home · {team.division}</Pill>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.78)', textAlign: 'right' }}>
              {next.confirmed} of {players.length} players confirmed
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button kind="gold" icon="clipboard-list" onClick={() => onGo('lineup')}>Set lineup</Button>
              <Button kind="onDark" icon="send" onClick={() => onGo('messages:compose')}>Notify team</Button>
            </div>
          </div>
        </div>
        <div style={{ padding: '14px 26px', display: 'flex', gap: 28, alignItems: 'center', background: 'var(--bone)', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
          {next.note && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="bus" size={16} color="var(--fg-muted)" />
              <span style={{ fontSize: 13 }}>{next.note}</span>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="shirt" size={16} color="var(--fg-muted)" />
            <span style={{ fontSize: 13 }}>Jerseys: <strong>{next.home ? 'Navy (home)' : 'White (away)'}</strong></span>
          </div>
          {next.refs && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="user-check" size={16} color="var(--fg-muted)" />
              <span style={{ fontSize: 13 }}>Refs: <strong>{next.refs}</strong></span>
            </div>
          )}
        </div>
      </Card>
      )}

      {/* Recent results */}
      <Card>
        <SectionHeader title="Recent results" link="See all" onLink={() => onGo('schedule')} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
          {recent.map(g => <ResultRow key={g.id} game={g} />)}
        </div>
      </Card>

      {/* Practice attendance — hidden for game-only leagues like 3v3 Summer Cup */}
      {team?.division !== '3v3 Summer Cup' && <Card>
        <SectionHeader title="Practice attendance" subtitle="Last 4 sessions" />
        <div style={{ display: 'flex', gap: 18, marginTop: 14, alignItems: 'flex-end' }}>
          {practiceAttendance.length > 0 ? practiceAttendance.map((b, i) => (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <Display size={28}>{b.value}</Display>
              <div style={{ width: '100%', height: 6, background: 'var(--border)', borderRadius: 999, overflow: 'hidden' }}>
                <div style={{ width: `${activePlayers.length ? (b.value / activePlayers.length) * 100 : 0}%`, height: '100%', background: 'var(--varsity-gold)', transition: 'width 600ms' }} />
              </div>
              <div style={{ fontSize: 11, color: 'var(--fg-muted)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{b.label}</div>
            </div>
          )) : (
            <div style={{ fontSize: 13, color: 'var(--fg-muted)', fontStyle: 'italic' }}>No practices logged yet</div>
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: 13, color: 'var(--fg-soft)' }}>Avg {attPct}% · {activePlayers.length} active players</span>
          <Button kind="ghost" size="sm" icon="plus" onClick={() => onGo('schedule:practices')}>Log practice</Button>
        </div>
      </Card>}

      {/* League announcements */}
      <Card style={{ gridColumn: '1 / -1' }}>
        <SectionHeader title="Admin announcements" link={`${announcements.length} posted`} onLink={() => onGo?.('announcements')} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0, marginTop: 8 }}>
          {leagueAnnouncements.length > 0 ? leagueAnnouncements.map(a => (
            <Announce
              key={a.id}
              from="Admin" time={a.date}
              title={a.title} body={a.body}
              warn={a.type === 'urgent'} pinned={a.pinned}
              type={a.type}
            />
          )) : (
            <div style={{ padding: '16px 0', fontSize: 13, color: 'var(--fg-muted)', fontStyle: 'italic' }}>
              No admin announcements yet.
            </div>
          )}
        </div>
      </Card>
    </div>
    </div>
  );
}

// ── Season Info Card ──────────────────────────────────────────────────────────

const CLINIC_SCHEDULE = [
  {
    day: 'Skills Clinic · Mon through Sep 21, then Tue', icon: 'calendar',
    divisions: [
      { name: 'Beginner',     time: '6:00–7:00 PM', dates: 'Sep 14, 21 · Sep 29 · Oct 6, 20, 27' },
      { name: 'Intermediate', time: '7:00–8:00 PM', dates: 'Sep 14, 21 · Sep 29 · Oct 6, 20, 27' },
      { name: 'Advanced',     time: '8:00–9:00 PM', dates: 'Sep 14, 21 · Sep 29 · Oct 6, 20, 27' },
    ],
  },
  {
    day: 'Gym Availability · Mon–Fri', icon: 'map-pin',
    divisions: [
      { name: 'Providence ES · Daniels Run ES', time: '6:00–9:00 PM', dates: 'Sep 8 – Nov 24' },
      { name: 'Johnson MS #1 & #2',             time: '6:00–9:00 PM', dates: 'Mon, Tue, Thu, Fri only' },
    ],
  },
];

const FALL_NOTES = [
  { week: '!', name: 'Wednesdays at Johnson MS', desc: 'Held for volleyball Sep 16 – Nov 18. Basketball uses Providence ES and Daniels Run ES those nights.' },
  { week: '1', name: 'Clinic starts Mon, Sep 14', desc: 'Providence ES. Three levels back-to-back, 6–9 PM.' },
  { week: '2', name: 'Sep 21 moves to Daniels Run ES', desc: 'No Providence permit that Monday — all three levels relocate for the week.' },
  { week: '3', name: 'Moves to Tuesdays from Sep 29', desc: 'Monday had no fully-open Providence ES slot going forward — Tuesday did.' },
  { week: '—', name: 'No clinic Oct 12/13', desc: 'Columbus Day week. Season resumes Tue, Oct 20.' },
  { week: '6', name: 'Clinic ends Tue, Oct 27', desc: 'Six sessions total.' },
  { week: '×', name: 'Facility closures', desc: 'Labor Day (Sep 7), Fall Festival (Oct 10), Thanksgiving (Nov 26–27).' },
];

function SeasonInfoCard({ isMobile, onGo }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab]   = useState('schedule');

  return (
    <Card padding={0} style={{ overflow: 'hidden' }}>
      {/* Header / toggle */}
      <button onClick={() => setOpen(o => !o)} style={{
        width: '100%', background: 'var(--court-navy)', border: 'none', cursor: 'pointer',
        padding: '13px 20px', display: 'flex', alignItems: 'center', gap: 10,
        backgroundImage: 'radial-gradient(circle at 95% 50%, rgba(255,199,44,0.14), transparent 50%)',
      }}>
        <Icon name="sun" size={16} color="var(--varsity-gold)" />
        <span style={{ fontFamily: 'var(--font-body)', fontWeight: 800, fontSize: 13, color: '#fff', flex: 1, textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
          Fall 2026 — Season Guide
        </span>
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', fontWeight: 600, marginRight: 6 }}>
          Clinic @ Providence ES
        </span>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(255,255,255,0.6)" />
      </button>

      {open && (
        <div style={{ padding: '16px 20px 20px' }}>
          {/* Sub-tabs */}
          <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)', marginBottom: 16 }}>
            {[{ id: 'schedule', label: 'Schedule & Gyms' }, { id: 'events', label: 'Key Dates' }, { id: 'fall', label: 'Winter Season' }].map(t => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{
                padding: '7px 16px', border: 'none', background: 'transparent', cursor: 'pointer',
                borderBottom: `2px solid ${tab === t.id ? 'var(--basketball-orange)' : 'transparent'}`,
                color: tab === t.id ? 'var(--court-navy)' : 'var(--fg-muted)',
                fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 13, marginBottom: -1,
              }}>{t.label}</button>
            ))}
          </div>

          {tab === 'schedule' && (
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 16 }}>
              {CLINIC_SCHEDULE.map(block => (
                <div key={block.day}>
                  <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: 'var(--basketball-orange)', marginBottom: 8 }}>
                    {block.day}
                  </div>
                  {block.divisions.map(d => (
                    <div key={d.name} style={{ padding: '10px 12px', marginBottom: 8, background: 'var(--bone)', borderRadius: 8, border: '1px solid var(--border)' }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--court-navy)' }}>{d.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 3, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="clock" size={12} />{d.time}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="calendar" size={12} />{d.dates}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
              <div style={{ gridColumn: isMobile ? '1' : '1 / -1', fontSize: 12, color: 'var(--fg-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon name="info" size={13} />
                Players should arrive 10–15 minutes before their scheduled start time.
              </div>
            </div>
          )}

          {tab === 'events' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {FALL_NOTES.map((e, i) => (
                <div key={e.week} style={{ display: 'flex', gap: 14, padding: '10px 0', borderBottom: i < FALL_NOTES.length - 1 ? '1px solid var(--border)' : 'none', alignItems: 'flex-start' }}>
                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--court-navy)', color: '#fff', fontWeight: 800, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
                    {e.week}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--court-navy)' }}>{e.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>{e.desc}</div>
                  </div>
                </div>
              ))}
              <div style={{ marginTop: 10, fontSize: 12, color: 'var(--fg-muted)', fontStyle: 'italic' }}>
                Gym assignments may change — families are notified through the portal.
              </div>
            </div>
          )}

          {tab === 'fall' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ padding: '14px 16px', background: 'rgba(200,16,46,0.05)', border: '1px solid rgba(200,16,46,0.2)', borderRadius: 10 }}>
                <div style={{ fontWeight: 800, fontSize: 14, color: '#C8102E', marginBottom: 6 }}>Winter 2026–27 — Divisions Set</div>
                <div style={{ fontSize: 13, color: 'var(--fg)', lineHeight: 1.6, marginBottom: 10 }}>
                  <strong>Rec:</strong> K-3 3v3, 3/4 Boys &amp; Girls, 5/6 Boys &amp; Girls, 7/8 Boys &amp; Girls, HS Boys &amp; Girls.<br />
                  <strong>Select:</strong> 5th–8th Boys and Girls.
                </div>
                <div style={{ fontSize: 12, color: 'var(--fg-muted)', lineHeight: 1.6 }}>
                  K-3 forms teams by skill and age — no draft. Winter gym permit is not yet loaded;
                  the Fall permit runs through Nov 24.
                </div>
              </div>
              <Button kind="ghost" size="sm" icon="megaphone" onClick={() => onGo?.('announcements')}>View announcements</Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function SectionHeader({ title, subtitle, link, onLink }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, marginBottom: 4 }}>
      <div>
        <Display size={22}>{title}</Display>
        {subtitle && <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 4 }}>{subtitle}</div>}
      </div>
      {link && (
        <button onClick={onLink} style={{
          background: 'transparent', border: 'none', cursor: 'pointer',
          fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 12, letterSpacing: '0.08em',
          textTransform: 'uppercase', color: 'var(--court-navy)', display: 'inline-flex', alignItems: 'center', gap: 4,
        }}>{link} <Icon name="arrow-right" size={14} /></button>
      )}
    </div>
  );
}

function ResultRow({ game }) {
  const win = game.us > game.them;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 12px', background: 'var(--bone)', border: '1px solid var(--border)', borderRadius: 8 }}>
      <Pill kind={win ? 'win' : 'loss'}>{win ? 'W' : 'L'}</Pill>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>{game.opponent.includes(' vs ') ? game.opponent : `vs. ${game.opponent}`}</div>
        <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>{game.day} · {game.location}</div>
      </div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: win ? 'var(--court-navy)' : 'var(--fg-muted)' }}>
        {game.us}<span style={{ color: 'var(--fg-muted)', margin: '0 6px' }}>–</span>{game.them}
      </div>
    </div>
  );
}

function Announce({ from, time, title, body, warn, pinned, type }) {
  const kindLabel = type === 'urgent' ? 'Urgent' : type === 'info' ? 'Info' : 'Notice';
  return (
    <div style={{ padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
        {warn ? <Pill kind="warn">{kindLabel}</Pill> : <Pill kind="neutral">{kindLabel}</Pill>}
        {pinned && <Pill kind="navy">Pinned</Pill>}
        <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{from} · {time}</span>
      </div>
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 2 }}>{title}</div>
      <div style={{ fontSize: 13, color: 'var(--fg-soft)', lineHeight: 1.5 }}>{body}</div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 20 }}>
      {/* Hero card skeleton */}
      <Card padding={0} style={{ overflow: 'hidden', gridColumn: '1 / -1' }}>
        <div style={{
          background: 'var(--court-navy)',
          padding: '22px 26px',
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          gap: 28,
          alignItems: 'center',
        }}>
          {/* Left col */}
          <div>
            <Skeleton dark width={80} height={11} />
            <Skeleton dark width={240} height={38} style={{ marginTop: 8 }} />
            <div style={{ display: 'flex', gap: 12, marginTop: 10 }}>
              <Skeleton dark width={130} height={13} />
              <Skeleton dark width={130} height={13} />
            </div>
          </div>
          {/* Center col */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '0 24px', borderLeft: '1px solid rgba(255,255,255,0.10)', borderRight: '1px solid rgba(255,255,255,0.10)' }}>
            <Skeleton dark width={80} height={11} />
            <Skeleton dark width={56} height={56} />
            <Skeleton dark width={40} height={11} />
          </div>
          {/* Right col */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end' }}>
            <Skeleton dark width={120} height={26} style={{ borderRadius: 999 }} />
            <Skeleton dark width={170} height={13} />
            <div style={{ display: 'flex', gap: 8 }}>
              <Skeleton dark width={120} height={36} style={{ borderRadius: 8 }} />
              <Skeleton dark width={120} height={36} style={{ borderRadius: 8 }} />
            </div>
          </div>
        </div>
        {/* Bottom strip */}
        <div style={{ padding: '14px 26px', display: 'flex', gap: 28, alignItems: 'center', background: 'var(--bone)', borderTop: '1px solid var(--border)' }}>
          <Skeleton width={150} height={13} />
          <Skeleton width={150} height={13} />
          <Skeleton width={150} height={13} />
        </div>
      </Card>

      {/* Recent results card skeleton */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Skeleton width={120} height={16} />
          <Skeleton width={60} height={13} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[0, 1, 2].map(i => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 12px', background: 'var(--bone)', border: '1px solid var(--border)', borderRadius: 8 }}>
              <Skeleton width={32} height={32} style={{ borderRadius: 6, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <Skeleton width="100%" height={14} />
              </div>
              <Skeleton width={50} height={22} style={{ borderRadius: 999 }} />
            </div>
          ))}
        </div>
      </Card>

      {/* Practice attendance card skeleton */}
      <Card>
        <Skeleton width={160} height={16} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Skeleton width={26} height={26} style={{ borderRadius: '50%', flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <Skeleton height={14} />
              </div>
              <div style={{ display: 'flex', gap: 3 }}>
                {[0, 1, 2, 3, 4, 5].map(j => (
                  <Skeleton key={j} width={18} height={18} style={{ borderRadius: 3 }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
