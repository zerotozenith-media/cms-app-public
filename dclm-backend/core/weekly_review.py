"""
Weekly Review (approved 20 November 2026).

At the House Caring Fellowship meeting the Follow-up Coordinator goes
through each shepherd's week: what was due, what was done, the reasons
for what was not, and what the meeting agreed last time. The week runs up
to the meeting day set in Admin, Settings (Friday at first): Saturday to
Friday.

What counts, for one shepherd and one week:
  - Due: tasks whose due time falls in the week.
  - Done: of those, closed by the end of the week as reached, known
    reason, was present or moved away.
  - Reason given: not done, and the shepherd gave a reason.
  - No reason: not done, past its due time, and no reason.
  - Not due yet: due later in the week, still open (only while the week
    is running).
  - Overdue from before: due before the week and still open when it began.
Tasks added to another open task, Lapsed or cancelled are left out,
because they never count against the shepherd.
"""
import datetime

from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.names import display_name

from . import settings_store
from .accountable import TaskResult
from .followup_access import can_review

LEFT_OUT = (TaskResult.JOINED, TaskResult.LAPSED, TaskResult.CANCELLED)
DONE_RESULTS = (TaskResult.REACHED, TaskResult.KNOWN_REASON, TaskResult.WAS_PRESENT, TaskResult.MOVED_AWAY)


# Weeks ---------------------------------------------------------------------

def meeting_day():
    return settings_store.get("weekly_review_day")


def week_for(end=None, today=None):
    """(start, end) dates. With no end, the week up to the coming meeting
    day: today if today is the meeting day."""
    wd = meeting_day()
    if end is None:
        today = today or timezone.localdate()
        end = today + datetime.timedelta(days=(wd - today.weekday()) % 7)
    elif end.weekday() != wd:
        name = settings_store.WEEKDAYS[wd]
        raise ValidationError({"week_end": f"Choose a {name}, the meeting day set in Admin, Settings."})
    return end - datetime.timedelta(days=6), end


def parse_end(text):
    if not text:
        return None
    try:
        return datetime.date.fromisoformat(text)
    except ValueError:
        raise ValidationError({"week_end": "Choose a date, for example 2026-11-13."})


def _bounds(start, end):
    tz = timezone.get_current_timezone()
    a = timezone.make_aware(datetime.datetime.combine(start, datetime.time.min), tz)
    b = timezone.make_aware(datetime.datetime.combine(end + datetime.timedelta(days=1), datetime.time.min), tz)
    return a, b


# Tasks ---------------------------------------------------------------------

def _due(t):
    if t.due_at:
        return t.due_at
    if t.due_date:
        tz = timezone.get_current_timezone()
        return timezone.make_aware(datetime.datetime.combine(t.due_date, datetime.time(23, 59)), tz)
    return None


def _tasks(start, end, location_id=None, shepherd_id=None):
    """Every task that belongs to the week, as (task, kind) pairs."""
    from members.models import MemberFollowUpTask
    from newcomers.models import NewcomerTask
    a, b = _bounds(start, end)
    out = []
    for model, kind, rel in ((MemberFollowUpTask, "member", "member"), (NewcomerTask, "newcomer", "newcomer")):
        qs = (model.objects.exclude(assigned_to=None).exclude(result__in=LEFT_OUT)
              .select_related(rel, f"{rel}__location", "assigned_to").prefetch_related("reviews", "attempts"))
        if location_id:
            qs = qs.filter(**{f"{rel}__location_id": location_id})
        if shepherd_id:
            qs = qs.filter(assigned_to_id=shepherd_id)
        for t in qs:
            due = _due(t)
            if due is None:
                continue
            in_week = a <= due < b
            open_at_start = due < a and (not t.done or bool(t.closed_at and t.closed_at >= a))
            if in_week or open_at_start:
                out.append((t, kind, in_week))
    return out


