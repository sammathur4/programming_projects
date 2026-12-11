from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("syllabus", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="prelimsgsquestion",
            name="subject",
            field=models.TextField(blank=True, null=True),
        ),
    ]
