import { useState, useMemo } from 'react';
import { Card, Button, Icon, Display } from '../shared/index.js';
import { useGames, usePractices, useGymPermits, useBlackoutDates, useCustomTeams, mergeTeamsInfo, ACTIVE_SPORTS } from '../shared/store.js';
import { csvDownload } from '../shared/csvDownload.js';
import { printMasterSchedule } from '../shared/printSheet.js';
import { useIsMobile } from '../shared/useIsMobile.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const SEASONS = [
  { id: 'fall',   label: 'Fall',   range: 'Aug – Nov', months: [7,8,9,10],  color: '#C8102E',                  jumpMonth: 8  },
  { id: 'winter', label: 'Winter', range: 'Dec – Mar', months: [11,0,1,2],  color: 'var(--court-navy)',         jumpMonth: 11 },
  { id: 'spring', label: 'Spring', range: 'Apr – May', months: [3,4],       color: '#1F8A5B',                  jumpMonth: 3  },
  { id: 'summer', label: 'Summer', range: 'Jun – Aug', months: [5,6,7],     color: 'var(--basketball-orange)',  jumpMonth: 5  },
];

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH_MAP   = Object.fromEntries(MONTH_NAMES.map((m, i) => [m, i]));
const WEEK_DAYS   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const ACTIVE_SPORT_IDS = new Set(ACTIVE_SPORTS.map(s => s.id));

// Real, pickable teams: merged with League-Director-created teams, limited to
// sports actually running (no dormant soccer/football), archived past-season
// teams dropped, and the age-group "pool" buckets excluded since those are a
// division to draft from, not a team you'd schedule an event for.
function pickableTeams(teamsInfo) {
  // Pool buckets (e.g. "7/8 Girls" before its draft) are deliberately kept
  // here, unlike in the Settings team list — practices/games get scheduled
  // against the division itself until a draft splits it into real teams, so
  // excluding them would make existing pre-draft events vanish from the
  // calendar (their `team` is the pool name) and make new ones unschedulable.
  return Object.values(teamsInfo)
    .filter(t => ACTIVE_SPORT_IDS.has(t.sport || 'basketball') && !t.archived)
    .sort((a, b) => (a.division || '').localeCompare(b.division || '') || a.name.localeCompare(b.name));
}

const SPORT_COLORS = {
  basketball: { bg: 'rgba(234,88,12,0.13)', border: 'var(--basketball-orange)', text: 'var(--basketball-orange)' },
  soccer:     { bg: 'rgba(31,138,91,0.13)', border: '#1F8A5B',                  text: '#1F8A5B'                  },
  football:   { bg: 'rgba(200,16,46,0.13)', border: '#C8102E',                  text: '#C8102E'                  },
};

