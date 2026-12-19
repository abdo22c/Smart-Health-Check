"""Times are UTC Unix milliseconds. A service owns its checks and incidents."""

from sqlalchemy import ForeignKey, Index, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Settings(Base):
    __tablename__ = "settings"
    id: Mapped[int] = mapped_column(primary_key=True)
    interval: Mapped[int] = mapped_column(default=60)


class Service(Base):
    __tablename__ = "services"
    __table_args__ = {"sqlite_autoincrement": True}
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    url: Mapped[str] = mapped_column(unique=True)
    demo: Mapped[bool]
    paused: Mapped[bool] = mapped_column(default=False)
    scenario: Mapped[str] = mapped_column(default="up")


class Check(Base):
    __tablename__ = "checks"
    __table_args__ = (Index("history", "service_id", "id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    service_id: Mapped[int] = mapped_column(
        ForeignKey("services.id", ondelete="CASCADE")
    )
    time: Mapped[int]
    code: Mapped[int | None]
    ms: Mapped[int]
    status: Mapped[str]
    error: Mapped[str | None]


class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (
        Index("one_open", "service_id", unique=True, sqlite_where=text("end IS NULL")),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    service_id: Mapped[int] = mapped_column(
        ForeignKey("services.id", ondelete="CASCADE")
    )
    start: Mapped[int]
    end: Mapped[int | None]
    error: Mapped[str]
