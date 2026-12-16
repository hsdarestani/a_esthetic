from datetime import timedelta
from unittest.mock import patch
from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone
from .ops_models import AppNotification, PushDevice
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

    def test_three_grouped(self):
        rows, calls = self.run_burst(3)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0].args[1], "3 neue Benachrichtigungen")
        self.assertEqual(calls[0].args[3], {"push_batch": "1", "notification_id": str(rows[-1].pk)})
        rows[-1].refresh_from_db()
        self.assertEqual(rows[-1].push_batch_ids, [row.pk for row in rows])