def _status(t, in_week, now, b):
    """One of done, reason, none, not-yet, overdue-done, overdue-open."""
    from .followup_review import latest_reason
    # Tasks closed before results were recorded (October 2026) have no
    # result and sometimes no close time: they were done.
    closed_in_time = t.done and (t.result in DONE_RESULTS or not t.result) and (not t.closed_at or t.closed_at < b)
    if not in_week:
        return "overdue-done" if closed_in_time else "overdue-open"
    if closed_in_time:
        return "done"
    if latest_reason(t):
        return "reason"
    return "none" if _due(t) <= now else "not-yet"


def _happened(t, status):
    if status in ("done", "overdue-done"):
        if t.result == TaskResult.REACHED:
            day = t.contact_date or (timezone.localtime(t.closed_at).date() if t.closed_at else None)
            how = t.contact_method or "Reached"
            return f"{how}, {day:%a %-d %b}" if day else how
        if t.result == TaskResult.KNOWN_REASON:
            return "Known reason" + (f": {t.result_note[:80]}" if t.result_note else "")
        if t.result == TaskResult.WAS_PRESENT:
            return "Was at a service"
        if t.result == TaskResult.MOVED_AWAY:
            return "Moved away or left"
        day = timezone.localtime(t.closed_at).date() if t.closed_at else None
        return f"Done, {day:%a %-d %b}" if day else "Done"
    tries = list(t.attempts.all())
    if tries:
        last = tries[0]
        return f"Tried {len(tries)} time{'s' if len(tries) != 1 else ''}, last by {last.method.lower()}"
    return "Not done yet" if status == "not-yet" else "Not done"


def _reason_text(t):
    from .followup_review import latest_reason
    from core.models import FollowUpReview
    r = latest_reason(t)
    if not r:
        return ""
    words = dict(FollowUpReview.REASONS).get(r.reason, "")
    text = f"{words}: {r.reason_note}" if r.reason_note else words
    if r.new_date:
        text += f". New date {r.new_date:%a %-d %b}"
    return text


LABELS = {
    "done": ("Done", "green"), "reason": ("Reason given", "blue"), "none": ("No reason", "red"),
    "not-yet": ("Not due yet", "gray"), "overdue-done": ("Done, was overdue", "green"),
    "overdue-open": ("Overdue, from before", "amber"),
}


def _row(t, kind, in_week, now, b):
    person = t.member if kind == "member" else t.newcomer
    status = _status(t, in_week, now, b)
    due = timezone.localtime(_due(t))
    label, colour = LABELS[status]
    return {
        "id": t.id, "type": kind, "person": person.full_name if kind == "member" else person.name,
        "person_id": person.id, "kind": "Member" if kind == "member" else "Newcomer",
        "task": t.text, "due": due.date().isoformat(), "due_text": f"{due:%a %-d %b}",
        "happened": _happened(t, status), "reason": _reason_text(t),
        "status": status, "label": label, "colour": colour,
    }


def _figures(rows):
    f = {"due": 0, "done": 0, "reason": 0, "none": 0, "not_yet": 0, "overdue": 0}
    for r in rows:
        s = r["status"]
        if s.startswith("overdue"):
            f["overdue"] += 1
            continue
        f["due"] += 1
        f[{"done": "done", "reason": "reason", "none": "none", "not-yet": "not_yet"}[s]] += 1
    return f


ORDER = {"none": 0, "overdue-open": 1, "reason": 2, "not-yet": 3, "done": 4, "overdue-done": 5}


# Notes ---------------------------------------------------------------------

def _note_out(n):
    if not n:
        return None
    return {
        "week_end": n.week_end.isoformat(), "agreed": n.agreed, "reviewed": n.reviewed,
        "outcome": n.outcome,
        "by": display_name(n.updated_by) if n.updated_by_id else "",
        "at": timezone.localtime(n.updated_at).isoformat() if n.updated_at else "",
    }


