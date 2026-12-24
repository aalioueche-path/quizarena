from sqlalchemy import select

from app.models import PlatformSetting


def get_settings(db) -> PlatformSetting:
    row = db.scalar(select(PlatformSetting).order_by(PlatformSetting.id))
    if not row:
        row = PlatformSetting()
        db.add(row)
        db.commit()
        db.refresh(row)
    return row
