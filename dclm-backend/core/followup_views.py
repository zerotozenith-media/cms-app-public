"""
The follow-up screens' data (26 October 2026):

  GET  followup/my/                    a shepherd's one list, members and
                                       newcomers together, late first
  GET  followup/review/                the Follow-up Coordinator's Review list
  POST followup/review/decide/         Accept, Hand to another shepherd,
                                       Take it myself, or Ask the shepherd
  GET  followup/review/overview/       measures and the shepherd table
  GET  followup/review/shepherd/<id>/  one shepherd's people
  GET  followup/review/eligible/       who a task can be handed to
"""
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import followup_overview as ov
from . import followup_review as rev
from .followup_access import can_review, coordinates, coverage, is_administrator


def _task(kind, pk):
    from members.models import MemberFollowUpTask
    from newcomers.models import NewcomerTask
    model = {"member": MemberFollowUpTask, "newcomer": NewcomerTask}.get(kind)
    if model is None:
        raise ValidationError({"type": "Say whether it is a member or a newcomer task."})
    t = model.objects.filter(pk=pk).first()
    if t is None:
        raise ValidationError({"detail": "That task was not found."})
    return t


def _reviewer(user, location_id=None):
    if not can_review(user, location_id):
        raise PermissionDenied("The Review list is for Follow-up Coordinators and administrators.")


def _location(request):
    """The location asked for, kept within what the person covers."""
    asked = request.query_params.get("location") or None
    mine = coverage(request.user)
    if mine and asked and asked != mine:
        raise PermissionDenied("You coordinate follow-up for one location only.")
    return asked or mine


class AccessView(APIView):
    """What follow-up screens this person sees: My follow-up for anyone who
    shepherds or holds tasks, Follow-up Review for coordinators and
    administrators. Read fresh, so a tick changed in Admin shows at once."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from accounts.permissions import user_has
        u = request.user
        loc = coverage(u)
        from core.models import Location
        return Response({
            "can_shepherd": bool(u.can_shepherd),
            "has_tasks": rev.my_followup(u)["open"] > 0 if not u.can_shepherd else True,
            "can_review": can_review(u, None),
            "is_coordinator": bool(u.is_followup_coordinator),
            "is_administrator": is_administrator(u),
            "coverage": loc,
            "coverage_name": (Location.objects.filter(pk=loc).values_list("name", flat=True).first() if loc
                              else "All locations"),
            "can_edit_members": user_has(u, "members", "can_edit"),
            "can_edit_newcomers": user_has(u, "newcomers", "can_edit"),
        })


class MyFollowUpView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        shepherd = request.query_params.get("shepherd")
        if shepherd and int(shepherd) != request.user.id:
            _reviewer(request.user)
            return Response(rev.my_followup(request.user, int(shepherd)))
        return Response(rev.my_followup(request.user))


class ReasonsView(APIView):
    """
    POST every late task's reason at once (26 October 2026): each task
    still has its own reason and new date, but they are checked together,
    saved together, and the Follow-up Coordinator gets one alert.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from django.db import transaction
        from django.utils.dateparse import parse_date
        from .followup_events import reasons_given
        items = request.data.get("items") or []
        if not items:
            raise ValidationError({"detail": "There are no reasons to send."})
        errors, done = {}, []
        with transaction.atomic():
            for it in items:
                key = f"{it.get('type')}-{it.get('id')}"
                try:
                    task = _task(it.get("type"), it.get("id"))
                    nd = it.get("new_date")
                    rnd = rev.give_reason(task, request.user, it.get("reason"), it.get("note", ""),
                                          parse_date(nd) if isinstance(nd, str) else None, alert=False)
                    done.append((task, rnd))
                except (ValidationError, PermissionDenied) as e:
                    d = e.detail
                    errors[key] = str(next(iter(d.values()))[0] if isinstance(d, dict) else d)
            if errors:
                transaction.set_rollback(True)
                raise ValidationError({"items": errors, "detail": "Nothing was sent. Correct the reasons shown, then send again."})
        reasons_given(request.user, done)
        return Response({"saved": len(done)})


class ReviewListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        loc = _location(request)
        _reviewer(request.user, loc)
        return Response({"results": rev.review_list(request.user, loc),
                         "can_review": True})


class ReviewDecideView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from accounts.models import User
        task = _task(request.data.get("type"), request.data.get("id"))
        to = None
        if request.data.get("handed_to"):
            to = User.objects.filter(pk=request.data["handed_to"], is_active=True).first()
            if to is None:
                raise ValidationError({"handed_to": "That person was not found."})
        rnd = rev.decide(task, request.user, request.data.get("choice"), request.data.get("note", ""), to)
        from django.utils import timezone
        from .followup_rules import rules
        task.refresh_from_db()
        return Response({"choice": rnd.choice, "task": rev.task_row(task, timezone.now(), rules())})


class ReviewOverviewView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        loc = _location(request)
        _reviewer(request.user, loc)
        return Response(ov.overview(request.user, loc, request.query_params.get("month")))


class ShepherdPeopleView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        loc = _location(request)
        _reviewer(request.user, loc)
        return Response({"results": ov.shepherd_people(int(pk), loc)})


