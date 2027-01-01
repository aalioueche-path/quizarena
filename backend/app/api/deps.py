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
            candidate = db.get(User, int(data["sub"]))
            token_version = int(data.get("ver", 0))
            if (
                candidate
                and candidate.is_active
                and candidate.email_verified
                and candidate.token_version == token_version
            ):
                user = candidate
        except (jwt.PyJWTError, KeyError, ValueError):
            pass
    if not user:
        raise HTTPException(401, "Please log in again")
    return user
