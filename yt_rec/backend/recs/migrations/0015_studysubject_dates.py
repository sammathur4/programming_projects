from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("recs", "0014_studysubject_tags"),
    ]

    operations = [
        migrations.AddField(
            model_name="studysubject",
            name="start_date",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="studysubject",
            name="end_date",
            field=models.DateField(blank=True, null=True),
        ),
    ]
