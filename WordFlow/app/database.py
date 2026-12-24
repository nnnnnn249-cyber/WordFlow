import os
from collections.abc import Iterator
from pathlib import Path

from fastapi import Request
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "app" / "static"


class Base(DeclarativeBase):
    pass


def open_database(path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False, "timeout": 10},
    )

    @event.listens_for(engine, "connect")
    def configure(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        version = conn.exec_driver_sql("PRAGMA user_version").scalar()
        if version == 0:
            # В старой версии был дополнительный этап на 14-й день.
            conn.exec_driver_sql(
                "UPDATE cards SET stage = CASE "
                "WHEN stage = 0 THEN 1 WHEN stage >= 4 THEN stage - 1 "
                "ELSE stage END WHERE due IS NOT NULL"
            )
        if version < 2:
            columns = conn.exec_driver_sql("PRAGMA table_info(cards)")
            if "previewed" not in {row[1] for row in columns}:
                conn.exec_driver_sql("ALTER TABLE cards ADD previewed DATE")
        if version < 3:
            columns = conn.exec_driver_sql("PRAGMA table_info(users)")
            if "intervals" not in {row[1] for row in columns}:
                conn.exec_driver_sql(
                    "ALTER TABLE users ADD intervals JSON NOT NULL "
                    "DEFAULT '[1, 3, 7, 30]'"
                )
            conn.exec_driver_sql("PRAGMA user_version = 3")
    return engine


def database_path():
    return Path(os.getenv("WORDFLOW_DB", ROOT / "data" / "wordflow.db"))


def get_db(request: Request) -> Iterator[Session]:
    with Session(request.app.state.engine, expire_on_commit=False) as db:
        yield db