def _notes(shepherd_ids, end):
    from core.models import WeeklyReviewNote
    this = {n.shepherd_id: n for n in WeeklyReviewNote.objects.filter(shepherd_id__in=shepherd_ids, week_end=end)}
    last = {}
    for n in (WeeklyReviewNote.objects.filter(shepherd_id__in=shepherd_ids, week_end__lt=end)
              .exclude(agreed="").select_related("updated_by").order_by("-week_end")):
        last.setdefault(n.shepherd_id, n)
    return this, last


def _people(user_ids):
    from members.models import Member
    from newcomers.models import Newcomer
    from .followup_rules import rules
    count = {}
    for uid in Member.objects.filter(assigned_to_id__in=user_ids, status=Member.Status.ACTIVE).values_list(
            "assigned_to_id", flat=True):
        count[uid] = count.get(uid, 0) + 1
    for uid in Newcomer.objects.filter(assigned_to_id__in=user_ids, stage__in=rules().stages).values_list(
            "assigned_to_id", flat=True):
        count[uid] = count.get(uid, 0) + 1
    return count


# Pages ---------------------------------------------------------------------

def _check_leader(user, location_id=None):
    if not can_review(user, location_id):
        raise PermissionDenied("The Weekly Review is led by Follow-up Coordinators and administrators. "
                               "Your own week is on My follow-up.")


def overview(user, end=None, location_id=None, now=None):
    _check_leader(user, location_id)
    start, end = week_for(end)
    now = now or timezone.now()
    _, b = _bounds(start, end)
    by = {}
    for t, kind, in_week in _tasks(start, end, location_id):
        by.setdefault(t.assigned_to_id, {"user": t.assigned_to, "rows": []})["rows"].append(_row(t, kind, in_week, now, b))
    ids = list(by)
    people = _people(ids)
    this, last = _notes(ids, end)
    shepherds = []
    for uid, d in by.items():
        fig = _figures(d["rows"])
        shepherds.append({"id": uid, "name": display_name(d["user"]), "people": people.get(uid, 0), **fig,
                          "note": _note_out(this.get(uid)), "last": _note_out(last.get(uid))})
    shepherds.sort(key=lambda s: s["name"].lower())
    totals = _figures([r for d in by.values() for r in d["rows"]])
    totals["shepherds"] = len(shepherds)
    totals["reviewed"] = sum(1 for s in shepherds if s["note"] and s["note"]["reviewed"])
    return {"week_start": start.isoformat(), "week_end": end.isoformat(),
            "meeting_day": settings_store.WEEKDAYS[meeting_day()], "totals": totals, "shepherds": shepherds}


def shepherd_week(user, shepherd_id, end=None, location_id=None, now=None, own=False):
    from accounts.models import User
    if not own:
        _check_leader(user, location_id)
    start, end = week_for(end)
    now = now or timezone.now()
    _, b = _bounds(start, end)
    shepherd = User.objects.filter(pk=shepherd_id).first()
    if shepherd is None:
        raise ValidationError({"detail": "That shepherd was not found."})
    rows = [_row(t, kind, in_week, now, b) for t, kind, in_week in
            _tasks(start, end, location_id, shepherd_id=shepherd_id)]
    rows.sort(key=lambda r: (ORDER[r["status"]], r["due"], r["person"]))
    this, last = _notes([shepherd_id], end)
    out = {"week_start": start.isoformat(), "week_end": end.isoformat(),
           "meeting_day": settings_store.WEEKDAYS[meeting_day()],
           "shepherd": {"id": shepherd.id, "name": display_name(shepherd),
                        "people": _people([shepherd_id]).get(shepherd_id, 0)},
           "figures": _figures(rows), "tasks": rows,
           "note": _note_out(this.get(shepherd_id)), "last": _note_out(last.get(shepherd_id))}
    if own and settings_store.get("weekly_review_shepherds_see") != "yes":
        out["note"], out["last"] = None, None
    return out


