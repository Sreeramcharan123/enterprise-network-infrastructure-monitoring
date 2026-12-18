from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import get_settings
from app.core.database import db_manager, get_database
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)
from app.models.common import serialize_doc, utc_now
from app.models.user import TokenResponse, UserCreate, UserLogin, UserOut, UserRole
from app.services.audit_service import log_security_event

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
async def login(payload: UserLogin) -> TokenResponse:
    db = get_database()
    settings = get_settings()
    username = payload.username.strip().lower()
    user = await db.users.find_one({"username": username})
    if not user or not verify_password(payload.password, user.get("hashed_password", "")):
        await log_security_event(
            db,
            event_type="auth_failed",
            severity="medium",
            actor=username,
            message=f"Failed login attempt for user '{username}'",
            is_demo=False,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    if not user.get("is_active", True):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    token = create_access_token(subject=user["username"], role=user.get("role", "operator"))
    user_doc = serialize_doc(user)
    user_doc.pop("hashed_password", None)
    await log_security_event(
        db,
        event_type="auth_login",
        severity="low",
        actor=user["username"],
        message=f"NOC user '{user['username']}' authenticated via JWT",
        is_demo=False,
    )
    await db_manager.persist_mock_snapshot()
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=UserOut(**user_doc),
    )


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def register(payload: UserCreate) -> UserOut:
    db = get_database()
    # Prevent self-registration as admin
    assigned_role = payload.role if payload.role != UserRole.ADMIN else UserRole.OPERATOR

    existing = await db.users.find_one(
        {"$or": [{"username": payload.username}, {"email": payload.email.lower()}]}
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email already exists",
        )

    doc = {
        "username": payload.username,
        "email": payload.email.lower(),
        "full_name": payload.full_name.strip(),
        "role": assigned_role.value,
        "is_active": True,
        "hashed_password": hash_password(payload.password),
        "created_at": utc_now(),
    }
    res = await db.users.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc.pop("_id", None)
    doc.pop("hashed_password", None)
    await db_manager.persist_mock_snapshot()
    return UserOut(**doc)


@router.get("/me", response_model=UserOut)
async def get_me(current_user: Dict[str, Any] = Depends(get_current_user)) -> UserOut:
    return UserOut(**current_user)


@router.get("/users", response_model=List[UserOut])
async def list_users(
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> List[UserOut]:
    db = get_database()
    docs = await db.users.find({}).sort("created_at", -1).to_list(length=200)
    out = []
    for d in docs:
        d = serialize_doc(d)
        d.pop("hashed_password", None)
        out.append(UserOut(**d))
    return out
