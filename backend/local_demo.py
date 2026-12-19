"""Loopback-only launcher for classroom demonstrations."""

import os
import secrets

import uvicorn

if __name__ == "__main__":
    # Local process only. A saved environment hash must not shadow this password.
    os.environ["ADMIN_PASSWORD_HASH"] = ""
    os.environ["ADMIN_PASSWORD"] = secrets.token_urlsafe(18)
    print("http://127.0.0.1:8000/login")
    print("Mot de passe temporaire (administrateur) :", os.environ["ADMIN_PASSWORD"])
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, workers=1)