def save_note(user, shepherd_id, end, agreed=None, reviewed=None):
    from accounts.audit import log_audit
    from accounts.models import User
    from core.models import WeeklyReviewNote
    _check_leader(user)
    start, end = week_for(end)
    shepherd = User.objects.filter(pk=shepherd_id).first()
    if shepherd is None:
        raise ValidationError({"detail": "That shepherd was not found."})
    n, _ = WeeklyReviewNote.objects.get_or_create(shepherd=shepherd, week_end=end)
    changes = []
    if agreed is not None:
        text = str(agreed).strip()[:2000]
        if text != n.agreed:
            n.agreed = text
            changes.append(f"Agreed: {text[:120]}" if text else "Agreed note cleared")
    if reviewed is not None and bool(reviewed) != n.reviewed:
        n.reviewed = bool(reviewed)
        changes.append("Marked reviewed" if n.reviewed else "Reviewed tick removed")
    n.updated_by = user
    n.save()
    if changes:
        log_audit(user, "Weekly Review", "Shepherd", display_name(shepherd),
                  f"Week to {end:%A %-d %B %Y}. " + ". ".join(changes))
    return _note_out(n)


def set_outcome(user, shepherd_id, week_end, outcome):
    """Marks what was agreed at an earlier meeting done or not done."""
    from accounts.audit import log_audit
    from core.models import WeeklyReviewNote
    _check_leader(user)
    if outcome not in ("done", "not-done", ""):
        raise ValidationError({"outcome": "Choose Done or Not done."})
    n = WeeklyReviewNote.objects.filter(shepherd_id=shepherd_id, week_end=week_end).exclude(agreed="").first()
    if n is None:
        raise ValidationError({"detail": "Nothing was agreed that week, so there is nothing to mark."})
    n.outcome, n.outcome_by, n.outcome_at = outcome, user, timezone.now()
    n.save(update_fields=["outcome", "outcome_by", "outcome_at", "updated_at"])
    log_audit(user, "Weekly Review", "Shepherd", display_name(n.shepherd),
              f"Agreed at the meeting of {n.week_end:%-d %B}: {n.agreed[:80]}. Marked "
              f"{'done' if outcome == 'done' else 'not done' if outcome else 'not marked'}.")
    return _note_out(n)


def excel(user, end=None, location_id=None):
    """The week as an Excel file: one sheet for the shepherds, one for every task."""
    import io
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    data = overview(user, end, location_id)
    wb = Workbook()
    ws = wb.active
    ws.title = "Shepherds"
    head = ["Shepherd", "People", "Due", "Done", "Reason given", "No reason", "Not due yet", "Overdue from before",
            "Agreed last time", "Last time done", "Agreed at this meeting", "Reviewed"]
    ws.append(head)
    for s in data["shepherds"]:
        last, note = s["last"] or {}, s["note"] or {}
        ws.append([s["name"], s["people"], s["due"], s["done"], s["reason"], s["none"], s["not_yet"], s["overdue"],
                   last.get("agreed", ""), {"done": "Done", "not-done": "Not done"}.get(last.get("outcome", ""), ""),
                   note.get("agreed", ""), "Yes" if note.get("reviewed") else "No"])
    ws2 = wb.create_sheet("Tasks")
    ws2.append(["Shepherd", "Person", "Member or newcomer", "Task", "Due", "What happened", "Reason given", "Status"])
    start, end_d = week_for(datetime.date.fromisoformat(data["week_end"]))
    for s in data["shepherds"]:
        for r in shepherd_week(user, s["id"], end_d, location_id)["tasks"]:
            ws2.append([s["name"], r["person"], r["kind"], r["task"], r["due_text"], r["happened"], r["reason"],
                        r["label"]])
    fill = PatternFill("solid", fgColor="1F4E79")
    for sheet in (ws, ws2):
        for c in sheet[1]:
            c.font, c.fill = Font(bold=True, color="FFFFFF"), fill
            c.alignment = Alignment(vertical="center", wrap_text=True)
        for col in sheet.columns:
            width = max(len(str(c.value or "")) for c in col)
            sheet.column_dimensions[col[0].column_letter].width = min(max(12, width + 2), 60)
        sheet.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue(), f"Weekly Review, week to {end_d:%-d %B %Y}.xlsx"
