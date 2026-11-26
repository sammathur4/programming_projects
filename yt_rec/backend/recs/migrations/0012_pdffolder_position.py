from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("recs", "0011_mutedchannel_localvideo_note_localvideo_pinned_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="pdffolder",
            name="position",
            field=models.IntegerField(db_index=True, default=0),
        ),
        migrations.AlterModelOptions(
            name="pdffolder",
            options={"ordering": ["position", "path"]},
        ),
    ]