function makeId() { return 'ev-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// ── Date helpers ──────────────────────────────────────────────────────────────

function startOfWeek(d) {
  const day = new Date(d);
  day.setDate(day.getDate() - day.getDay());
  day.setHours(0, 0, 0, 0);
  return day;
}
function addDays(d, n) { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
function isoDate(d)    { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }

// Map of iso date -> Set of scopes closed that day ('all' or a specific gym_name).
// A facility is closed on a date if the map has that date AND ('all' is in
// the set, or the facility's own name is).
function buildBlackoutMap(blackouts) {
  const map = {};
  blackouts.forEach(b => {
    (map[b.date] ??= new Set()).add(b.scope || 'all');
  });
  return map;
}
function isFacilityClosed(blackoutMap, iso, facility) {
  const scopes = blackoutMap[iso];
  if (!scopes) return false;
  return scopes.has('all') || scopes.has(facility);
}
// True only when every facility is closed that day (an 'all'-scope entry).
// Gym-specific closures surface per-gym instead of painting the whole cell.
function isAllClosed(blackoutMap, iso) {
  return !!blackoutMap[iso]?.has('all');
}
function formatMonth(d){ return `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`; }

// '17:30' -> '5:30 PM'
function formatTime12h(t) {
  if (!t) return '';
  const [hStr, m] = t.split(':');
  const h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${m} ${ampm}`;
}

// Stored dates carry no year (just "Tue, Jan 5"), so it has to be inferred.
// Seasons span a calendar-year boundary (e.g. Winter runs Nov–Mar), so a
// month that's much earlier than today's real month almost certainly
// belongs to next year, not this one — otherwise every Jan/Feb/Mar event
// created in Nov/Dec resolves to a year-old date and silently vanishes off
// the calendar instead of showing up on its real week.
function inferYear(month) {
  const now = new Date();
  return month < now.getMonth() - 6 ? now.getFullYear() + 1 : now.getFullYear();
}
function parseGameDate(g) {
  if (!g.month || !g.date) return null;
  const mo = MONTH_MAP[g.month];
  return mo == null ? null : new Date(inferYear(mo), mo, g.date);
}
function parsePracticeDate(p) {
  if (!p.date) return null;
  const m = p.date.match(/\w{3},\s+(\w{3})\s+(\d+)/);
  if (m) { const mo = MONTH_MAP[m[1]]; return mo == null ? null : new Date(inferYear(mo), mo, parseInt(m[2])); }
  const d = new Date(p.date); return isNaN(d) ? null : d;
}
function sportForTeam(t, teamsInfo) { return teamsInfo[t]?.sport || 'basketball'; }

function dayLabel(d) {
  return `${WEEK_DAYS[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
}

// 24h "HH:MM" (what <input type="time"> gives/wants) <-> the "6:30 PM - 7:30 PM"
// display string already used throughout games/practices data.
function to12h(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}
function to24h(h12str) {
  const m = h12str && h12str.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return '';
  let h = parseInt(m[1], 10) % 12;
  if (m[3].toUpperCase() === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}
function formatTimeRange(start, end) {
  if (!start && !end) return '';
  return `${to12h(start)} - ${to12h(end)}`;
}
function parseTimeRange(timeStr) {
  if (!timeStr) return null;
  const [startStr, endStr] = timeStr.split(/\s*-\s*/);
  return { start: to24h(startStr), end: to24h(endStr) };
}
// Minutes since midnight for a "H:MM" clock time. With an am/pm given, reads
// it as a 12-hour clock; with none (bare 24h gym-permit-style "HH:MM"), reads
// the hour literally instead of wrapping it mod 12. Returns null if the
// string isn't a parseable time.
function clockToMinutes(clock, meridiem) {
  const m = clock.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  if (meridiem) {
    h %= 12;
    if (meridiem.toUpperCase() === 'PM') h += 12;
  }
  return h * 60 + parseInt(m[2], 10);
}

// Parses a "6:30 PM - 7:30 PM" style string into [startMinutes, endMinutes],
// so a day's events can be listed earliest-first instead of insertion order
// and so permit-availability math (remainingWindowsLabel) can subtract real
// booked ranges. Real data has several formats beyond the one this modal
// writes: no space around the dash, no AM/PM on the start half (normally
// meant to be read off the end, e.g. "6:00-7:30 PM"), a single time with no
// range, and bare 24h "HH:MM" (gym-permit-style). Handles all of them.
//
// The "read AM/PM off the end" convention breaks for a range that crosses
// noon with no AM/PM on the start half, e.g. "11:00-12:00 PM": borrowing the
// end's PM for the start would parse it as 11:00 PM (23:00), landing after
// 12:00 PM instead of before it. So when borrowing the end's meridiem for an
// unmarked start produces a start at or after the end, we flip it to the
// opposite meridiem instead (11:00 AM, in that example).
function parseChipTimeRange(timeStr) {
  if (!timeStr) return [Infinity, -Infinity];
  const parts = timeStr.split(/\s*-\s*/);
  let first = parts[0].trim();
  let last = (parts[1] ?? parts[0]).trim();
  const firstMeridiem = first.match(/am|pm/i)?.[0];
  const lastMeridiem = last.match(/am|pm/i)?.[0] ?? timeStr.match(/am|pm/i)?.[0];
  first = first.replace(/\s*(am|pm)$/i, '');
  last = last.replace(/\s*(am|pm)$/i, '');

  const end = clockToMinutes(last, lastMeridiem);
  let start = clockToMinutes(first, firstMeridiem ?? lastMeridiem);
  if (start != null && end != null && firstMeridiem == null && lastMeridiem != null && start >= end) {
    const flipped = lastMeridiem.toUpperCase() === 'PM' ? 'AM' : 'PM';
    start = clockToMinutes(first, flipped);
  }
  return [start ?? Infinity, end ?? (start ?? -Infinity)];
}
function startMinutes(timeStr) { return parseChipTimeRange(timeStr)[0]; }
function endMinutes(timeStr) { return parseChipTimeRange(timeStr)[1]; }
function hhmmToMinutes(hhmm) {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
function minutesToHHMM(mins) {
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

// A permit window minus whatever's already booked in it, as display text.
// Full window when nothing's booked; the remaining open stretch(es)
// otherwise; "Fully booked" if nothing's left.
function remainingWindowsLabel(windows, events) {
  if (events.length === 0) {
    return windows.map(w => `${formatTime12h(w.start_time)}–${formatTime12h(w.end_time)}`).join(', ');
  }
  const booked = events
    .map(e => [startMinutes(e.time), endMinutes(e.time)])
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0]);
  const free = [];
  for (const w of windows) {
    const wStart = hhmmToMinutes(w.start_time);
    const wEnd = hhmmToMinutes(w.end_time);
    if (wStart == null || wEnd == null) continue;
    let cursor = wStart;
    for (const [bs, be] of booked) {
      const s = Math.max(bs, wStart), e = Math.min(be, wEnd);
      if (s >= e) continue;
      if (s > cursor) free.push([cursor, s]);
      cursor = Math.max(cursor, e);
    }
    if (cursor < wEnd) free.push([cursor, wEnd]);
  }
  if (free.length === 0) return 'Fully booked';
  return free.map(([s, e]) => `${formatTime12h(minutesToHHMM(s))}–${formatTime12h(minutesToHHMM(e))}`).join(', ');
}

// Every calendar day covered by a given season -- used so the export can
// cover the whole season rather than just the currently visible week.
// Winter is the one season that spans a year boundary (Dec of one year
// through Mar of the next); the rest run within a single calendar year.
// Mirrors the year math the season tab's own "jump to this season" click
// handler uses, so the export always lines up with what that tab shows.
function seasonDateRange(s) {
  const now = new Date();
  const yr = (s.jumpMonth === 11 && now.getMonth() < 6) ? now.getFullYear() - 1 : now.getFullYear();
  if (s.id === 'winter') return [new Date(yr, 11, 1), new Date(yr + 1, 2, 31)];
  const firstMonth = s.months[0], lastMonth = s.months[s.months.length - 1];
  return [new Date(yr, firstMonth, 1), new Date(yr, lastMonth + 1, 0)];
}

function daysBetween(start, end) {
  const days = [];
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

// Flattens a facility × day grid into one row per event, in calendar order,
// for the CSV/PDF export -- same shape the calendar itself renders from, so
// an export always matches the real schedule for whatever range it covers.
function buildScheduleRows(days, facilities, eventsByDateFacility) {
  const rows = [];
  for (const d of days) {
    const iso = isoDate(d);
    // Includes the year -- a season export can span a New Year's boundary
    // (winter runs Dec through Mar), so "Dec 1" alone would be ambiguous.
    const dateLabel = `${WEEK_DAYS[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
    for (const fac of facilities) {
      const events = [...(eventsByDateFacility[`${iso}||${fac}`] || [])].sort(
        (a, b) => startMinutes(a.time) - startMinutes(b.time)
      );
      for (const ev of events) {
        rows.push({
          date: dateLabel,
          facility: fac,
          time: ev.time,
          team: ev.team,
          type: ev._kind === 'game' ? 'Game' : 'Practice',
          detail: ev._kind === 'game'
            ? `vs ${ev.opponent || 'TBD'}${ev.home === false ? ' (away)' : ''}`
            : (ev.notes || ev.type || ''),
        });
      }
    }
  }
  return rows;
}

// ── Main component ────────────────────────────────────────────────────────────

export default function MasterSchedulerView({ role, coachTeam }) {
  const isCoach = role === 'coach';
  const [games,    setGames]    = useGames();
  const [practices,setPractices]= usePractices();
  const [permits,  setPermits]  = useGymPermits();
  const [blackouts,setBlackouts]= useBlackoutDates();
  const [customTeams] = useCustomTeams();
  const teamsInfo = useMemo(() => mergeTeamsInfo(customTeams), [customTeams]);
  const allTeams = useMemo(() => pickableTeams(teamsInfo), [teamsInfo]);

  const currentMonth = new Date().getMonth();
  const defaultSeason = SEASONS.find(s => s.months.includes(currentMonth)) || SEASONS[2];
  const [season,    setSeason]   = useState(defaultSeason.id);
  const [weekStart, setWeekStart]= useState(() => startOfWeek(new Date()));
  const [tab,       setTab]      = useState('calendar');
  const [modal,     setModal]    = useState(null); // { mode:'create'|'edit', date, facility, event? }

  const activeSeason = SEASONS.find(s => s.id === season) || SEASONS[2];
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);

  // Visible teams: coaches only see their own
  const visibleTeams = useMemo(
    () => (isCoach && coachTeam ? [coachTeam] : allTeams.map(t => t.name)),
    [isCoach, coachTeam, allTeams]
  );

  // Basketball only — this view tracks gym permits, not soccer fields/parks etc.
  const basketballGames     = useMemo(() => games.filter(g => sportForTeam(g.team, teamsInfo) === 'basketball'), [games, teamsInfo]);
  const basketballPractices = useMemo(() => practices.filter(p => sportForTeam(p.team, teamsInfo) === 'basketball'), [practices, teamsInfo]);

  // All unique facilities
  const allFacilities = useMemo(() => {
    const names = new Set();
    basketballGames.forEach(g    => { if (g.location && g.location !== 'TBD') names.add(g.location); });
    basketballPractices.forEach(p=> { if (p.gym) names.add(p.gym); });
    permits.forEach(p  => { if (p.gym_name) names.add(p.gym_name); });
    const sorted = [...names].sort();
    if (sorted.length === 0) sorted.push('TBD / Unassigned');
    return sorted;
  }, [basketballGames, basketballPractices, permits]);

  const blackoutMap = useMemo(() => buildBlackoutMap(blackouts), [blackouts]);

  const eventsByDateFacility = useMemo(() => {
    const map = {};
    const add = (iso, fac, ev) => { const k = `${iso}||${fac}`; (map[k] = map[k] || []).push(ev); };
    basketballGames.forEach(g => {
      if (!visibleTeams.includes(g.team)) return;
      const d = parseGameDate(g); if (!d) return;
      add(isoDate(d), (g.location && g.location !== 'TBD') ? g.location : 'TBD / Unassigned',
        { ...g, _kind: 'game', _sport: 'basketball' });
    });
    basketballPractices.forEach(p => {
      if (!visibleTeams.includes(p.team)) return;
      const d = parsePracticeDate(p); if (!d) return;
      add(isoDate(d), p.gym || 'TBD / Unassigned', { ...p, _kind: 'practice', _sport: 'basketball' });
    });
    return map;
  }, [basketballGames, basketballPractices, visibleTeams]);

  const permitsByGym = useMemo(() => {
    const map = {};
    permits.forEach(p => { (map[p.gym_name] = map[p.gym_name] || []).push(p); });
    return map;
  }, [permits]);

  // Only gyms actually covered by a permit — keeps new events from drifting
  // into typo'd or one-off location names.
  const permitGyms = useMemo(() => [...new Set(permits.map(p => p.gym_name).filter(Boolean))].sort(), [permits]);

  // Not filtered by the season tab -- every permit already carries its own
  // start_date/end_date, so gating on `season` too just hides a permit
  // whenever the calendar is scrolled past the selected tab's own months
  // (e.g. a Dec permit tagged 'winter' vanishing while still on 'fall').
  function isDayPermitted(gymName, date) {
    return permittedWindows(gymName, date).length > 0;
  }

  // Every permit row actually covering this gym on this date — used both for
  // the yes/no permitted check above and, in the New Event form, for which
  // facilities can be picked at all and what times are allowed within them.
  function permittedWindows(gymName, date) {
    const perms = permitsByGym[gymName] || [];
    const dayName = WEEK_DAYS[date.getDay()];
    const iso = isoDate(date);
    return perms.filter(p =>
      (p.days || []).includes(dayName) &&
      (!p.start_date || iso >= p.start_date) &&
      (!p.end_date   || iso <= p.end_date)
    );
  }

  // ── Event CRUD ──────────────────────────────────────────────────────────────

  function openCreate(date, facility) {
    setModal({ mode: 'create', date, facility });
  }

  function openEdit(event) {
    setModal({ mode: 'edit', event });
  }

  async function handleSaveEvent(rawEv) {
    // _kind/_sport are UI-only bookkeeping (re-derived from the row's own
    // team whenever it's read back) — not real columns, so they can't be
    // written to the games/practices tables.
    const { _kind, _sport, ...ev } = rawEv;
    let result;
    if (_kind === 'game') {
      result = await setGames(gs => modal.mode === 'edit' ? gs.map(g => g.id === ev.id ? ev : g) : [...gs, ev]);
    } else {
      result = await setPractices(ps => modal.mode === 'edit' ? ps.map(p => p.id === ev.id ? ev : p) : [...ps, ev]);
    }
    if (result?.error) {
      alert(`Couldn't save this event: ${result.error.message}`);
      return; // leave the modal open so nothing looks saved when it wasn't
    }
    setModal(null);
  }

  function handleDeleteEvent(ev) {
    if (ev._kind === 'game') setGames(gs => gs.filter(g => g.id !== ev.id));
    else setPractices(ps => ps.filter(p => p.id !== ev.id));
    setModal(null);
  }

  const weekLabel = `${formatMonth(weekDays[0])} – ${formatMonth(weekDays[6])}, ${weekDays[0].getFullYear()}`;

  const [seasonStart, seasonEnd] = useMemo(() => seasonDateRange(activeSeason), [activeSeason]);
  const seasonDays = useMemo(() => daysBetween(seasonStart, seasonEnd), [seasonStart, seasonEnd]);
  const seasonRangeLabel = `${activeSeason.label} ${seasonStart.getFullYear()}${seasonStart.getFullYear() !== seasonEnd.getFullYear() ? `–${seasonEnd.getFullYear()}` : ''} (${formatMonth(seasonStart)} – ${formatMonth(seasonEnd)}, ${seasonEnd.getFullYear()})`;

  function handleExportCSV() {
    const rows = buildScheduleRows(seasonDays, allFacilities, eventsByDateFacility);
    csvDownload(`master-schedule-${activeSeason.id}-${seasonStart.getFullYear()}.csv`, [
      ['Date', 'Facility', 'Time', 'Team', 'Type', 'Detail'],
      ...rows.map(r => [r.date, r.facility, r.time, r.team, r.type, r.detail]),
    ]);
  }

  function handleExportPDF() {
    printMasterSchedule(seasonRangeLabel, buildScheduleRows(seasonDays, allFacilities, eventsByDateFacility));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Season tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {SEASONS.map(s => (
          <button key={s.id} onClick={() => {
            setSeason(s.id);
            const now = new Date();
            const yr = (s.jumpMonth === 11 && now.getMonth() < 6) ? now.getFullYear() - 1 : now.getFullYear();
            setWeekStart(startOfWeek(new Date(yr, s.jumpMonth, 1)));
          }} style={{
            padding: '8px 18px', borderRadius: 999, cursor: 'pointer',
            border: `2px solid ${season === s.id ? s.color : 'var(--border)'}`,
            background: season === s.id ? s.color : '#fff',
            color: season === s.id ? '#fff' : 'var(--fg)',
            fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 13,
          }}>
            {s.label} <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.75 }}>{s.range}</span>
          </button>
        ))}
      </div>

      {/* View tabs */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)' }}>
        {[
          { id: 'calendar',     label: 'Calendar',        icon: 'calendar'   },
          ...(!isCoach ? [
            { id: 'permits',    label: 'Gym Permits',     icon: 'key'        },
            { id: 'blackouts',  label: 'School Closings', icon: 'ban'        },
            { id: 'availability', label: 'Availability',  icon: 'check-circle' },
          ] : []),
        ].map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            padding: '10px 20px', border: 'none', background: 'transparent', cursor: 'pointer',
            borderBottom: `2px solid ${tab === t.id ? activeSeason.color : 'transparent'}`,
            color: tab === t.id ? 'var(--court-navy)' : 'var(--fg-muted)',
            fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 14,
            display: 'inline-flex', alignItems: 'center', gap: 7, marginBottom: -1,
          }}>
            <Icon name={t.icon} size={15} />{t.label}
          </button>
        ))}
      </div>

      {tab === 'calendar' && (
        <CalendarTab
          weekDays={weekDays} weekLabel={weekLabel}
          facilities={allFacilities}
          eventsByDateFacility={eventsByDateFacility}
          blackoutMap={blackoutMap}
          isDayPermitted={isDayPermitted}
          permittedWindows={permittedWindows}
          teamsInfo={teamsInfo}
          prevWeek={() => setWeekStart(d => addDays(d, -7))}
          nextWeek={() => setWeekStart(d => addDays(d,  7))}
          goToday={() => setWeekStart(startOfWeek(new Date()))}
          seasonColor={activeSeason.color}
          onCellClick={openCreate}
          onEventClick={openEdit}
          onExportCSV={handleExportCSV}
          onExportPDF={handleExportPDF}
        />
      )}
      {tab === 'permits' && (
        <PermitsTab season={season} seasonColor={activeSeason.color}
          permits={permits} setPermits={setPermits} facilities={allFacilities} />
      )}
      {tab === 'blackouts' && (
        <BlackoutsTab blackouts={blackouts} setBlackouts={setBlackouts} seasonColor={activeSeason.color} />
      )}
      {tab === 'availability' && (
        <GymAvailabilityTab permits={permits} blackouts={blackouts} season={season} seasonColor={activeSeason.color} games={basketballGames} practices={basketballPractices} />
      )}

      {modal && (
        <EventModal
          modal={modal}
          onClose={() => setModal(null)}
          onSave={handleSaveEvent}
          onDelete={handleDeleteEvent}
          visibleTeams={visibleTeams}
          teamsByDivision={isCoach && coachTeam ? null : allTeams}
          teamsInfo={teamsInfo}
          facilities={permitGyms}
          permittedWindows={permittedWindows}
          seasonColor={activeSeason.color}
        />
      )}
    </div>
  );
}

