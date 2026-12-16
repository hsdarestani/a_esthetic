import json
from datetime import timedelta
from unittest.mock import patch
from django.contrib.auth.models import User
from django.test import RequestFactory, TestCase
from django.utils import timezone
from .ops_models import AppNotification, PushDevice
from .notification_views import mobile_push_summaries
from .push import create_notification
from .push_batches import process_due_pushes

class PushBatchTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="batch-user")
        PushDevice.objects.create(user=self.user, platform="android", token="test-device")

    def run_burst(self, count):
        with patch.dict("os.environ", {"PUSH_BATCH_ENABLED": "1"}):
            rows = [create_notification(self.user, f"Title {i}", f"Body {i}") for i in range(count)]
        with patch("p0_app.push.push_configuration", return_value={"android": True}), patch("p0_app.push._android_push", return_value={"ok": True}) as sender:
            process_due_pushes(now=timezone.now()+timedelta(seconds=16))
            calls = list(sender.call_args_list)
            process_due_pushes(now=timezone.now()+timedelta(seconds=17))
            self.assertEqual(sender.call_count, len(calls))
        return rows, calls

    def test_two_detailed(self):
        rows, calls = self.run_burst(2)
        self.assertEqual([call.args[1] for call in calls], ["Title 0", "Title 1"])
        self.assertFalse(AppNotification.objects.exclude(push_batch_ids=[]).exists())

    def test_one_detailed(self):
        _, calls = self.run_burst(1)
        self.assertEqual([(call.args[1], call.args[2]) for call in calls], [("Title 0", "Body 0")])

    def test_three_grouped(self):
        rows, calls = self.run_burst(3)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0].args[1], "3 neue Benachrichtigungen")
        self.assertEqual(calls[0].args[3], {"push_batch": "1", "notification_id": str(rows[-1].pk)})
        rows[-1].refresh_from_db()
        self.assertEqual(rows[-1].push_batch_ids, [row.pk for row in rows])

    def test_summary_lists_every_detail_and_stays_dismissed(self):
        rows, _ = self.run_burst(3)
        anchor = rows[-1]
        factory = RequestFactory()
        with patch("p0_app.notification_views._auth", return_value=(self.user, None)):
            request = factory.get("/api/mobile/notifications/push-summaries/")
            data = json.loads(mobile_push_summaries(request).content)
            self.assertEqual([item["body"] for item in data["batches"][0]["notifications"]],
                             [item.body for item in rows])
            close = factory.post(request.path, {"ids": [anchor.pk]}, content_type="application/json")
            self.assertEqual(mobile_push_summaries(close).status_code, 200)
            self.assertEqual(json.loads(mobile_push_summaries(request).content)["batches"], [])
        self.assertEqual(AppNotification.objects.filter(user=self.user, read_at__isnull=True).count(), 3)
