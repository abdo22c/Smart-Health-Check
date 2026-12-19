"""Two optional accounts for a small, single-worker deployment."""

import asyncio
import os
import secrets
import time
from collections import deque
from typing import Annotated, Literal

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, SecretStr


class Login(BaseModel):
    role: Literal["admin", "observer"]
    password: SecretStr = Field(min_length=1, max_length=256)


Bearer = Annotated[
    HTTPAuthorizationCredentials | None, Security(HTTPBearer(auto_error=False))
]


class Accounts:
    def __init__(self):
        self.hasher = PasswordHasher()
        self.hashes = {}
        for role in ("admin", "observer"):
            key = role.upper() + "_PASSWORD"
            saved = os.getenv(key + "_HASH")
            value = os.getenv(key)
            if saved or value:
                self.hashes[role] = saved or self.hasher.hash(value)
        self.tokens = {}
        self.failures = {}
        self.lock = asyncio.Lock()

    def role(self, auth: Bearer):
        if not auth:
            return "guest"
        role, end = self.tokens.get(auth.credentials, (None, 0))
        if end <= time.monotonic():
            raise HTTPException(401, "Session expirée. Reconnectez-vous.")
        return role

    def routes(self, app):
        @app.post("/api/login")
        async def login(request: Request, data: Login):
            key = request.client.host if request.client else "local"
            async with self.lock:
                now = time.monotonic()
                self.failures = {
                    k: v for k, v in self.failures.items() if v and v[-1] > now - 60
                }
                attempts = self.failures.setdefault(key, deque())
                while attempts and attempts[0] <= now - 60:
                    attempts.popleft()
                if len(attempts) >= 8:
                    raise HTTPException(
                        429, "Trop de tentatives. Réessayez dans une minute."
                    )
                try:
                    valid = data.role in self.hashes and await asyncio.to_thread(
                        self.hasher.verify,
                        self.hashes[data.role],
                        data.password.get_secret_value(),
                    )
                except (VerificationError, InvalidHashError):
                    valid = False
                if not valid:
                    attempts.append(now)
                    raise HTTPException(401, "Rôle ou mot de passe incorrect.")
                attempts.clear()
                self.tokens = {k: v for k, v in self.tokens.items() if v[1] > now}
                if len(self.tokens) >= 100:
                    self.tokens.pop(next(iter(self.tokens)))
                token = secrets.token_urlsafe(32)
                self.tokens[token] = (data.role, now + 8 * 3600)
                return dict(token=token, role=data.role)

        @app.post("/api/logout")
        async def logout(auth: Bearer):
            if auth:
                self.tokens.pop(auth.credentials, None)
            return {"ok": True}

        @app.get("/api/session")
        async def session(role=Depends(self.role)):
            return dict(role=role, configured=list(self.hashes))

    def require_admin(self, role):
        if "admin" not in self.hashes or role == "observer":
            raise HTTPException(403, "Accès en lecture seule.")
        if role != "admin":
            raise HTTPException(401, "Connexion administrateur requise.")


def restrict(role, demo):
    if role == "guest" and not demo:
        raise HTTPException(403, "Les mesures réelles nécessitent une connexion.")