// ── Calendar tab ──────────────────────────────────────────────────────────────

function CalendarTab({ weekDays, weekLabel, facilities, eventsByDateFacility, blackoutMap, isDayPermitted, permittedWindows, teamsInfo, prevWeek, nextWeek, goToday, seasonColor, onCellClick, onEventClick, onExportCSV, onExportPDF }) {
  const isMobile = useIsMobile();
  const today = isoDate(new Date());
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
        <button onClick={prevWeek} style={navBtn}><Icon name="chevron-left"  size={18} /></button>
        <button onClick={nextWeek} style={navBtn}><Icon name="chevron-right" size={18} /></button>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: isMobile ? 15 : 18, textTransform: 'uppercase', color: 'var(--court-navy)' }}>{weekLabel}</span>
        <button onClick={goToday} style={{ ...navBtn, padding: '5px 14px', fontSize: 12, fontWeight: 700 }}>Today</button>
        <span style={{ marginLeft: isMobile ? 0 : 'auto', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {!isMobile && <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Click any cell to add an event</span>}
          <Button kind="ghost" size="sm" icon="download" onClick={onExportCSV} title="Export the selected season to Excel/CSV">Export CSV</Button>
          <Button kind="ghost" size="sm" icon="printer" onClick={onExportPDF} title="Export the selected season to PDF">Export PDF</Button>
        </span>
      </div>

      <div style={{ display: 'flex', gap: 16, marginBottom: 14, flexWrap: 'wrap' }}>
        <LegendItem color="rgba(31,138,91,0.09)"  border="#1F8A5B"                  label="Permitted" />
        <LegendItem color="rgba(200,16,46,0.08)"  border="#C8102E"                  label="School closed" />
        <LegendItem color="rgba(234,88,12,0.13)"  border="var(--basketball-orange)" label="Game" />
        <LegendItem color="rgba(10,31,61,0.07)"   border="var(--court-navy)"        label="Practice" />
      </div>

      {isMobile && (
        <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
          <Icon name="move-horizontal" size={13} /> Swipe to see more days — tap a cell to add an event
        </div>
      )}

      {/*
        Fixed table-layout + width:100% forces every day column to shrink to
        fit the screen no matter how narrow it is, which is what made this
        unreadable on mobile -- a 7-day-wide grid was squeezing each column
        down to ~25px. On mobile the table instead sizes itself naturally
        (auto layout, explicit per-column min-widths) so it overflows its
        container and the wrapper's existing horizontal scroll kicks in,
        keeping each day column wide enough to actually read.
      */}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: isMobile ? 'auto' : '100%', borderCollapse: 'collapse', tableLayout: isMobile ? 'auto' : 'fixed' }}>
          <colgroup>
            <col style={{ width: isMobile ? 110 : 150 }} />
            {weekDays.map((_, i) => <col key={i} style={isMobile ? { width: 130 } : undefined} />)}
          </colgroup>
          <thead>
            <tr>
              <th style={thStyle}>Facility</th>
              {weekDays.map(d => {
                const iso = isoDate(d);
                const isToday = iso === today;
                // Whole-day "CLOSED" header is for a true all-facility closure
                // (isAllClosed) -- a single gym's own scoped blackout (e.g. one
                // facility with no permit that day) still shows per-cell below,
                // but shouldn't paint every other gym's column as closed too.
                const isBlackout = isAllClosed(blackoutMap, iso);
                return (
                  <th key={iso} style={{
                    ...thStyle, textAlign: 'center',
                    background: isBlackout ? 'rgba(200,16,46,0.08)' : isToday ? 'rgba(255,199,44,0.18)' : '#F8F9FA',
                  }}>
                    <div style={{ fontWeight: 700, fontSize: 11, color: 'var(--fg-muted)' }}>{WEEK_DAYS[d.getDay()]}</div>
                    <div style={{ fontSize: 20, fontFamily: 'var(--font-display)', color: isToday ? seasonColor : 'var(--court-navy)', lineHeight: 1.2 }}>{d.getDate()}</div>
                    <div style={{ fontSize: 9, color: 'var(--fg-muted)' }}>{MONTH_NAMES[d.getMonth()]}</div>
                    {isBlackout && <div style={{ fontSize: 9, color: '#C8102E', fontWeight: 700, marginTop: 2 }}>CLOSED</div>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {facilities.map(fac => (
              <tr key={fac}>
                <td style={{ ...tdStyle, fontWeight: 700, fontSize: 11, color: 'var(--court-navy)', verticalAlign: 'top', paddingTop: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Icon name="map-pin" size={11} color="var(--fg-muted)" />
                    <span>{fac}</span>
                  </div>
                </td>
                {weekDays.map(d => {
                  const iso = isoDate(d);
                  const permitted = isDayPermitted(fac, d);
                  const isBlackout = isFacilityClosed(blackoutMap, iso, fac);
                  // A true all-gym closure (school holiday etc) gets the red
                  // striped "closed" look. A blackout scoped to just this one
                  // facility (e.g. a single gym with no permit that date)
                  // renders the same as any other not-permitted cell instead —
                  // it isn't a special "closed" event, just unavailable like
                  // every other day/gym combo without a standing permit.
                  const isWhollyClosed = isAllClosed(blackoutMap, iso);
                  const events = [...(eventsByDateFacility[`${iso}||${fac}`] || [])].sort(
                    (a, b) => startMinutes(a.time) - startMinutes(b.time)
                  );
                  // Can't add a NEW event on a day/gym the permits don't actually
                  // cover, or on a closed day — existing events in such a cell
                  // (grandfathered, or the permit changed after the fact) can
                  // still be opened and edited via their own chip's click.
                  const canCreateHere = permitted && !isBlackout;
                  const cellBackground = isWhollyClosed
                    ? 'repeating-linear-gradient(45deg,rgba(200,16,46,0.04),rgba(200,16,46,0.04) 4px,transparent 4px,transparent 12px)'
                    : permitted && !isBlackout ? 'rgba(31,138,91,0.09)' : 'transparent';
                  return (
                    <td
                      key={iso}
                      onClick={() => canCreateHere && onCellClick(d, fac)}
                      title={canCreateHere ? undefined : isWhollyClosed ? 'Closed this day' : 'No permit covers this gym on this day'}
                      style={{
                        ...tdStyle, verticalAlign: 'top', cursor: canCreateHere ? 'pointer' : 'not-allowed',
                        background: cellBackground,
                        borderLeft: permitted && !isBlackout ? '3px solid rgba(31,138,91,0.5)' : undefined,
                        transition: 'background 100ms',
                      }}
                      onMouseEnter={e => { if (canCreateHere) e.currentTarget.style.background = 'rgba(31,138,91,0.16)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = cellBackground; }}
                    >
                      {events.map((ev, i) => {
                        const coachIdx = ev.notes ? ev.notes.indexOf('Coach ') : -1;
                        const noteCoach = coachIdx !== -1 ? ev.notes.slice(coachIdx + 'Coach '.length) : null;
                        return (
                          <EventChip key={ev.id || i} event={ev} coach={noteCoach || teamsInfo[ev.team]?.coach} onClick={e => { e.stopPropagation(); onEventClick(ev); }} />
                        );
                      })}
                      {permitted && !isBlackout && (
                        <div style={{ fontSize: 10, color: '#1F8A5B', fontWeight: 600, textAlign: 'center', paddingTop: 2, pointerEvents: 'none' }}>
                          {remainingWindowsLabel(permittedWindows(fac, d), events)}
                        </div>
                      )}
                      {canCreateHere && (
                        <div style={{ textAlign: 'center', paddingTop: events.length ? 4 : 10, opacity: 0.25, pointerEvents: 'none' }}>
                          <Icon name="plus" size={12} color="var(--fg-muted)" />
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EventChip({ event, coach, onClick }) {
  const isPractice = event._kind === 'practice';
  const c = SPORT_COLORS[event._sport] || SPORT_COLORS.basketball;
  return (
    <div onClick={onClick} style={{
      background: isPractice ? 'rgba(10,31,61,0.07)' : c.bg,
      border: `1px solid ${isPractice ? 'rgba(10,31,61,0.2)' : c.border}`,
      borderRadius: 5, padding: '3px 6px', marginBottom: 3, fontSize: 11, lineHeight: 1.3,
      cursor: 'pointer',
    }}>
      <div style={{ fontWeight: 700, color: isPractice ? 'var(--court-navy)' : c.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {isPractice ? '🏋 ' : '🏆 '}{event.team || '—'}
      </div>
      {coach && coach !== 'Coach' && (
        <div style={{ color: 'var(--fg-muted)', fontSize: 9.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          Coach {coach}
        </div>
      )}
      <div style={{ color: 'var(--fg-muted)', fontSize: 10 }}>{event.time || ''}</div>
    </div>
  );
}

function LegendItem({ color, border, label }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
      <div style={{ width: 14, height: 14, borderRadius: 3, background: color, border: `1.5px solid ${border}` }} />
      <span style={{ color: 'var(--fg-muted)' }}>{label}</span>
    </div>
  );
}

// ── Event modal (create / edit) ───────────────────────────────────────────────

const PRACTICE_TYPES = ['Regular', 'Player Development', 'Scrimmage', 'Walk-through', 'Conditioning', 'Skills Clinic', 'Open Gym', 'Tryout'];

function EventModal({ modal, onClose, onSave, onDelete, visibleTeams, teamsByDivision, teamsInfo, facilities, permittedWindows, seasonColor }) {
  const isEdit = modal.mode === 'edit';
  const ev = modal.event || {};

  const defaultDate = modal.date ? isoDate(modal.date) : isoDate(new Date());
  const defaultFac  = modal.facility || '';

  const [kind,     setKind]     = useState(isEdit ? ev._kind : 'practice');
  const [team,     setTeam]     = useState(isEdit ? ev.team  : visibleTeams[0] || '');
  const [dateVal,  setDateVal]  = useState(isEdit ? (ev._kind === 'game' ? `${new Date().getFullYear()}-${String(MONTH_MAP[ev.month]+1).padStart(2,'0')}-${String(ev.date).padStart(2,'0')}` : isoDate(parsePracticeDate(ev) || new Date())) : defaultDate);
  const parsedTime = isEdit ? parseTimeRange(ev.time) : null;
  const [startTime, setStartTime] = useState(parsedTime?.start || '');
  const [endTime,   setEndTime]   = useState(parsedTime?.end   || '');
  const [location, setLocation] = useState(isEdit ? (ev.location || ev.gym || '') : defaultFac);
  const [opponent, setOpponent] = useState(isEdit ? (ev.opponent || '') : '');
  const [practiceType, setPracticeType] = useState(isEdit ? (ev.type || 'Regular') : 'Regular');
  const [notes,    setNotes]    = useState(isEdit ? (ev.note || ev.notes || '') : '');
  const [home,     setHome]     = useState(isEdit ? (ev.home !== false) : true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function buildEvent() {
    const d = new Date(dateVal + 'T12:00:00');
    const time = formatTimeRange(startTime, endTime);
    if (kind === 'game') {
      return {
        id: ev.id || makeId(),
        status: ev.status || 'scheduled',
        month: MONTH_NAMES[d.getMonth()],
        date: d.getDate(),
        weekday: WEEK_DAYS[d.getDay()],
        day: dayLabel(d),
        time, opponent, location, home, team,
        note: notes,
        us: ev.us, them: ev.them, quarter: ev.quarter,
        score_pin: ev.score_pin,
        _kind: 'game', _sport: sportForTeam(team, teamsInfo),
      };
    } else {
      return {
        id: ev.id || makeId(),
        date: dayLabel(d),
        time, gym: location,
        type: practiceType,
        rsvp: ev.rsvp || 0,
        notes, team,
        _kind: 'practice', _sport: sportForTeam(team, teamsInfo),
      };
    }
  }

  // Only gated on create -- an existing (edit) event may predate the permit
  // that covered it, or the permit may have since changed, and editing it
  // shouldn't be blocked by that.
  const dateObj = dateVal ? new Date(dateVal + 'T12:00:00') : null;
  const windowsForDate = dateObj ? permittedWindows(location, dateObj) : [];
  const facilitiesForDate = dateObj
    ? facilities.filter(f => permittedWindows(f, dateObj).length > 0)
    : facilities;
  const inPermittedWindow = !startTime || !endTime || windowsForDate.some(
    w => (!w.start_time || startTime >= w.start_time) && (!w.end_time || endTime <= w.end_time)
  );
  const permitOk = isEdit || (windowsForDate.length > 0 && inPermittedWindow);

  const canSave = team && dateVal && startTime && endTime && location && permitOk;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(10,31,61,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, padding: 28, width: 480, maxWidth: '95vw', boxShadow: 'var(--shadow-3)', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <Display size={20}>{isEdit ? 'Edit event' : 'New event'}</Display>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><Icon name="x" size={20} color="var(--fg-muted)" /></button>
        </div>

        {/* Event type toggle (only when creating) */}
        {!isEdit && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
            {[{ id: 'practice', label: 'Practice', icon: 'dumbbell' }, { id: 'game', label: 'Game', icon: 'trophy' }].map(k => (
              <button key={k.id} onClick={() => setKind(k.id)} style={{
                flex: 1, padding: '10px', borderRadius: 10, cursor: 'pointer', fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 14,
                border: `2px solid ${kind === k.id ? seasonColor : 'var(--border)'}`,
                background: kind === k.id ? `${seasonColor}14` : '#fff',
                color: kind === k.id ? seasonColor : 'var(--fg)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}>
                <Icon name={k.icon} size={16} color={kind === k.id ? seasonColor : 'var(--fg-muted)'} />
                {k.label}
              </button>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* Team */}
          <MField label="Team">
            <select value={team} onChange={e => setTeam(e.target.value)} style={inputStyle}>
              <option value="">Select team…</option>
              {teamsByDivision ? (
                Object.entries(
                  teamsByDivision.reduce((byDiv, t) => {
                    (byDiv[t.division || 'Other'] = byDiv[t.division || 'Other'] || []).push(t);
                    return byDiv;
                  }, {})
                ).map(([division, teams]) => (
                  <optgroup key={division} label={division}>
                    {teams.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
                  </optgroup>
                ))
              ) : (
                visibleTeams.map(t => <option key={t} value={t}>{t}</option>)
              )}
            </select>
          </MField>

          {/* Date + Time */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <MField label="Date"><input type="date" value={dateVal} onChange={e => setDateVal(e.target.value)} style={inputStyle} /></MField>
            <MField label="Start time">
              <input type="time" value={startTime} onChange={e => setStartTime(e.target.value)}
                min={windowsForDate[0]?.start_time} max={windowsForDate[0]?.end_time} style={inputStyle} />
            </MField>
            <MField label="End time">
              <input type="time" value={endTime} onChange={e => setEndTime(e.target.value)}
                min={windowsForDate[0]?.start_time} max={windowsForDate[0]?.end_time} style={inputStyle} />
            </MField>
          </div>

          {/* Location — restricted, on create, to gyms actually permitted on the chosen date */}
          <MField label="Facility / Location">
            <select value={location} onChange={e => setLocation(e.target.value)} style={inputStyle}>
              <option value="">Select facility…</option>
              {(isEdit ? facilities : facilitiesForDate).map(f => <option key={f} value={f}>{f}</option>)}
              {location && !(isEdit ? facilities : facilitiesForDate).includes(location) && (
                <option value={location}>{location} (no permit {isEdit ? 'on file' : 'for this date'})</option>
              )}
            </select>
          </MField>
          {!isEdit && location && windowsForDate.length === 0 && (
            <div style={{ fontSize: 12.5, color: 'var(--foul-red)' }}>No permit covers {location} on this date — pick a different facility or date.</div>
          )}
          {!isEdit && windowsForDate.length > 0 && !inPermittedWindow && (
            <div style={{ fontSize: 12.5, color: 'var(--foul-red)' }}>
              {location} is only permitted {formatTime12h(windowsForDate[0].start_time)}–{formatTime12h(windowsForDate[0].end_time)} that day.
            </div>
          )}

          {/* Game-only fields */}
          {kind === 'game' && (
            <>
              <MField label="Opponent"><input value={opponent} onChange={e => setOpponent(e.target.value)} placeholder="Team name or 'Week 1: …'" style={inputStyle} /></MField>
              <MField label="Home / Away">
                <div style={{ display: 'flex', gap: 8 }}>
                  {[true, false].map(v => (
                    <button key={String(v)} onClick={() => setHome(v)} style={{
                      flex: 1, padding: '8px', borderRadius: 8, cursor: 'pointer', fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 13,
                      border: `1.5px solid ${home === v ? seasonColor : 'var(--border)'}`,
                      background: home === v ? `${seasonColor}14` : '#fff',
                      color: home === v ? seasonColor : 'var(--fg)',
                    }}>{v ? 'Home' : 'Away'}</button>
                  ))}
                </div>
              </MField>
            </>
          )}

          {/* Practice-only fields */}
          {kind === 'practice' && (
            <MField label="Practice type">
              <select value={practiceType} onChange={e => setPracticeType(e.target.value)} style={inputStyle}>
                {PRACTICE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </MField>
          )}

          {/* Notes */}
          <MField label="Notes (optional)">
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
          </MField>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: 8, marginTop: 20, justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            {isEdit && !confirmDelete && (
              <Button kind="danger" icon="trash-2" onClick={() => setConfirmDelete(true)}>Delete</Button>
            )}
            {isEdit && confirmDelete && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: 'var(--foul-red)', fontWeight: 600 }}>Delete this event?</span>
                <Button kind="danger" onClick={() => onDelete(ev)}>Yes, delete</Button>
                <Button kind="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
              </div>
            )}
          </div>
          {!confirmDelete && (
            <div style={{ display: 'flex', gap: 8 }}>
              <Button kind="ghost" onClick={onClose}>Cancel</Button>
              <Button kind="gold" icon="save" disabled={!canSave} onClick={() => onSave(buildEvent())}>
                {isEdit ? 'Save changes' : `Add ${kind}`}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Gym Permits tab ───────────────────────────────────────────────────────────

function PermitsTab({ season, seasonColor, permits, setPermits, facilities }) {
  const seasonPermits = permits.filter(p => p.season === season);
  const activeSeason  = SEASONS.find(s => s.id === season);
  const [form, setForm] = useState(null);

  function openNew()  { setForm({ gym_name: '', season, year: new Date().getFullYear(), days: [], start_time: '', end_time: '', start_date: '', end_date: '', sport: '', notes: '' }); }
  function openEdit(p){ setForm({ ...p }); }
  function toggleDay(day){ setForm(f => ({ ...f, days: f.days.includes(day) ? f.days.filter(d => d !== day) : [...f.days, day] })); }

  function handleSave() {
    if (!form.gym_name || form.days.length === 0) return;
    if (form.id) setPermits(ps => ps.map(p => p.id === form.id ? form : p));
    else setPermits(ps => [...ps, { ...form, id: makeId() }]);
    setForm(null);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <Display size={18}>{activeSeason?.label} Gym Permits</Display>
          <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 2 }}>{activeSeason?.range} · {seasonPermits.length} permit{seasonPermits.length !== 1 ? 's' : ''}</div>
        </div>
        <Button kind="gold" icon="plus" onClick={openNew}>Add permit</Button>
      </div>

      {seasonPermits.length === 0 && !form && (
        <Card><div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--fg-muted)', fontSize: 14 }}>
          <Icon name="key" size={32} color="var(--border)" /><br /><br />No permits for this season yet.
        </div></Card>
      )}

      {seasonPermits.map(p => (
        <Card key={p.id}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--court-navy)', marginBottom: 6 }}>
                <Icon name="map-pin" size={13} color={seasonColor} style={{ marginRight: 5 }} />{p.gym_name}
              </div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 6 }}>
                {(p.days||[]).map(d => <span key={d} style={{ padding: '2px 10px', borderRadius: 999, background: `${seasonColor}18`, color: seasonColor, fontSize: 11, fontWeight: 700 }}>{d}</span>)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--fg-muted)', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                {p.start_time && <span><Icon name="clock" size={11} /> {p.start_time} – {p.end_time}</span>}
                {p.start_date && <span><Icon name="calendar" size={11} /> {p.start_date} → {p.end_date}</span>}
                {p.sport      && <span><Icon name="tag" size={11} /> {p.sport}</span>}
                {p.notes      && <span style={{ fontStyle: 'italic' }}>{p.notes}</span>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => openEdit(p)} style={iconBtn}><Icon name="edit-2" size={14} /></button>
              <button onClick={() => setPermits(ps => ps.filter(x => x.id !== p.id))} style={iconBtn}><Icon name="trash-2" size={14} color="#C8102E" /></button>
            </div>
          </div>
        </Card>
      ))}

      {form && (
        <Card>
          <Display size={16} style={{ marginBottom: 14 }}>{form.id ? 'Edit permit' : 'New gym permit'}</Display>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <MField label="Facility name">
              <input list="fac-permit" value={form.gym_name} onChange={e => setForm(f => ({ ...f, gym_name: e.target.value }))} placeholder="e.g. Providence ES" style={inputStyle} />
              <datalist id="fac-permit">{facilities.map(f => <option key={f} value={f} />)}</datalist>
            </MField>
            <MField label="Permitted days">
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {WEEK_DAYS.map(d => (
                  <button key={d} onClick={() => toggleDay(d)} style={{
                    padding: '5px 12px', borderRadius: 999, fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 12, cursor: 'pointer',
                    border: `1.5px solid ${form.days.includes(d) ? seasonColor : 'var(--border)'}`,
                    background: form.days.includes(d) ? `${seasonColor}18` : '#fff',
                    color: form.days.includes(d) ? seasonColor : 'var(--fg)',
                  }}>{d}</button>
                ))}
              </div>
            </MField>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <MField label="Start time"><input type="time" value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} style={inputStyle} /></MField>
              <MField label="End time"><input type="time" value={form.end_time} onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))} style={inputStyle} /></MField>
              <MField label="Permit start date"><input type="date" value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} style={inputStyle} /></MField>
              <MField label="Permit end date"><input type="date" value={form.end_date} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} style={inputStyle} /></MField>
            </div>
            <MField label="Sport (optional)">
              <select value={form.sport} onChange={e => setForm(f => ({ ...f, sport: e.target.value }))} style={inputStyle}>
                <option value="">All sports</option>
                <option value="basketball">Basketball</option>
                <option value="soccer">Soccer</option>
                <option value="football">Football</option>
              </select>
            </MField>
            <MField label="Notes"><input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional…" style={inputStyle} /></MField>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
            <Button kind="ghost" onClick={() => setForm(null)}>Cancel</Button>
            <Button kind="gold" icon="save" onClick={handleSave} disabled={!form.gym_name || form.days.length === 0}>Save permit</Button>
          </div>
        </Card>
      )}
    </div>
  );
}

// ── Blackout Dates tab ────────────────────────────────────────────────────────

function BlackoutsTab({ blackouts, setBlackouts, seasonColor }) {
  const sorted = [...blackouts].sort((a, b) => a.date.localeCompare(b.date));
  const [form, setForm] = useState(null);

  function handleSave() {
    if (!form.date) return;
    if (form.id) setBlackouts(bs => bs.map(b => b.id === form.id ? form : b));
    else setBlackouts(bs => [...bs, { ...form, id: makeId() }]);
    setForm(null);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 600 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <Display size={18}>School Closings & Blackout Dates</Display>
          <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 2 }}>Blocked dates appear as red overlays on the calendar</div>
        </div>
        <Button kind="gold" icon="plus" onClick={() => setForm({ date: '', reason: '', scope: 'all' })}>Add closing</Button>
      </div>

      {sorted.length === 0 && !form && (
        <Card><div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--fg-muted)', fontSize: 14 }}>
          <Icon name="ban" size={32} color="var(--border)" /><br /><br />No blackout dates yet.
        </div></Card>
      )}

      {sorted.map(b => (
        <Card key={b.id} style={{ padding: '12px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--court-navy)' }}>
                <Icon name="calendar-x" size={14} color="#C8102E" style={{ marginRight: 6 }} />
                {new Date(b.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
              </div>
              <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
                {b.reason || 'No reason'} · {b.scope === 'all' ? 'All facilities' : b.scope}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => setForm({ ...b })} style={iconBtn}><Icon name="edit-2" size={14} /></button>
              <button onClick={() => setBlackouts(bs => bs.filter(x => x.id !== b.id))} style={iconBtn}><Icon name="trash-2" size={14} color="#C8102E" /></button>
            </div>
          </div>
        </Card>
      ))}

      {form && (
        <Card>
          <Display size={16} style={{ marginBottom: 14 }}>{form.id ? 'Edit date' : 'Add blackout date'}</Display>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <MField label="Date"><input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} style={inputStyle} /></MField>
            <MField label="Reason"><input value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} placeholder="e.g. School closed — spring break" style={inputStyle} /></MField>
            <MField label="Scope">
              <select value={form.scope} onChange={e => setForm(f => ({ ...f, scope: e.target.value }))} style={inputStyle}>
                <option value="all">All facilities</option>
                <option value="schools">Schools only</option>
                <option value="parks">Parks only</option>
              </select>
            </MField>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
            <Button kind="ghost" onClick={() => setForm(null)}>Cancel</Button>
            <Button kind="gold" icon="save" onClick={handleSave} disabled={!form.date}>Save</Button>
          </div>
        </Card>
      )}
    </div>
  );
}

// ── Gym Availability tab ──────────────────────────────────────────────────────

const GYM_ABBR = {
  'Providence ES':         'PES',
  'Daniels Run ES Gym #1': 'DR1',
  'Daniels Run ES Gym #2': 'DR2',
  'KJMS #1':               'KJ1',
  'KJMS #2':               'KJ2',
  'Fairfax HS':            'FHS',
};

function gymAbbr(name) {
  return GYM_ABBR[name] || name.slice(0, 4);
}

function startOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function daysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

// Returns Mon=0 … Sun=6 offset for calendar grid (ISO week starts Mon)
function calendarStartOffset(year, month) {
  const dow = new Date(year, month, 1).getDay(); // 0=Sun
  return (dow + 6) % 7; // convert so Mon=0
}

function GymAvailabilityTab({ permits, blackouts, season, seasonColor, games = [], practices = [] }) {
  const today = new Date();
  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedGyms, setSelectedGyms] = useState(null); // null = all

  const year  = viewDate.getFullYear();
  const month = viewDate.getMonth();

  // All unique gyms in permits
  const allGyms = useMemo(() => {
    const names = [...new Set(permits.map(p => p.gym_name).filter(Boolean))].sort();
    return names;
  }, [permits]);

  const activeGyms = selectedGyms ? allGyms.filter(g => selectedGyms.has(g)) : allGyms;

  const blackoutMap = useMemo(() => buildBlackoutMap(blackouts), [blackouts]);

  const permitsByGym = useMemo(() => {
    const map = {};
    permits.forEach(p => { (map[p.gym_name] = map[p.gym_name] || []).push(p); });
    return map;
  }, [permits]);

  // Build set of "iso||gymName" combos that have a scheduled game or practice
  const bookedSet = useMemo(() => {
    const set = new Set();
    games.forEach(g => {
      const d = parseGameDate(g);
      if (!d || !g.location || g.location === 'TBD') return;
      set.add(`${isoDate(d)}||${g.location}`);
    });
    practices.forEach(p => {
      const d = parsePracticeDate(p);
      if (!d || !p.gym) return;
      set.add(`${isoDate(d)}||${p.gym}`);
    });
    return set;
  }, [games, practices]);

  // Every permit row covering this gym on this date -- a gym can have more
  // than one (e.g. a weekday-evening permit and a separate Saturday one),
  // and callers need the actual time windows, not just a yes/no. Not
  // filtered by the season tab -- every permit already carries its own
  // start_date/end_date, so gating on `season` too just hides a permit
  // whenever the calendar is scrolled past the selected tab's own months.
  function permittedWindows(gymName, date) {
    const iso = isoDate(date);
    if (isFacilityClosed(blackoutMap, iso, gymName)) return [];
    const perms = permitsByGym[gymName] || [];
    const dayName = WEEK_DAYS[date.getDay()];
    return perms.filter(p =>
      (p.days || []).includes(dayName) &&
      (!p.start_date || iso >= p.start_date) &&
      (!p.end_date   || iso <= p.end_date)
    );
  }

  function isPermitted(gymName, date) {
    return permittedWindows(gymName, date).length > 0;
  }

  function windowsLabel(gymName, date) {
    return permittedWindows(gymName, date)
      .map(p => `${formatTime12h(p.start_time)}–${formatTime12h(p.end_time)}`)
      .join(', ');
  }

  function isBooked(gymName, date) {
    return bookedSet.has(`${isoDate(date)}||${gymName}`);
  }

  const numDays = daysInMonth(year, month);
  const offset  = calendarStartOffset(year, month); // Mon-based offset

  // Build 7-column grid cells (nulls for padding)
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= numDays; d++) cells.push(d);

  function prevMonth() { setViewDate(v => new Date(v.getFullYear(), v.getMonth() - 1, 1)); }
  function nextMonth() { setViewDate(v => new Date(v.getFullYear(), v.getMonth() + 1, 1)); }

  function toggleGym(gym) {
    setSelectedGyms(prev => {
      const base = prev ? new Set(prev) : new Set(allGyms);
      if (base.has(gym)) { base.delete(gym); } else { base.add(gym); }
      if (base.size === allGyms.length) return null; // all selected = reset to null
      return base;
    });
  }

  const todayIso = isoDate(today);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Month nav */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button onClick={prevMonth} style={navBtn}><Icon name="chevron-left"  size={18} /></button>
        <button onClick={nextMonth} style={navBtn}><Icon name="chevron-right" size={18} /></button>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: 20, textTransform: 'uppercase', color: 'var(--court-navy)' }}>
          {MONTH_NAMES[month]} {year}
        </span>
        <button onClick={() => setViewDate(new Date(today.getFullYear(), today.getMonth(), 1))} style={{ ...navBtn, padding: '5px 14px', fontSize: 12, fontWeight: 700 }}>Today</button>
      </div>

      {/* Gym selector pills */}
      {allGyms.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginRight: 4 }}>Filter:</span>
          <button
            onClick={() => setSelectedGyms(null)}
            style={{
              padding: '4px 13px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: `1.5px solid ${!selectedGyms ? 'var(--court-navy)' : 'var(--border)'}`,
              background: !selectedGyms ? 'var(--court-navy)' : '#fff',
              color: !selectedGyms ? '#fff' : 'var(--fg)',
              fontFamily: 'var(--font-body)',
            }}>All gyms</button>
          {allGyms.map(gym => {
            const active = !selectedGyms || selectedGyms.has(gym);
            return (
              <button key={gym} onClick={() => toggleGym(gym)} style={{
                padding: '4px 13px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                border: `1.5px solid ${active ? seasonColor : 'var(--border)'}`,
                background: active ? `${seasonColor}18` : '#fff',
                color: active ? seasonColor : 'var(--fg-muted)',
                fontFamily: 'var(--font-body)',
              }}>{gym}</button>
            );
          })}
        </div>
      )}

      {/* Legend */}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <LegendItem color="rgba(31,138,91,0.2)"    border="#1F8A5B"  label="Permitted & open" />
        <LegendItem color="rgba(255,199,44,0.25)"  border="#C97B00"  label="Permitted but booked" />
        <LegendItem color="rgba(180,180,180,0.2)"  border="#aaa"     label="No permit this day" />
        <LegendItem color="rgba(200,16,46,0.12)"   border="#C8102E"  label="Blackout / school closed" />
      </div>

      {/* Calendar grid */}
      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 560 }}>
          {/* Day-of-week header */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3, marginBottom: 3 }}>
            {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => (
              <div key={d} style={{
                textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)',
                textTransform: 'uppercase', letterSpacing: '0.07em', padding: '4px 0',
              }}>{d}</div>
            ))}
          </div>

          {/* Date cells */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
            {cells.map((day, idx) => {
              if (!day) {
                return <div key={`pad-${idx}`} style={{ background: 'transparent', minHeight: 100 }} />;
              }
              const cellDate = new Date(year, month, day);
              const iso      = isoDate(cellDate);
              const isBlackout = isAllClosed(blackoutMap, iso);
              const isToday    = iso === todayIso;

              const permittedGyms    = activeGyms.filter(g =>  isPermitted(g, cellDate) && !isBooked(g, cellDate));
              const bookedGyms      = activeGyms.filter(g =>  isPermitted(g, cellDate) &&  isBooked(g, cellDate));
              const unpermittedGyms = activeGyms.filter(g => !isPermitted(g, cellDate));

              return (
                <div key={iso} style={{
                  border: `1.5px solid ${isToday ? seasonColor : isBlackout ? '#C8102E' : 'var(--border)'}`,
                  borderRadius: 8,
                  padding: '6px 6px 5px',
                  minHeight: 100,
                  background: isBlackout
                    ? 'rgba(200,16,46,0.07)'
                    : isToday ? 'rgba(255,199,44,0.10)' : '#fff',
                  display: 'flex', flexDirection: 'column', gap: 3,
                  position: 'relative',
                }}>
                  {/* Day number */}
                  <div style={{
                    fontFamily: 'var(--font-display)', fontSize: 15,
                    color: isToday ? seasonColor : isBlackout ? '#C8102E' : 'var(--court-navy)',
                    fontWeight: isToday ? 900 : 700, lineHeight: 1, marginBottom: 3,
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  }}>
                    <span>{day}</span>
                    {isBlackout && <span style={{ fontSize: 11, color: '#C8102E', fontWeight: 700 }}>✕</span>}
                  </div>

                  {/* Gym chips: open / booked / no permit -- each shows its
                      actual permitted time window, not just a yes/no */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {permittedGyms.map(g => (
                      <div key={g} title={`${g} — permitted & open`} style={{
                        fontSize: 10, fontWeight: 700, fontFamily: 'var(--font-body)',
                        padding: '1px 5px', borderRadius: 4,
                        background: 'rgba(31,138,91,0.18)', color: '#1F8A5B',
                        border: '1px solid rgba(31,138,91,0.35)',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>{gymAbbr(g)} {windowsLabel(g, cellDate)}</div>
                    ))}
                    {bookedGyms.map(g => (
                      <div key={g} title={`${g} — permitted but already scheduled`} style={{
                        fontSize: 10, fontWeight: 700, fontFamily: 'var(--font-body)',
                        padding: '1px 5px', borderRadius: 4,
                        background: 'rgba(255,199,44,0.25)', color: '#C97B00',
                        border: '1px solid rgba(201,123,0,0.45)',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>{gymAbbr(g)} {windowsLabel(g, cellDate)} ●</div>
                    ))}
                    {!isBlackout && unpermittedGyms.map(g => (
                      <div key={g} title={`${g} — no permit`} style={{
                        fontSize: 10, fontWeight: 700, fontFamily: 'var(--font-body)',
                        padding: '1px 5px', borderRadius: 4,
                        background: 'rgba(180,180,180,0.18)', color: '#999',
                        border: '1px solid rgba(180,180,180,0.35)',
                        whiteSpace: 'nowrap',
                      }}>{gymAbbr(g)}</div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {allGyms.length === 0 && (
        <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--fg-muted)', fontSize: 14 }}>
          <Icon name="check-circle" size={32} color="var(--border)" /><br /><br />
          No gym permits found. Add permits in the Gym Permits tab first.
        </div>
      )}
    </div>
  );
}

// ── Shared helpers ────────────────────────────────────────────────────────────

function MField({ label, children }) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--fg-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 5 }}>{label}</div>
      {children}
    </div>
  );
}

const inputStyle = {
  width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)',
  fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--fg)', outline: 'none',
  background: 'var(--bone)', boxSizing: 'border-box',
};
const navBtn = { background: '#fff', border: '1px solid var(--border)', borderRadius: 8, padding: '5px 9px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' };
const thStyle = { background: '#F8F9FA', border: '1px solid var(--border)', padding: '8px 6px', fontSize: 12, fontFamily: 'var(--font-body)' };
const tdStyle = { border: '1px solid var(--border)', padding: '6px 5px', minWidth: 90, minHeight: 56 };
const iconBtn  = { background: 'transparent', border: '1px solid var(--border)', borderRadius: 6, padding: '5px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center' };
