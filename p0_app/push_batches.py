"""Durable per-recipient notification bursts. Run via the dedicated worker."""
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .ops_models import AppNotification
from .push import deliver_notification

WINDOW = timedelta(seconds=15)


def prepare_due_batches(now=None):
    now = now or timezone.now()
    # Only users whose oldest waiting event has passed the fixed window are due.
    recipients = list(AppNotification.objects.filter(push_state="queued", created_at__lte=now-WINDOW)
                      .order_by().values_list("user_id", flat=True).distinct()[:200])
    for user_id in recipients:
        with transaction.atomic():
            pending = AppNotification.objects.select_for_update().filter(user_id=user_id, push_state="queued").order_by("created_at", "pk")
            first = pending.first()
            if first is None or first.created_at + WINDOW > now:
                continue
            rows = list(pending.filter(created_at__lte=first.created_at + WINDOW))
            if len(rows) < 3:
                AppNotification.objects.filter(pk__in=[item.pk for item in rows]).update(push_state="ready")
                continue
            anchor = rows[-1]
            anchor.push_batch_ids = [item.pk for item in rows]
            anchor.push_state = "ready"
            anchor.save(update_fields=["push_batch_ids", "push_state"])
            AppNotification.objects.filter(pk__in=[item.pk for item in rows[:-1]]).update(
                push_state="grouped", push_result={"grouped_into": anchor.pk})


def flush_ready_pushes(limit=200):
    ids = list(AppNotification.objects.filter(push_state="ready").order_by("created_at", "pk")
               .values_list("pk", flat=True)[:limit])
    for notification_id in ids:
        with transaction.atomic():
            item = AppNotification.objects.select_for_update().filter(pk=notification_id, push_state="ready").first()
            if item is not None:
                # The DB row remains ready on an exception/process crash; provider
                # collapse identifiers are stable across retries.
                deliver_notification(item)
    return len(ids)


def process_due_pushes(now=None):
    prepare_due_batches(now)
    return flush_ready_pushes()
