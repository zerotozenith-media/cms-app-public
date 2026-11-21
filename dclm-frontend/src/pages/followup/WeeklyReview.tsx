import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { refusal } from '../../api/accountability';
import {
  downloadWeekExcel, longDay, shiftWeek, useSaveWeekNote, useShepherdWeek, useWeekOutcome, useWeekOverview, weekRange,
  type ShepherdWeek, type WeekFigures, type WeekNote, type WeekShepherd,
} from '../../api/weekly';
import { HelpMark } from '../../components/ui/HelpMark';
import { Skeleton } from '../../components/ui/Skeleton';

/**
 * Weekly Review (approved 20 November 2026). The Follow-up Coordinator
 * goes through each shepherd's week at the House Caring Fellowship
 * meeting: what was due, done, and why not, then what the meeting agrees.
 * Meeting mode shows one shepherd at a time.
 */
export function WeeklyReview({ location }: { location: string | null }) {
  const [weekEnd, setWeekEnd] = useState('');
  const { data, error, isFetching } = useWeekOverview(weekEnd, location);
  const [open, setOpen] = useState<number | null>(null);
  const [meeting, setMeeting] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = weekEnd || data?.week_end || '';

  if (error) return <p className="form-error" role="alert">{refusal(error, 'The Weekly Review could not be loaded.')}</p>;
  if (!data) return <div className="card"><Skeleton shape="rows" rows={6} /></div>;

  const list = data.shepherds;
  async function excel() {
    setErr(''); setBusy(true);
    try { await downloadWeekExcel(end, location); } catch (e) { setErr(refusal(e, 'The Excel file could not be made.')); }
    setBusy(false);
  }

  if (meeting !== null && list[meeting]) {
    return (
      <MeetingMode list={list} index={meeting} weekEnd={end} location={location} weekText={longDay(data.week_end)}
        onGo={setMeeting} onEnd={() => setMeeting(null)} />
    );
  }

  return (
    <div className={isFetching ? 'wr-loading' : ''}>
      <div className="wr-bar">
        <div className="wr-week" role="group" aria-label="Week">
          <button type="button" aria-label="Previous week" onClick={() => { setOpen(null); setWeekEnd(shiftWeek(end, -1)); }}>‹</button>
          <b>Week to {longDay(data.week_end)}</b>
          <button type="button" aria-label="Next week" onClick={() => { setOpen(null); setWeekEnd(shiftWeek(end, 1)); }}>›</button>
        </div>
        <span className="wr-grow" />
        <button type="button" className="btn sm outline wr-hide-ph" onClick={() => window.print()}>Print</button>
        <button type="button" className="btn sm outline wr-hide-ph" onClick={excel} disabled={busy}>Excel</button>
        <button type="button" className="btn sm" onClick={() => setMeeting(0)} disabled={!list.length}
          title={list.length ? undefined : 'No shepherd had follow-up tasks this week'}>Start meeting</button>
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      <p className="muted wr-range">{weekRange(data.week_start, data.week_end)}, up to the {data.meeting_day} meeting.<HelpMark topic="wrWeek" /></p>

      <div className="statcard wr-stats">
        <div className="statrow">
          <Stat label="Shepherds reviewed" value={`${data.totals.reviewed} of ${data.totals.shepherds}`} />
          <Stat label="Due this week" value={data.totals.due} />
          <Stat label="Done" value={data.totals.done} tone="g" />
          <Stat label="Reason given" value={data.totals.reason} tone="b" />
          <Stat label="No reason" value={data.totals.none} tone="r" />
          <Stat label="Overdue from before" value={data.totals.overdue} tone="a" />
        </div>
      </div>

      {list.length === 0 ? (
        <div className="card section-gap"><div className="empty">No follow-up tasks fell in this week. Use ‹ to look at an earlier week.</div></div>
      ) : (
        <div className="wr-table section-gap">
          <div className="wr-head" aria-hidden="true">
            <div>Shepherd</div><div>Due<HelpMark topic="wrDue" /></div><div>Done</div><div>Reason</div>
            <div>No reason<HelpMark topic="wrNoReason" /></div><div>Overdue<HelpMark topic="wrOverdue" /></div>
            <div>Agreed last time</div><div />
          </div>
          {list.map((s) => (
            <div key={s.id}>
              <ShepherdRow s={s} open={open === s.id} onToggle={() => setOpen(open === s.id ? null : s.id)} />
              {open === s.id && (
                <div className="wr-detail"><Detail id={s.id} weekEnd={end} location={location} /></div>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="muted wr-foot">The meeting day is set in Admin, Settings. Shepherds see their own week on My follow-up.</p>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: 'g' | 'b' | 'r' | 'a' }) {
  return <div className="stat"><div className="label">{label}</div><div className={`value${tone ? ` wr-${tone}` : ''}`}>{value}</div></div>;
}

function Agreed({ n }: { n: WeekNote | null }) {
  if (!n || !n.agreed) return <span className="muted">Nothing agreed</span>;
  return (
    <span>{n.agreed}{' '}
      {n.outcome === 'done' && <b className="wr-g">✓ done</b>}
      {n.outcome === 'not-done' && <b className="wr-r">✗ not done</b>}
      {!n.outcome && <span className="muted">(not marked yet)</span>}
    </span>
  );
}

function Figs({ f }: { f: WeekFigures }) {
  return (
    <>
      <div className="wr-fig"><b>{f.due}</b><span>Due</span></div>
      <div className="wr-fig"><b className="wr-g">{f.done}</b><span>Done</span></div>
      <div className="wr-fig"><b className="wr-b">{f.reason}</b><span>Reason</span></div>
      <div className="wr-fig"><b className="wr-r">{f.none}</b><span>No reason</span></div>
      <div className="wr-fig"><b className="wr-a">{f.overdue}</b><span>Overdue</span></div>
    </>
  );
}

function ShepherdRow({ s, open, onToggle }: { s: WeekShepherd; open: boolean; onToggle: () => void }) {
  return (
    <div className={`wr-row${open ? ' open' : ''}`}>
      <div className="c-n"><span className="nm">{s.name}</span><span className="sub">{s.people} {s.people === 1 ? 'person' : 'people'}</span></div>
      <div className="c-x num">{s.due}</div>
      <div className="c-x num wr-g">{s.done}</div>
      <div className="c-x num wr-b">{s.reason}</div>
      <div className="c-x num wr-r">{s.none}</div>
      <div className="c-x num wr-a">{s.overdue}</div>
      <div className="c-f"><Figs f={s} /></div>
      <div className="c-a"><span className="lbl">Agreed last time: </span><Agreed n={s.last} /></div>
      <div className="c-r">
        <span className={`wr-rev${s.note?.reviewed ? ' done' : ''}`}>{s.note?.reviewed ? '✓ Reviewed' : 'Not yet'}</span>
        <button type="button" className="btn sm outline" onClick={onToggle} aria-expanded={open}>{open ? 'Close' : 'Open'}</button>
      </div>
    </div>
  );
}

function Detail({ id, weekEnd, location, onReviewed }: { id: number; weekEnd: string; location: string | null; onReviewed?: () => void }) {
  const { data, error } = useShepherdWeek(id, weekEnd, location);
  if (error) return <p className="form-error" role="alert">{refusal(error, 'This week could not be loaded.')}</p>;
  if (!data) return <Skeleton shape="rows" rows={4} />;
  return <>
    <Tasks w={data} />
    <MeetingBoxes w={data} onReviewed={onReviewed} />
  </>;
}

function Tasks({ w }: { w: ShepherdWeek }) {
  if (!w.tasks.length) return <div className="empty">No follow-up tasks fell in this week.</div>;
  return (
    <table className="wr-tasks">
      <thead><tr><th>Person</th><th>Task</th><th>Due</th><th>What happened</th><th>Reason given</th><th /></tr></thead>
      <tbody>
        {w.tasks.map((t) => (
          <tr key={`${t.type}-${t.id}`}>
            <td><Link to={`/${t.type === 'member' ? 'members' : 'newcomers'}/${t.person_id}`}><b>{t.person}</b></Link><span className="k">{t.kind}</span></td>
            <td>{t.task}</td>
            <td data-l="Due">{t.due_text}</td>
            <td data-l="What happened">{t.happened}</td>
            <td data-l="Reason given">{t.reason || <span className="muted">None</span>}</td>
            <td><span className={`badge ${t.colour}`}>{t.label}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MeetingBoxes({ w, onReviewed }: { w: ShepherdWeek; onReviewed?: () => void }) {
  const save = useSaveWeekNote();
  const outcome = useWeekOutcome();
  const [text, setText] = useState(w.note?.agreed ?? '');
  const [saved, setSaved] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { setText(w.note?.agreed ?? ''); }, [w.note?.agreed, w.shepherd.id, w.week_end]);
  // Shown at once, then put back if the save fails.
  const [reviewed, setReviewed] = useState(!!w.note?.reviewed);
  useEffect(() => { setReviewed(!!w.note?.reviewed); }, [w.note?.reviewed, w.shepherd.id, w.week_end]);

  async function saveText() {
    if (text === (w.note?.agreed ?? '')) return;
    setErr('');
    try { await save.mutateAsync({ id: w.shepherd.id, week_end: w.week_end, agreed: text }); setSaved('Saved'); }
    catch (e) { setErr(refusal(e, 'What was agreed could not be saved. Try again.')); }
  }
  async function tick(v: boolean) {
    setErr(''); setReviewed(v);
    try {
      await save.mutateAsync({ id: w.shepherd.id, week_end: w.week_end, agreed: text, reviewed: v });
      if (v) onReviewed?.();
    } catch (e) { setReviewed(!v); setErr(refusal(e, 'The Reviewed tick could not be saved. Try again.')); }
  }
  async function mark(o: 'done' | 'not-done') {
    if (!w.last) return;
    setErr('');
    try { await outcome.mutateAsync({ id: w.shepherd.id, week_end: w.last.week_end, outcome: w.last.outcome === o ? '' : o }); }
    catch (e) { setErr(refusal(e, 'That could not be saved. Try again.')); }
  }

  return (
    <div className="wr-meet">
      <div className="wr-box">
        <h4>Agreed last time<HelpMark topic="wrAgreedLast" /></h4>
        {w.last ? <>
          <p className="wr-last">{w.last.agreed}</p>
          <p className="muted wr-small">At the meeting of {longDay(w.last.week_end)}{w.last.by ? `, recorded by ${w.last.by}` : ''}.</p>
          <div className="wr-actions" role="group" aria-label="Was it done?">
            <button type="button" className={`btn sm ${w.last.outcome === 'done' ? 'green' : 'outline'}`} onClick={() => mark('done')} aria-pressed={w.last.outcome === 'done'}>✓ Done</button>
            <button type="button" className={`btn sm ${w.last.outcome === 'not-done' ? 'red' : 'outline'}`} onClick={() => mark('not-done')} aria-pressed={w.last.outcome === 'not-done'}>✗ Not done</button>
          </div>
        </> : <p className="muted wr-small">Nothing was agreed at an earlier meeting.</p>}
      </div>
      <div className="wr-box">
        <h4><label htmlFor={`wr-agreed-${w.shepherd.id}`}>Agreed at this meeting</label><HelpMark topic="wrAgreedNow" /></h4>
        <textarea id={`wr-agreed-${w.shepherd.id}`} value={text} onChange={(e) => { setText(e.target.value); setSaved(''); }} onBlur={saveText}
          placeholder="For example: visit Faith on Saturday with a sister from the fellowship" maxLength={2000} />
        <div className="wr-actions">
          <label className="wr-check"><input type="checkbox" checked={reviewed} onChange={(e) => tick(e.target.checked)} /> Reviewed at this meeting</label>
          <button type="button" className="btn sm outline" onClick={saveText} disabled={save.isPending || text === (w.note?.agreed ?? '')}>Save</button>
          {saved && <span className="wr-saved" role="status">{saved}</span>}
        </div>
        <p className="muted wr-small">The shepherd sees this on My follow-up, unless switched off in Admin, Settings.</p>
        {err && <p className="form-error" role="alert">{err}</p>}
      </div>
    </div>
  );
}

function MeetingMode({ list, index, weekEnd, location, weekText, onGo, onEnd }: {
  list: WeekShepherd[]; index: number; weekEnd: string; location: string | null; weekText: string;
  onGo: (i: number) => void; onEnd: () => void;
}) {
  const s = list[index];
  const save = useSaveWeekNote();
  const { data } = useShepherdWeek(s.id, weekEnd, location);
  const last = index === list.length - 1;
  async function next() {
    if (data && !data.note?.reviewed) {
      try { await save.mutateAsync({ id: s.id, week_end: weekEnd, reviewed: true }); } catch { /* the tick shows the state */ }
    }
    if (last) onEnd(); else onGo(index + 1);
  }
  useEffect(() => { window.scrollTo({ top: 0 }); }, [index]);
  return (
    <div className="mm">
      <div className="mm-top"><span className="mm-of">Shepherd {index + 1} of {list.length}</span><span className="wr-grow" /><span className="badge gray">Week to {weekText}</span></div>
      <div className="mm-dots" aria-hidden="true">
        {list.map((x, k) => <span key={x.id} className={k === index ? 'c' : x.note?.reviewed ? 'd' : ''} />)}
      </div>
      <div className="mm-top"><span className="mm-who">{s.name}</span><span className="muted">{s.people} {s.people === 1 ? 'person' : 'people'} to shepherd</span></div>
      <div className="mm-figs">
        <div><b>{s.due}</b><span>Due this week</span></div>
        <div><b className="wr-g">{s.done}</b><span>Done</span></div>
        <div><b className="wr-b">{s.reason}</b><span>Reason given</span></div>
        <div><b className="wr-r">{s.none}</b><span>No reason</span></div>
        <div><b className="wr-a">{s.overdue}</b><span>Overdue from before</span></div>
      </div>
      {!data ? <Skeleton shape="rows" rows={4} /> : <><Tasks w={data} /><MeetingBoxes w={data} /></>}
      <div className="mm-nav">
        <button type="button" className="btn sm outline" onClick={() => onGo(index - 1)} disabled={index === 0}>‹ Previous</button>
        <span className="wr-grow" />
        <button type="button" className="btn sm outline" onClick={onEnd}>End meeting</button>
        <button type="button" className="btn sm" onClick={next} disabled={save.isPending}>{last ? 'Reviewed, finish' : 'Reviewed, next shepherd ›'}</button>
      </div>
    </div>
  );
}
