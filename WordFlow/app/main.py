from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import accounts, routes, simulation
from .database import STATIC, database_path, open_database


def create_app(path: Path | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app):
        app.state.engine = open_database(path or database_path())
        try:
            yield
        finally:
            app.state.engine.dispose()

    app = FastAPI(title="WordFlow", lifespan=lifespan)

    @app.middleware("http")
    async def check_request(request: Request, call_next):
        if request.method in {"POST", "PUT", "DELETE", "PATCH"}:
            if request.headers.get("X-WordFlow") != "1":
                return JSONResponse(
                    {"detail": "Запрос отклонён."}, status_code=403
                )
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request, exc):
        return JSONResponse(
            {"detail": "Проверьте значения полей."}, status_code=422
        )

    @app.get("/", include_in_schema=False)
    def home():
        return FileResponse(STATIC / "index.html")

    @app.get("/health")
    def health():
        return {"status": "ok"}

    app.include_router(accounts.router)
    app.include_router(routes.router)
    app.include_router(simulation.router)
    app.mount("/static", StaticFiles(directory=STATIC))
    return app


app = create_app()
