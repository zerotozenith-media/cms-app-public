import { Fragment, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { WeeklyReview } from './WeeklyReview';
import {
  bulkSummary, dayText, refusal, useDecide, useEligible, useFollowUpAccess, useLapsed, useLapsedDecide, useLapsedMany,
  useReviewList, useReviewOverview, useShepherdPeople, whenText, type LapsedRow, type TaskRow,
} from '../../api/accountability';
import { useLocations } from '../../api/locations';
import { CancelTaskModal, ChangeDueForm, Modal, taskTitle } from '../../components/accountability/TaskModals';
import { BulkBar, DeleteTasksModal, type Ticked } from '../../components/accountability/BulkActions';
import { HelpMark } from '../../components/ui/HelpMark';
import { Skeleton } from '../../components/ui/Skeleton';

const CHOICES: [string, string][] = [['accept', 'Accept'], ['hand-on', 'Hand to another shepherd'], ['take', 'Take it myself'], ['ask', 'Ask the shepherd']];

function monthsBack(n: number) {
  const out: { v: string; l: string }[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 0; i < n; i++) {
    out.push({ v: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, l: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) });
    d.setMonth(d.getMonth() - 1);
  }
  return out;
}

function pctBadge(v: number | null, target: number) {
  if (v === null) return <span className="muted">None due</span>;
  return <span className={`badge ${v >= target ? 'green' : 'amber'}`}>{v}%</span>;
}

