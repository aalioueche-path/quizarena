import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer

from app import core
from app.models import User

bearer = HTTPBearer(auto_error=False)


def current_user(cred=Depends(bearer), db=Depends(core.get_db)) -> User:
    user = None
    if cred:
        try:
            data = jwt.decode(cred.credentials, core.SECRET, ["HS256"])
            user = db.get(User, int(data["sub"]))
        except (jwt.PyJWTError, KeyError, ValueError):
            pass
    if not user or not user.is_active:
        raise HTTPException(401, "Please log in again")
    return user
