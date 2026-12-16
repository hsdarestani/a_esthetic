from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [('p0_app', '0010_package_booking_lifecycle')]
    operations = [
        migrations.AddField(model_name='appnotification', name='push_state', field=models.CharField(max_length=12, blank=True, default='', db_index=True)),
        migrations.AddField(model_name='appnotification', name='push_batch_ids', field=models.JSONField(default=list, blank=True)),
        migrations.AddField(model_name='appnotification', name='push_batch_seen_at', field=models.DateTimeField(null=True, blank=True)),
    ]