function ReviewItem({ t, compact, isAdmin }: { t: TaskRow; compact?: boolean; isAdmin?: boolean }) {
  const decide = useDecide();
  const [choice, setChoice] = useState('');
  const [note, setNote] = useState('');
  const [to, setTo] = useState('');
  const [err, setErr] = useState('');
  const [more, setMore] = useState<'' | 'due' | 'cancel' | 'delete'>('');
  const eligible = useEligible(t.type, t.id, choice === 'hand-on');
  const link = t.type === 'member' ? `/members/${t.person_id}` : `/newcomers/${t.person_id}`;

  async function confirm() {
    setErr('');
    try {
      await decide.mutateAsync({ type: t.type, id: t.id, choice, note, handed_to: to ? Number(to) : undefined });
      setChoice('');
    } catch (e) { setErr(refusal(e, 'The decision could not be saved.')); }
  }

  return (
    <div className={compact ? 'fa-person' : 'card fu-card fa-person'}>
      {!compact && <><div className="fa-person-head"><Link to={link} className="fa-name">{t.person}</Link><span className="badge gray">{t.person_kind}</span></div>
      <div style={{ fontSize: '.86rem', margin: '4px 0' }}>{taskTitle(t)}</div></>}
      <div className="muted" style={{ fontSize: '.8rem' }}>
        Shepherd: {t.escalation === 'no-shepherd' ? 'none. Given to you until a shepherd is chosen' : t.shepherd || 'none'}
        {t.shepherd_late_this_quarter ? `, ${t.shepherd_late_this_quarter} late task${t.shepherd_late_this_quarter === 1 ? '' : 's'} this quarter` : ''}
      </div>
      {t.reason ? (
        <div className="fa-reason-box"><b>Reason:</b> {t.reason.reason}.{t.reason.note ? ` "${t.reason.note}"` : ''} New date {dayText(t.reason.new_date)}.</div>
      ) : t.escalation === 'needs-coordinator' ? (
        <div className="fa-reason-box"><b>Needs you:</b> {t.result_note || 'The shepherd asked for your help.'}</div>
      ) : t.escalation === 'attempts' ? (
        <div style={{ marginTop: 8, fontSize: '.82rem' }}><span className="badge amber">{t.attempts.length} attempts, could not reach</span>
          <div className="muted" style={{ marginTop: 4 }}>{t.attempts.map((a) => `${a.method} ${whenText(a.at)}`).join(', ')}</div></div>
      ) : t.needs_reason ? (
        <div style={{ marginTop: 8 }}><span className="badge red">No reason given</span> <span className="muted" style={{ fontSize: '.8rem' }}>Was due {whenText(t.due_at)}</span></div>
      ) : null}
      {t.last_choice && <div className="fa-choice">Last decision: {t.last_choice.choice}{t.last_choice.note ? `. "${t.last_choice.note}"` : ''}</div>}
      {t.decide_by && <div style={{ fontSize: '.8rem', marginTop: 6 }}><b>Decide by {whenText(t.decide_by)}</b></div>}
      <div className="fa-choices">
        {CHOICES.map(([k, l]) => (
          <button key={k} className={`btn sm${choice === k ? '' : ' outline'}`} onClick={() => { setChoice(choice === k ? '' : k); setErr(''); }}
            disabled={k === 'accept' && !t.reason} title={k === 'accept' && !t.reason ? 'There is no reason to accept yet' : undefined}>{l}</button>
        ))}
      </div>
      {choice === 'hand-on' && (
        <div className="field" style={{ marginTop: 10 }}>
          <label htmlFor={`ho-${t.id}`}>Hand this task to<HelpMark topic="faHandOn" /></label>
          <select id={`ho-${t.id}`} className="selectbox" style={{ width: '100%' }} value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Choose a shepherd</option>
            {(eligible.data?.results ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          {eligible.data && <div className="muted fr-note">{eligible.data.why}{!eligible.data.results.length && ' Nobody suitable is free, so take it yourself or ask the shepherd.'}</div>}
        </div>
      )}
      {(choice === 'ask' || choice === 'take' || choice === 'accept') && (
        <div className="field" style={{ marginTop: 10 }}>
          <label htmlFor={`dn-${t.id}`}>{choice === 'ask' ? 'Your question to the shepherd' : 'Note (optional)'}</label>
          <input id={`dn-${t.id}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder={choice === 'ask' ? "For example: did you try her husband's number?" : ''} />
        </div>
      )}
      {choice && (
        <div className="form-actions-row" style={{ marginTop: 8 }}>
          <button className="btn sm" onClick={confirm} disabled={decide.isPending || (choice === 'hand-on' && !to)}>Confirm</button>
          <button className="btn sm ghost" onClick={() => setChoice('')}>Cancel</button>
        </div>
      )}
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className="fa-more">
        <button className="linkish" onClick={() => setMore(more === 'due' ? '' : 'due')}>Change due time</button>
        <button className="linkish" onClick={() => setMore('cancel')}>Cancel task</button>
        {isAdmin && <button className="linkish" style={{ color: 'var(--red)' }} onClick={() => setMore('delete')}>Delete task</button>}
      </div>
      {more === 'due' && <ChangeDueForm task={t} onClose={() => setMore('')} />}
      {more === 'cancel' && <CancelTaskModal task={t} onClose={() => setMore('')} />}
      {more === 'delete' && <DeleteTasksModal ticked={[{ ref: { type: t.type, id: t.id }, label: `${t.person}: ${taskTitle(t)}` }]}
        onClose={() => setMore('')} onDone={() => undefined} />}
    </div>
  );
}

type Why = 'none' | 'reason' | 'attempts' | 'needs' | 'no-shepherd';
const WHY: Record<Why, [string, string]> = {
  none: ['red', 'No reason given'], reason: ['blue', 'Reason given'], attempts: ['amber', 'Could not reach'],
  needs: ['amber', 'Needs you'], 'no-shepherd': ['gray', 'No shepherd'],
};
function whyOf(t: TaskRow): Why {
  if (t.reason) return 'reason';
  if (t.escalation === 'needs-coordinator') return 'needs';
  if (t.escalation === 'attempts') return 'attempts';
  if (t.escalation === 'no-shepherd') return 'no-shepherd';
  return 'none';
}
const key = (t: { type: string; id: number }) => `${t.type}-${t.id}`;
const short = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Bahrain' }) : '';

/** The Review list as rows with filters and tick boxes (13 November 2026,
 *  demo 1). Open on a row shows the usual choices for that one task. */
function ReviewList({ rows, isAdmin }: { rows: TaskRow[]; isAdmin: boolean }) {
  const [q, setQ] = useState('');
  const [shep, setShep] = useState('');
  const [why, setWhy] = useState('');
  const [kind, setKind] = useState('');
  const [showF, setShowF] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const shepherds = useMemo(() => [...new Set(rows.map((r) => r.shepherd).filter(Boolean))].sort(), [rows]);
  const shown = rows.filter((t) => (!q || t.person.toLowerCase().includes(q.trim().toLowerCase()))
    && (!shep || (shep === '-' ? !t.shepherd : t.shepherd === shep)) && (!why || whyOf(t) === why) && (!kind || t.type === kind));
  const live = new Set(rows.map(key));
  const ticked: Ticked[] = rows.filter((t) => sel.has(key(t)) && live.has(key(t)))
    .map((t) => ({ ref: { type: t.type, id: t.id }, label: `${t.person}: ${taskTitle(t)}`, hasReason: !!t.reason }));
  const allOn = shown.length > 0 && shown.every((t) => sel.has(key(t)));
  const toggle = (k: string) => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const toggleAll = () => setSel((s) => { const n = new Set(s); shown.forEach((t) => (allOn ? n.delete(key(t)) : n.add(key(t)))); return n; });
  const filtered = !!(q || shep || why || kind);
  return (
    <div className={ticked.length ? 'rv-has-bar' : ''}>
      <div className={`rv-filters${showF ? ' open' : ''}`}>
        <input type="search" placeholder="Search by name" aria-label="Search by name" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn sm outline rv-fbtn" onClick={() => setShowF(!showF)} aria-expanded={showF}>Filters{[shep, why, kind].filter(Boolean).length ? ` (${[shep, why, kind].filter(Boolean).length})` : ''}</button>
        <select className="selectbox" aria-label="Shepherd" value={shep} onChange={(e) => setShep(e.target.value)}>
          <option value="">All shepherds</option>{shepherds.map((s) => <option key={s} value={s}>{s}</option>)}<option value="-">No shepherd</option>
        </select>
        <select className="selectbox" aria-label="Why it is on the list" value={why} onChange={(e) => setWhy(e.target.value)}>
          <option value="">All reasons on the list</option>
          {(Object.keys(WHY) as Why[]).map((w) => <option key={w} value={w}>{WHY[w][1]}</option>)}
        </select>
        <select className="selectbox" aria-label="Members or newcomers" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Members and newcomers</option><option value="member">Members only</option><option value="newcomer">Newcomers only</option>
        </select>
        <span className="rv-count">{filtered ? `${shown.length} of ${rows.length}` : rows.length} on the list<HelpMark topic="faReviewList" /></span>
      </div>
      <BulkBar ticked={ticked} actions={['hand-on', 'take', 'accept', 'cancel', 'delete']} isAdmin={isAdmin} onClear={() => setSel(new Set())} />
      <div className="rv-list">
        <div className="rv-head"><input type="checkbox" className="bk-tick" aria-label="Select all shown" checked={allOn} onChange={toggleAll} />
          <div>Person</div><div>Task</div><div>Shepherd</div><div>On the list for</div><div>Decide by</div><div /></div>
        {!shown.length && <div className="rv-empty">{filtered ? 'Nothing matches these filters.' : 'Nothing on the Review list. Every late task has been decided.'}</div>}
        {shown.map((t) => {
          const k = key(t); const [c, w] = WHY[whyOf(t)];
          return (
            <div key={k} className={`rv-row${sel.has(k) ? ' sel' : ''}`}>
              <input type="checkbox" className="bk-tick" aria-label={`Select ${t.person}`} checked={sel.has(k)} onChange={() => toggle(k)} />
              <div className="rv-name"><Link to={t.type === 'member' ? `/members/${t.person_id}` : `/newcomers/${t.person_id}`}>{t.person}</Link>
                <span className="rv-kind">{t.type === 'member' ? 'Member' : 'Newcomer'}</span></div>
              <div>{taskTitle(t)}</div>
              <div><span className="rv-lbl muted">Shepherd: </span>{t.escalation === 'no-shepherd' || !t.shepherd ? 'None' : t.shepherd}
                {t.shepherd_late_this_quarter ? <span className="rv-sub">{t.shepherd_late_this_quarter} late this quarter</span> : null}</div>
              <div><span className={`badge ${c}`}>{w}</span></div>
              <div style={{ fontSize: '.82rem' }}><span className="rv-lbl muted">Decide by </span>{short(t.decide_by)}</div>
              <div><button className="rv-open" onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k}>{open === k ? 'Close' : 'Open'}</button></div>
              {open === k && <div className="rv-detail"><ReviewItem t={t} compact isAdmin={isAdmin} /></div>}
            </div>
          );
        })}
      </div>
      {rows.length > 0 && <p className="muted" style={{ fontSize: '.78rem', marginTop: 8 }}>A decision not made by its date goes to the administrators with an alert.</p>}
    </div>
  );
}

/** Follow up again or mark as left for several people at once. */
function LapsedBulk({ people, onClear }: { people: LapsedRow[]; onClear: () => void }) {
  const many = useLapsedMany();
  const [choice, setChoice] = useState<'' | 'again' | 'left'>('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const n = people.length;
  async function go() {
    if (!choice) return;
    setErr('');
    try {
      const r = await many.mutateAsync({ items: people.map((p) => ({ kind: p.kind, id: p.id })), choice, note });
      setMsg(bulkSummary(r)); setChoice(''); setNote(''); onClear();
    } catch (e) { setErr(refusal(e, 'Nothing was changed. Try again.')); }
  }
  if (!n) return msg ? <p className="fr-done bk-msg" role="status">{msg} <button className="linkish" onClick={() => setMsg('')}>Close</button></p> : null;
  return (
    <>
      <div className="bk-bar" role="region" aria-label="Actions for the ticked people">
        <b>{n} selected</b>
        <button className="btn sm bk-act" onClick={() => setChoice('again')}>Follow up again</button>
        <button className="btn sm bk-act" onClick={() => setChoice('left')}>Mark as left</button>
        <select className="selectbox bk-choose" aria-label="Choose action" value="" onChange={(e) => setChoice(e.target.value as 'again' | 'left')}>
          <option value="">Choose action</option><option value="again">Follow up again</option><option value="left">Mark as left</option>
        </select>
        <button className="linkish bk-clear" onClick={onClear}>Clear selection</button>
        <span className="bk-note">Mark as left sets Left the church for members and Not Interested for newcomers. One note covers them all.</span>
      </div>
      {choice && (
        <Modal label={choice === 'again' ? 'Follow up again' : 'Mark as left'} onClose={() => setChoice('')}>
          <h3 style={{ margin: '0 0 6px' }}>{choice === 'again' ? `Follow up again for ${n} ${n === 1 ? 'person' : 'people'}?` : `Mark ${n} ${n === 1 ? 'person' : 'people'} as left?`}</h3>
          <p className="muted" style={{ fontSize: '.84rem', margin: '0 0 10px' }}>
            {choice === 'again' ? 'Their next missed service makes a task for their shepherd again. Misses before today no longer count.'
              : 'Members become Left the church and newcomers Not Interested, and their open tasks close. Each can be changed back on their record.'}</p>
          <div className="field"><label htmlFor="lp-note">Note (optional)</label><input id="lp-note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          {err && <p className="form-error" role="alert">{err}</p>}
          <div className="form-actions-row">
            <button className="btn sm" onClick={go} disabled={many.isPending}>Confirm</button>
            <button className="btn sm ghost" onClick={() => setChoice('')}>Cancel</button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Someone Lapsed (13 November 2026): follow up again, or mark as left. */
function LapsedItem({ p, ticked, onTick }: { p: LapsedRow; ticked: boolean; onTick: () => void }) {
  const decide = useLapsedDecide();
  const [choice, setChoice] = useState<'' | 'again' | 'left'>('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  async function confirm() {
    if (!choice) return;
    setErr('');
    try { await decide.mutateAsync({ kind: p.kind, id: p.id, choice, note }); }
    catch (e) { setErr(refusal(e, 'The decision could not be saved.')); }
  }
  return (
    <div className={`card fu-card fa-person${ticked ? ' bk-on' : ''}`}>
      <div className="fa-person-head"><input type="checkbox" className="bk-tick" aria-label={`Select ${p.name}`} checked={ticked} onChange={onTick} />
        <Link to={p.link} className="fa-name">{p.name}</Link><span className="badge gray">{p.kind === 'member' ? 'Member' : 'Newcomer'}</span></div>
      <div style={{ fontSize: '.86rem', margin: '4px 0' }}>Lapsed since {dayText(p.since)}, after missing {p.meeting} {p.run > 0 ? `${p.run} times` : 'several times'} in a row</div>
      <div className="muted" style={{ fontSize: '.8rem' }}>Shepherd: {p.shepherd || 'none'}{p.location ? `. ${p.location}` : ''}</div>
      <div className="fa-choices">
        <button className={`btn sm${choice === 'again' ? '' : ' outline'}`} onClick={() => { setChoice(choice === 'again' ? '' : 'again'); setErr(''); }}>Follow up again</button>
        <button className={`btn sm${choice === 'left' ? '' : ' outline'}`} onClick={() => { setChoice(choice === 'left' ? '' : 'left'); setErr(''); }}>{p.left_label}</button>
      </div>
      {choice && (
        <>
          <p className="muted fr-note" style={{ marginTop: 8 }}>
            {choice === 'again'
              ? 'Their next missed service makes a task for their shepherd again. Misses before today no longer count.'
              : p.kind === 'member'
                ? 'Their status changes to Left the church and any open tasks close. You can change it back on their record.'
                : 'Their stage changes to Not Interested and any open tasks close. You can change it back on their record.'}
          </p>
          <div className="field" style={{ marginTop: 6 }}>
            <label htmlFor={`ln-${p.kind}-${p.id}`}>Note (optional)</label>
            <input id={`ln-${p.kind}-${p.id}`} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder={choice === 'again' ? 'For example: plans to come back' : 'For example: joined another church'} />
          </div>
          <div className="form-actions-row" style={{ marginTop: 8 }}>
            <button className="btn sm" onClick={confirm} disabled={decide.isPending}>Confirm</button>
            <button className="btn sm ghost" onClick={() => setChoice('')}>Cancel</button>
          </div>
        </>
      )}
      {err && <p className="form-error" role="alert">{err}</p>}
    </div>
  );
}

function ShepherdRows({ id, location }: { id: number; location: string | null }) {
  const { data } = useShepherdPeople(id, location);
  if (!data) return <Skeleton shape="rows" rows={2} />;
  if (!data.length) return <div className="muted" style={{ fontSize: '.84rem' }}>Nobody assigned yet.</div>;
  return (
    <>
      {data.map((p) => (
        <div key={`${p.type}-${p.id}`} className="person-row" style={{ fontSize: '.84rem' }}>
          <span><Link to={p.type === 'member' ? `/members/${p.id}` : `/newcomers/${p.id}`}><b>{p.person}</b></Link> <span className="muted">{p.label}</span></span>
          <span className={`badge ${p.tone}`}>{p.status}</span>
        </div>
      ))}
      <Link to={`/follow-up?shepherd=${id}`} className="linkish">Open this shepherd's list</Link>
    </>
  );
}

/**
 * Follow-up Review (26 October 2026, plan demos 10 to 12): the
 * measures against the targets, every shepherd's people and record, and
 * the Review list of late tasks with the four choices.
 */
export function FollowUpReviewPage() {
  const { data: access } = useFollowUpAccess();
  const { data: locations } = useLocations();
  // The section comes from the Follow-up Review menu (20 November 2026).
  const [params] = useSearchParams();
  const tab = ((['overview', 'review', 'lapsed', 'weekly'] as const).find((t) => t === params.get('tab')) ?? 'review');
  const [location, setLocation] = useState<string>('');
  const months = monthsBack(12);
  const [month, setMonth] = useState(months[0].v);
  const [open, setOpen] = useState<number | null>(null);
  const loc = access?.coverage ?? (location || null);
  const { data: ov, error: ovErr } = useReviewOverview(loc, month);
  const { data: review, isLoading } = useReviewList(loc);
  const { data: lapsed, isLoading: lapsedLoading } = useLapsed(loc);
  const [lapsedSel, setLapsedSel] = useState<Set<string>>(new Set());
  const lapsedTicked = (lapsed ?? []).filter((p) => lapsedSel.has(`${p.kind}-${p.id}`));
  const lapsedAll = (lapsed ?? []).length > 0 && (lapsed ?? []).every((p) => lapsedSel.has(`${p.kind}-${p.id}`));

  if (access && !access.can_review) {
    return <div className="card"><div className="empty">The Follow-up Review page is for Follow-up Coordinators and administrators. Ask an administrator to tick Follow-up Coordinator on your account in Admin, Users.</div></div>;
  }
  const monthName = months.find((m) => m.v === month)?.l.split(' ')[0];

  return (
    <>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: '.86rem', fontWeight: 600 }}>
          {tab === 'review' && review && `${review.length} on the Review list`}
          {tab === 'lapsed' && lapsed && `${lapsed.length} Lapsed`}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {access && !access.coverage ? (
            <select className="selectbox" aria-label="Location" value={location} onChange={(e) => setLocation(e.target.value)}>
              <option value="">All locations</option>
              {(locations ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          ) : access && <span className="badge blue">{access.coverage_name}</span>}
          {tab === 'overview' && (
            <select className="selectbox" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
            </select>
          )}
        </div>
      </div>

      {tab === 'weekly' && <WeeklyReview location={loc} />}

      {tab === 'review' && <>
        {isLoading && <div className="card"><Skeleton shape="list" /></div>}
        {review && <ReviewList rows={review} isAdmin={!!access?.is_administrator} />}
      </>}

      {tab === 'lapsed' && <>
        <p className="muted" style={{ fontSize: '.84rem', margin: '0 0 10px' }}>
          People who missed the same meeting several times in a row. No more tasks are made for them until you decide, or until they are ticked present at a service.<HelpMark topic="faLapsed" />
        </p>
        {lapsedLoading && <div className="card"><Skeleton shape="list" /></div>}
        {lapsed && lapsed.length === 0 && <div className="card"><div className="empty">Nobody is Lapsed.</div></div>}
        {lapsed && lapsed.length > 0 && (
          <label className="bk-selall"><input type="checkbox" className="bk-tick" checked={lapsedAll}
            onChange={() => setLapsedSel(lapsedAll ? new Set() : new Set(lapsed.map((p) => `${p.kind}-${p.id}`)))} />Select all</label>
        )}
        <LapsedBulk people={lapsedTicked} onClear={() => setLapsedSel(new Set())} />
        <div className={lapsedTicked.length ? 'rv-has-bar' : ''}>
          {(lapsed ?? []).map((p) => <LapsedItem key={`${p.kind}-${p.id}`} p={p} ticked={lapsedSel.has(`${p.kind}-${p.id}`)}
            onTick={() => setLapsedSel((s) => { const n = new Set(s); const k = `${p.kind}-${p.id}`; if (n.has(k)) n.delete(k); else n.add(k); return n; })} />)}
        </div>
      </>}

      {tab === 'overview' && <>
        {ovErr && <p className="form-error" role="alert">{refusal(ovErr, 'The overview could not be loaded.')}</p>}
        {!ov && !ovErr && <div className="card"><Skeleton shape="rows" rows={6} /></div>}
        {ov && <>
          <div className="statcard fa-stats">
            <div className="stat"><div className="label">Open tasks</div><div className="value">{ov.stats.open}</div></div>
            <div className="stat"><div className="label">On your Review list</div><div className="value" style={{ color: 'var(--amber)' }}>{ov.stats.review}</div></div>
            <div className="stat"><div className="label">Late, no reason</div><div className="value" style={{ color: ov.stats.late_no_reason ? 'var(--red)' : undefined }}>{ov.stats.late_no_reason}</div><div className="muted" style={{ fontSize: '.78rem' }}>target 0</div></div>
            <div className="stat"><div className="label">Away</div><div className="value">{ov.stats.away}</div><div className="muted" style={{ fontSize: '.78rem' }}>no tasks made</div></div>
            <div className="stat"><div className="label">Names not taken</div><div className="value" style={{ color: ov.stats.names_not_taken ? 'var(--red)' : 'var(--green)' }}>{ov.stats.names_not_taken}</div></div>
          </div>

          <div className="card section-gap">
            <h3 style={{ margin: '0 0 8px' }}>Measures for {monthName}<HelpMark topic="faMeasures" /></h3>
            <div className="fa-measures">
              <div><div className="fa-m-label">On time</div><div className="fa-m-val">{pctBadge(ov.measures.on_time, ov.targets.on_time)}</div><div className="muted fr-note">target {ov.targets.on_time}%, {ov.measures.due} due</div></div>
              <div><div className="fa-m-label">First contact</div><div className="fa-m-val">{ov.measures.first_contact_hours === null ? <span className="muted">None yet</span> : <span className={`badge ${ov.measures.first_contact_hours <= ov.targets.first_contact_hours ? 'green' : 'amber'}`}>{ov.measures.first_contact_hours} hours</span>}</div><div className="muted fr-note">target {ov.targets.first_contact_hours} hours</div></div>
              <div><div className="fa-m-label">Reached</div><div className="fa-m-val">{pctBadge(ov.measures.reached, ov.targets.reached)}</div><div className="muted fr-note">target {ov.targets.reached}%</div></div>
              <div><div className="fa-m-label">Late with no reason</div><div className="fa-m-val"><span className={`badge ${ov.measures.late_no_reason ? 'red' : 'green'}`}>{ov.measures.late_no_reason}</span></div><div className="muted fr-note">target 0</div></div>
              <div><div className="fa-m-label">{ov.targets.run_at} in a row or more</div><div className="fa-m-val"><span className="badge blue">{ov.measures.run}</span></div><div className="muted fr-note">each has your visit task</div></div>
            </div>
          </div>

          <div className="card section-gap">
            <h3 style={{ margin: '0 0 8px' }}>Shepherds<HelpMark topic="faShepherds" /></h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="cardtable">
                <thead><tr><th>Shepherd</th><th>People</th><th>Open tasks</th><th>On time</th><th>Reached</th><th>Late, no reason</th></tr></thead>
                <tbody>
                  {ov.shepherds.map((s) => (
                    <Fragment key={s.id}>
                      <tr className="fa-srow" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
                        <td data-label="Shepherd"><b>{s.name}</b> <span aria-hidden="true">{open === s.id ? '▴' : '▾'}</span></td>
                        <td data-label="People"><span className={s.people > s.limit ? 'badge amber' : ''}>{s.people} of {s.limit}</span></td>
                        <td data-label="Open tasks">{s.open}</td>
                        <td data-label="On time">{pctBadge(s.on_time, ov.targets.on_time)}</td>
                        <td data-label="Reached">{pctBadge(s.reached, ov.targets.reached)}</td>
                        <td data-label="Late, no reason">{s.late_no_reason ? <span className="badge red">{s.late_no_reason}</span> : 0}</td>
                      </tr>
                      {open === s.id && <tr className="fa-open"><td colSpan={6}><ShepherdRows id={s.id} location={loc} /></td></tr>}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              {!ov.shepherds.length && <div className="empty">No shepherds yet. Tick Can shepherd others on accounts in Admin, Users.</div>}
            </div>
          </div>

          {ov.away.length > 0 && (
            <div className="card section-gap">
              <h3 style={{ margin: '0 0 6px' }}>Away</h3>
              {ov.away.map((a) => (
                <div key={`${a.type}-${a.id}`} className="person-row" style={{ fontSize: '.86rem' }}>
                  <span><b>{a.person}</b> <span className="muted">{a.shepherd ? `Shepherd ${a.shepherd}` : 'No shepherd'}</span></span>
                  <span className="muted">{a.away_from ? `${dayText(a.away_from)} to ` : ''}{dayText(a.away_to)}{a.reason ? `, ${a.reason.toLowerCase()}` : ''}</span>
                </div>
              ))}
            </div>
          )}
          {ov.names_not_taken.length > 0 && (
            <div className="card section-gap">
              <h3 style={{ margin: '0 0 6px' }}>Names not taken</h3>
              {ov.names_not_taken.map((s) => (
                <div key={s.id} className="person-row" style={{ fontSize: '.86rem' }}>
                  <span>{s.name}</span><Link className="btn sm" to={`/attendance/${s.id}`}>Tick names</Link>
                </div>
              ))}
            </div>
          )}
        </>}
      </>}
    </>
  );
}
