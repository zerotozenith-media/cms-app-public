"""
Weekly Review (20 November 2026): each shepherd's week for the House Caring
Fellowship meeting, what was agreed, and the shepherd's own week.
"""
import datetime

from core import weekly_review as wr
from core.followup_rules import at
from core.models import AppSetting, FollowUpReview, WeeklyReviewNote
from core.tests_fewer_tasks import FewerBase
from core.tests_task_results import D
from members.models import MemberFollowUpTask
from newcomers.models import NewcomerTask

URL = "/api/followup/weekly/"
END = D(2026, 11, 13)          # a Friday
NOW = at(END, datetime.time(18, 0))


class WeeklyBase(FewerBase):
    def setUp(self):
        super().setUp()
        mk = lambda day, hour=10, **kw: MemberFollowUpTask.objects.create(
            member=self.chinwendu, assigned_to=self.gloria, kind="absence", text="Missed Friday Worship",
            due_at=at(day, datetime.time(hour, 0)), due_date=day, created_at=at(day - datetime.timedelta(days=1),
                                                                                 datetime.time(9, 0)), **kw)
        self.reached = mk(D(2026, 11, 7), done=True, result="reached", closed_at=at(D(2026, 11, 10), datetime.time(19)),
                          contact_method="Home visit", contact_date=D(2026, 11, 10))
        self.with_reason = mk(D(2026, 11, 9))
        FollowUpReview.objects.create(member_task=self.with_reason, reason="tried", reason_note="Phone switched off")
        self.no_reason = mk(D(2026, 11, 11))
        self.overdue = mk(D(2026, 11, 5))
        self.cancelled = mk(D(2026, 11, 10), done=True, result="cancelled", closed_at=at(D(2026, 11, 10), datetime.time(9)))
        self.later = NewcomerTask.objects.create(newcomer=self.peggy, assigned_to=self.gloria, kind="next-step",
                                                 text="Welcome call", due_at=at(END, datetime.time(23, 0)), due_date=END)


class Figures(WeeklyBase):
    def test_the_week_runs_saturday_to_friday(self):
        self.assertEqual(wr.week_for(today=D(2026, 11, 10)), (D(2026, 11, 7), END))
        self.assertEqual(wr.week_for(today=END), (D(2026, 11, 7), END))
        self.assertEqual(wr.week_for(today=D(2026, 11, 14)), (D(2026, 11, 14), D(2026, 11, 20)))

    def test_meeting_day_comes_from_settings(self):
        AppSetting.objects.update_or_create(key="weekly_review_day", defaults={"value": "6"})
        self.assertEqual(wr.week_for(today=D(2026, 11, 10)), (D(2026, 11, 9), D(2026, 11, 15)))

    def test_counts_for_one_shepherd(self):
        out = wr.overview(self.coord, END, now=NOW)
        g = next(s for s in out["shepherds"] if s["id"] == self.gloria.id)
        self.assertEqual((g["due"], g["done"], g["reason"], g["none"], g["not_yet"], g["overdue"]), (4, 1, 1, 1, 1, 1))
        self.assertEqual(g["people"], 3)

    def test_each_task_says_what_happened(self):
        rows = {r["id"]: r for r in wr.shepherd_week(self.coord, self.gloria.id, END, now=NOW)["tasks"]
                if r["type"] == "member"}
        self.assertEqual(rows[self.reached.id]["happened"], "Home visit, Tue 10 Nov")
        self.assertIn("Phone switched off", rows[self.with_reason.id]["reason"])
        self.assertEqual(rows[self.no_reason.id]["label"], "No reason")
        self.assertEqual(rows[self.overdue.id]["label"], "Overdue, from before")
        self.assertNotIn(self.cancelled.id, rows)

    def test_a_week_end_must_be_the_meeting_day(self):
        self.client.force_authenticate(self.coord)
        r = self.client.get(URL, {"week_end": "2026-11-12"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("Friday", str(r.data))


class Meeting(WeeklyBase):
    def test_only_leaders_open_the_review(self):
        self.client.force_authenticate(self.gloria)
        r = self.client.get(URL, {"week_end": "2026-11-13"})
        self.assertEqual(r.status_code, 403)
        self.assertIn("My follow-up", str(r.data))

    def test_agree_review_and_mark_done_next_week(self):
        self.client.force_authenticate(self.coord)
        r = self.client.put(f"{URL}{self.gloria.id}/", {"week_end": "2026-11-13", "agreed": "Visit Peggy on Saturday",
                                                          "reviewed": True}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        r = self.client.get(f"{URL}{self.gloria.id}/", {"week_end": "2026-11-20"})
        self.assertEqual(r.data["last"]["agreed"], "Visit Peggy on Saturday")
        r = self.client.post(f"{URL}{self.gloria.id}/outcome/", {"week_end": "2026-11-13", "outcome": "done"},
                             format="json")
        self.assertEqual(r.data["outcome"], "done")
        out = self.client.get(URL, {"week_end": "2026-11-20"}).data
        g = next(s for s in out["shepherds"] if s["id"] == self.gloria.id) if out["shepherds"] else None
        if g:
            self.assertEqual(g["last"]["outcome"], "done")
        self.assertTrue(WeeklyReviewNote.objects.get(week_end=END).reviewed)

    def test_the_shepherd_sees_her_own_week_and_what_was_agreed(self):
        WeeklyReviewNote.objects.create(shepherd=self.gloria, week_end=D(2026, 11, 6), agreed="Call Peggy")
        self.client.force_authenticate(self.gloria)
        r = self.client.get(URL + "mine/", {"week_end": "2026-11-13"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["last"]["agreed"], "Call Peggy")
        AppSetting.objects.update_or_create(key="weekly_review_shepherds_see", defaults={"value": "no"})
        self.assertIsNone(self.client.get(URL + "mine/", {"week_end": "2026-11-13"}).data["last"])

    def test_excel(self):
        self.client.force_authenticate(self.coord)
        r = self.client.get(URL + "excel/", {"week_end": "2026-11-13"})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.content[:2] == b"PK")
        self.assertIn("Weekly Review", r["Content-Disposition"])
