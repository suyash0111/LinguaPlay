from fastapi import HTTPException, Request


def require_json(request: Request) -> None:
    media_type = request.headers.get("content-type", "").split(";", 1)[0]
    if media_type.strip().lower() != "application/json":
        raise HTTPException(status_code=415, detail="Send an application/json body.")
