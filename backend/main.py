import json
import sqlite3
from datetime import date
from typing import Annotated, Literal

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from . import store, private_food
from .api import Problem, body, install_guards
from .dish import install_dish
from .rules import rule, source
from .xiaoxu import install_xiaoxu

Domain = Literal["meals", "personalFoods"]


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Create(Command):
    action: Literal["create"]
    domain: Domain
    requestId: str = Field(min_length=1, max_length=128)
    input: dict
    name: str = ""


class Remove(Command):
    action: Literal["remove"]
    domain: Domain
    id: str
    revision: int = Field(ge=1, le=2**53-1)


class Update(Command):
    action: Literal["update"]
    domain: Literal["meals"]
    id: str
    revision: int = Field(ge=1, le=2**53-1)
    input: dict


class Settings(Command):
    action: Literal["settings"]
    domain: Literal["meals"]
    mode: Literal["personal", "target"]
    target: float | None
    personal: dict | None
    effectiveDate: str
    version: int


class Restore(Command):
    action: Literal["restore"]
    domain: Domain
    version: int
    data: dict


commands = TypeAdapter(Annotated[Create | Remove | Update | Settings | Restore, Field(discriminator="action")])


def execute(path, raw, nutrition=None):
    cmd = commands.validate_python(raw)
    domain = cmd.domain
    with store.session(path, write=True) as db:
        state = db.execute("SELECT * FROM state").fetchone()
        result = None
        if isinstance(cmd, Create):
            result = store.create(db, domain, cmd, nutrition)
        elif isinstance(cmd, (Update, Remove)):
            result = store.change(db, domain, cmd, nutrition)
        elif isinstance(cmd, Settings):
            if state["settings_version"] != cmd.version:
                store.conflict()
            settings = rule("settings", {**cmd.model_dump(), "previous": json.loads(state["settings"])})
            db.execute("UPDATE state SET settings=?,settings_version=settings_version+1", (store.encode(settings),))
        elif isinstance(cmd, Restore):
            if state[domain] != cmd.version:
                store.conflict()
            store.merge(db, cmd)
        db.execute(f"UPDATE state SET {domain}={domain}+1")
        return {"result": result}


def check_dates(request, day, start, end):
    params = request.query_params
    try:
        if any(len(params.getlist(k)) > 1 for k in ("day", "start", "end")):
            raise ValueError
        for value in (day, start, end):
            if value is not None and date.fromisoformat(value).isoformat() != value:
                raise ValueError
        if (start is None) != (end is None) or (start is not None and (day is not None or start > end)):
            raise ValueError
    except ValueError:
        raise Problem(400, "invalid_date", "请指定单日或完整起止日期，格式为 YYYY-MM-DD。") from None


def create_app(path, *, allowed=(), nutrition=None, phone=False, xiaoxu_reader=None, xiaoxu_cloud=None, **dish):
    source()  # Fail before touching storage if the deployment is incomplete.
    if nutrition is not None:
        from contextlib import closing
        try:
            nutrition = private_food.external(nutrition, path)
            if phone:
                nutrition = private_food.PhoneLibrary(nutrition)
            with closing(private_food.connect(nutrition)):
                pass
        except (ValueError, sqlite3.Error, OSError, TypeError):
            raise RuntimeError("个人营养库不可用，请检查配置、许可和文件。") from None
    store.init(path)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    install_guards(app, allowed)
    install_dish(app, **dish)
    install_xiaoxu(app, None if phone else xiaoxu_reader, cloud=None if phone else xiaoxu_cloud)

    @app.exception_handler(sqlite3.Error)
    async def unavailable(_, error):
        from .api import response
        return response(Problem(503, "database", "无法访问记录库，请保留输入并检查存储。"))

    @app.post("/api/nutrition")
    async def nutrition_lookup(request: Request):
        try:
            return await run_in_threadpool(private_food.query, nutrition, await body(request))
        except (ValueError, TypeError, KeyError, OverflowError, RecursionError):
            raise Problem(400, "nutrition", "请检查个人食材、称重或样品条件。") from None

    @app.get("/api/meals")
    def meals(request: Request, day: str | None = None, start: str | None = None, end: str | None = None,
              frequentOn: str | None = None):
        check_dates(request, day, start, end)
        if frequentOn is not None:
            if any(v is not None for v in (day, start, end)) or len(request.query_params.getlist("frequentOn")) != 1:
                raise Problem(400, "invalid_date", "常吃查询请只指定截止日。")
            check_dates(request, frequentOn, None, None)
        with store.session(path) as db:
            if frequentOn is not None:
                return store.frequent(db, frequentOn, personal=nutrition is not None)
            state = db.execute("SELECT settings, settings_version FROM state").fetchone()
            return dict(settings=json.loads(state[0]), settingsVersion=state[1],
                        **({"privateNutrition": True} if nutrition is not None else {}),
                        records=store.records(db, "meals", day, start=start, end=end))

    @app.get("/api/personal-foods")
    def templates():
        with store.session(path) as db:
            return store.records(db, "personalFoods")

    @app.get("/api/backup")
    def backup():
        with store.session(path) as db:
            versions = dict(db.execute("SELECT meals,personalFoods FROM state").fetchone())
            return {"text": store.export(db), "versions": versions}

    @app.post("/api/write")
    async def write(request: Request):
        try:
            return await run_in_threadpool(execute, path, await body(request, store.LIMIT + 2048), nutrition)
        except (ValueError, KeyError, TypeError, RecursionError, OverflowError):
            raise Problem(400, "invalid_data", "记录、目标或营养快照无效，未保存。请检查输入。") from None

    return app
