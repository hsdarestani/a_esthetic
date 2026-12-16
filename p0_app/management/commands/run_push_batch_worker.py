import logging
import time
from django.core.management.base import BaseCommand
from django.db import close_old_connections
from p0_app.push_batches import process_due_pushes

logger = logging.getLogger(__name__)

class Command(BaseCommand):
    help = "Process durable notification batches continuously"

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true")

    def handle(self, *args, **options):
        while True:
            try:
                close_old_connections()
                process_due_pushes()
            except Exception:
                if options["once"]:
                    raise
                logger.exception("Notification batch worker pass failed")
            finally:
                close_old_connections()
            if options["once"]:
                return
            time.sleep(2)
