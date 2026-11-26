from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("recs", "0013_contentlanguage_contentregion"),
    ]

    operations = [
        migrations.AddField(
            model_name="studysubject",
            name="tags",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