class EligibleView(APIView):
    """Who a task can be handed to: shepherds at the person's location, of
    the same gender, other than the one holding it."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from accounts.gender import can_pair
        from accounts.names import display_name
        from members.assignment import eligible_shepherds
        from . import task_actions as acts
        task = _task(request.query_params.get("type"), request.query_params.get("id"))
        person = acts.person_of(task)
        _reviewer(request.user, person.location_id)
        gender = getattr(person, "gender", "") or ""
        rows = [{"id": u.id, "name": display_name(u)} for u in eligible_shepherds(location=person.location_id)
                if can_pair(gender, u) and u.id != task.assigned_to_id]
        why = (f"Only {'women' if gender == 'Female' else 'men'} at {person.location.name} are offered, because "
               f"{acts.person_name(task)} is a {'woman' if gender == 'Female' else 'man'}." if gender
               else f"Only shepherds at {person.location.name} are offered.")
        return Response({"results": rows, "why": why})


class LapsedListView(APIView):
    """People who are Lapsed (13 November 2026), for the Review list."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from .lapsed import lapsed_people
        loc = _location(request)
        _reviewer(request.user, loc)
        return Response({"results": lapsed_people(loc)})


class LapsedDecideView(APIView):
    """Follow up again, or mark as left (Not Interested for a newcomer)."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from members.models import Member
        from newcomers.models import Newcomer
        from .lapsed import decide
        kind = request.data.get("kind")
        model = {"member": Member, "newcomer": Newcomer}.get(kind)
        if model is None:
            raise ValidationError({"kind": "Say whether this is a member or a newcomer."})
        person = model.objects.filter(pk=request.data.get("id")).first()
        if person is None:
            raise ValidationError({"detail": "That person was not found. They may have been removed."})
        return Response({"choice": decide(person, request.user, request.data.get("choice"),
                                          request.data.get("note", ""))})


class CleanupView(APIView):
    """
    The one-off follow-up cleanup (13 November 2026), in Admin, Follow-up
    Rules. GET shows what it would do, POST does it. Only an administrator
    covering All locations, as for the rules themselves.
    """
    permission_classes = [IsAuthenticated]

    def _check(self, user):
        from accounts.permissions import user_has
        if not (user.is_superuser or (user_has(user, "admin", "can_edit") and not user.location_id)):
            raise PermissionDenied("The cleanup changes tasks at every location, so only an administrator "
                                   "covering All locations can run it.")

    def get(self, request):
        from .lapsed import cleanup
        self._check(request.user)
        return Response(cleanup(request.user, apply=False))

    def post(self, request):
        from .lapsed import cleanup
        self._check(request.user)
        return Response(cleanup(request.user, apply=True))


class BulkTasksView(APIView):
    """Several ticked tasks at once (13 November 2026): accept, hand on,
    take, cancel or delete. Each follows the same rules as one at a time."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from .bulk import act
        d = request.data
        return Response(act(request.user, d.get("action"), d.get("items"), d.get("handed_to"),
                            d.get("reason", ""), d.get("note", "")))


class BulkEligibleView(APIView):
    """Shepherds who can take every ticked task."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from .bulk import eligible_for
        return Response(eligible_for(request.user, request.data.get("items")))


class LapsedManyView(APIView):
    """Follow up again, or mark as left, for several people who are Lapsed."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from .bulk import lapsed_many
        d = request.data
        return Response(lapsed_many(request.user, d.get("items"), d.get("choice"), d.get("note", "")))


# Weekly Review (20 November 2026) -------------------------------------------

class WeeklyOverviewView(APIView):
    """Every shepherd's week, for the House Caring Fellowship meeting."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from . import weekly_review as wr
        loc = _location(request)
        return Response(wr.overview(request.user, wr.parse_end(request.query_params.get("week_end")), loc))


class WeeklyShepherdView(APIView):
    """One shepherd's week, and what the meeting agreed with them."""
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        from . import weekly_review as wr
        loc = _location(request)
        return Response(wr.shepherd_week(request.user, pk, wr.parse_end(request.query_params.get("week_end")), loc))

    def put(self, request, pk):
        from . import weekly_review as wr
        d = request.data
        return Response(wr.save_note(request.user, pk, wr.parse_end(d.get("week_end")),
                                     agreed=d.get("agreed"), reviewed=d.get("reviewed")))


class WeeklyOutcomeView(APIView):
    """Marks what was agreed at an earlier meeting done or not done."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        from . import weekly_review as wr
        end = wr.parse_end(request.data.get("week_end"))
        if end is None:
            raise ValidationError({"week_end": "Say which meeting it was agreed at."})
        return Response(wr.set_outcome(request.user, pk, end, request.data.get("outcome", "")))


class WeeklyMineView(APIView):
    """A shepherd's own week, on My follow-up, before the meeting."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from . import weekly_review as wr
        return Response(wr.shepherd_week(request.user, request.user.id,
                                         wr.parse_end(request.query_params.get("week_end")), own=True))


class WeeklyExcelView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from django.http import HttpResponse
        from . import weekly_review as wr
        loc = _location(request)
        data, name = wr.excel(request.user, wr.parse_end(request.query_params.get("week_end")), loc)
        r = HttpResponse(data, content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        r["Content-Disposition"] = f'attachment; filename="{name}"'
        return r
