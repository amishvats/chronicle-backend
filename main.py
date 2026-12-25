# cd chronicle-backend
# .\venv\Scripts\Activate.ps1
# uvicorn main:app --reload
# docker start chronicle-db 
#  docker ps
# docker exec -it chronicle-db psql -U postgres
# \c chronicle
# docker start chronicle-db

import time
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, text
from dotenv import load_dotenv
from openai import OpenAI
from datetime import date
import json
import os

load_dotenv()

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

client = OpenAI(
    api_key=os.getenv("OPENROUTER_API_KEY"),
    base_url="https://openrouter.ai/api/v1",
)

engine = create_engine("postgresql://postgres:chronicle123@localhost:5432/chronicle")


class PlaythroughRequest(BaseModel):
    place: str = Field(min_length=1, max_length=80)
    year: int = Field(ge=1200, le=1946)
    role: str = Field(min_length=1, max_length=80)
    name: str | None = Field(default=None, max_length=60)


def extract_json(raw: str) -> dict:
    """Pull the first {...} block out of the model's reply and parse it."""
    start = raw.find("{")
    end = raw.rfind("}")
    if start == -1 or end == -1:
        raise HTTPException(status_code=502, detail="Model returned no JSON. Try again.")
    try:
        return json.loads(raw[start:end + 1])
    except json.JSONDecodeError:
        raise HTTPException(status_code=502, detail="Model returned invalid JSON. Try again.")


# Models are tried in turn. Set LLM_MODELS in .env (comma separated) to use others, e.g. a paid model
# once the OpenRouter account has credit: LLM_MODELS=anthropic/claude-haiku-4.5
FREE_MODELS = [
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "nvidia/nemotron-3.5-lightning:free",
]
MODELS = [m.strip() for m in os.getenv("LLM_MODELS", "").split(",") if m.strip()] or FREE_MODELS

DAILY_LIMIT_MESSAGE = (
    "The free AI limit for today is used up (OpenRouter allows about 50 free requests a day). "
    "It resets at midnight UTC (5:30 AM in India)."
)
NO_CREDIT_MESSAGE = "The OpenRouter account has no credit left for this model. Add credit on OpenRouter, or remove LLM_MODELS from .env to use the free models."

MIN_AGE, MAX_START_AGE = 16, 50
# Every story ends at Indian independence.
INDEPENDENCE = date(1947, 8, 15)
INDEPENDENCE_TITLE = "Independence of India"
INDEPENDENCE_MESSAGE = "India became independent on 15 August 1947. Your story ends here."


def public_state(state: dict) -> dict:
    """The character as the player may see it: internal keys start with _."""
    return {k: v for k, v in state.items() if not k.startswith("_")}


class BadReply(ValueError):
    """The model answered, but the answer is unusable. Raised by validators so ask_llm retries."""


def ask_llm(prompt: str, max_tokens: int, tries: int = 6, validate=None) -> dict:
    """Ask the free models in turn until one gives a usable JSON reply.

    `validate`, if given, receives the parsed JSON and returns the cleaned value,
    or raises BadReply to make us try again with the next model.
    """
    last_error = "unknown error"
    for attempt in range(1, tries + 1):
        model = MODELS[(attempt - 1) % len(MODELS)]
        extra = {"reasoning": {"enabled": False}} if "nemotron" in model else {}
        try:
            response = client.chat.completions.create(
                model=model,
                max_tokens=max_tokens,
                timeout=25,
                extra_body=extra,
                messages=[{"role": "user", "content": prompt}],
            )
        except Exception as e:
            last_error = str(e)
            print(f"TRY {attempt} ({model}): API error: {last_error[:200]}")
            # Retrying cannot help with these, and each retry would use up more of the quota
            if "free-models-per-day" in last_error:
                raise HTTPException(status_code=503, detail=DAILY_LIMIT_MESSAGE)
            if "402" in last_error:
                raise HTTPException(status_code=503, detail=NO_CREDIT_MESSAGE)
            # Rate limits clear up after a moment; wait a little longer each full round of models
            time.sleep(1 + 2 * ((attempt - 1) // len(MODELS)))
            continue

        choice = response.choices[0]
        print(f"TRY {attempt}: finish={choice.finish_reason} model={response.model}")

        content = (choice.message.content or "").strip()
        if choice.finish_reason == "length" or not content:
            last_error = f"reply was cut off or empty (finish={choice.finish_reason})"
            continue

        try:
            data = extract_json(content)
        except HTTPException:
            last_error = "model returned invalid JSON"
            continue

        if validate is None:
            return data
        try:
            return validate(data)
        except BadReply as e:
            last_error = str(e)
            print(f"TRY {attempt} ({model}): unusable reply: {last_error}")
            continue

    if "429" in last_error:
        detail = "The free AI models are busy right now (rate limited). Wait a few seconds and try again."
    else:
        detail = f"The AI could not produce a usable answer after {tries} tries ({last_error}). Try again."
    raise HTTPException(status_code=502, detail=detail)


@app.post("/playthroughs")
def create_playthrough(data: PlaythroughRequest):
    player_name = (data.name or "").strip()
    named = f'named "{player_name}" ' if player_name else ""
    prompt = (
        f"Create a fictional character {named}living in {data.place}, India in the year {data.year}, "
        f"working as a {data.role}. Respond with ONLY a compact one-line JSON object with exactly "
        f"these fields: name, age (number), occupation, location, personality_traits (list of 3 "
        f"single words). No extra text, just the JSON."
    )
    def valid_character(c: dict) -> dict:
        if player_name:
            c["name"] = player_name  # the player's own name, whatever the model wrote
        if not str(c.get("name") or "").strip():
            raise BadReply("character has no name")
        traits = c.get("personality_traits")
        if not isinstance(traits, list) or not traits:
            raise BadReply("character has no personality_traits list")
        try:
            c["age"] = int(c.get("age"))
        except (TypeError, ValueError):
            raise BadReply("character age is not a number")
        # Keep starting ages sensible so there is a life left to play
        c["age"] = min(MAX_START_AGE, max(MIN_AGE, c["age"]))
        c.setdefault("occupation", data.role)
        c.setdefault("location", data.place)
        return c

    character_state = ask_llm(prompt, max_tokens=800, validate=valid_character)

    with engine.connect() as connection:
        result = connection.execute(
            text("""
                INSERT INTO playthroughs (place, region, start_year, role, character_state, current_game_date, seed)
                VALUES (:place, :region, :start_year, :role, :character_state, :current_game_date, :seed)
                RETURNING id
            """),
            {
                "place": data.place,
                "region": "India",
                "start_year": data.year,
                "role": data.role,
                "character_state": json.dumps(character_state),
                "current_game_date": f"{data.year}-01-01",
                "seed": 12345,
            },
        )
        connection.commit()
        new_id = result.fetchone()[0]

    return {"playthrough_id": new_id, "region": "India", "character_state": public_state(character_state)}


@app.get("/test-db")
def test_db():
    connection = engine.connect()
    connection.close()
    return {"status": "connected"}


@app.get("/playthroughs/{playthrough_id}")
def get_playthrough(playthrough_id: str):
    with engine.connect() as connection:
        result = connection.execute(
            text("SELECT * FROM playthroughs WHERE id = :playthrough_id"),
            {"playthrough_id": playthrough_id},
        )
        row = result.fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Playthrough not found")

    return {
        "id": row.id,
        "place": row.place,
        "role": row.role,
        "start_year": row.start_year,
        "current_game_date": str(row.current_game_date),
        "character_state": public_state(row.character_state),
    }


@app.get("/events")
def get_events():
    with engine.connect() as connection:
        rows = connection.execute(text("SELECT * FROM historical_events")).fetchall()
    return [
        {
            "id": row.id,
            "title": row.title,
            "description": row.description,
            "region": row.region,
            "start_date": str(row.start_date),
            "end_date": str(row.end_date),
            "severity": row.severity,
            "category": row.category,
        }
        for row in rows
    ]


@app.post("/playthroughs/{playthrough_id}/advance")
def advance_playthrough(playthrough_id: str):
    # 1. Load the playthrough and the titles of events already used
    with engine.connect() as connection:
        row = connection.execute(
            text("SELECT * FROM playthroughs WHERE id = :id"),
            {"id": playthrough_id},
        ).fetchone()

        if row is None:
            raise HTTPException(status_code=404, detail="Playthrough not found")

        past_rows = connection.execute(
            text("SELECT event_title FROM entries WHERE playthrough_id = :id AND event_title IS NOT NULL ORDER BY id"),
            {"id": playthrough_id},
        ).fetchall()

    current_date = row.current_game_date
    past_titles = [r.event_title for r in past_rows]

    state = row.character_state
    if isinstance(state, str):
        state = json.loads(state)
    character_name = state.get("name", "the character")

    if current_date >= INDEPENDENCE:
        return {"finished": True, "message": INDEPENDENCE_MESSAGE}


    # 2. Ask the LLM for the next event AND the diary entry in one call
    already = "; ".join(past_titles) if past_titles else "none yet"
    prompt = (
        f"A fictional character named {character_name}, a {row.role} living in {row.place}, India, "
        f"is living through history. The current date is {current_date}.\n\n"
        f"Pick the NEXT major, well-documented event in Indian history that happens AFTER {current_date} "
        f"and no later than {INDEPENDENCE} (Indian independence, where this story ends). "
        f"If nothing major is left before then, pick Indian independence itself, dated {INDEPENDENCE}. "
        f"It should be relevant to Indian history overall. "
        f"Do not repeat any of these events already used: {already}.\n\n"
        f"Then write a short first-person diary entry (2-4 sentences) as {character_name}, "
        f"experiencing or hearing about that event. Only use real, well-known facts; do not invent facts.\n\n"
        f"Also give the city or town where the event mainly took place, with its approximate latitude and longitude.\n\n"
        f'Reply with ONLY a JSON object: {{"event_title": "...", "event_date": "YYYY-MM-DD", "narrative": "...", '
        f'"event_place": "...", "event_lat": 0.0, "event_lng": 0.0}}\n'
        f'If there is no further well-documented event, reply with {{"event_title": "FINISHED"}}.'
    )

    used = {t.strip().lower() for t in past_titles}

    def valid_event(r: dict) -> dict:
        title = str(r.get("event_title", "")).strip()
        if title.upper() == "FINISHED":
            return {"finished": True}
        narrative = str(r.get("narrative", "")).strip()
        if not title or not narrative:
            raise BadReply("reply was missing the title or the diary entry")
        if title.lower() in used:
            raise BadReply(f"repeated an event already used: {title}")
        try:
            new_date = date.fromisoformat(str(r.get("event_date", "")))
        except ValueError:
            raise BadReply(f"invalid date {r.get('event_date')!r}")
        if new_date > INDEPENDENCE:
            raise BadReply(f"date {new_date} is after independence ({INDEPENDENCE})")
        if new_date <= current_date:
            raise BadReply(f"date {new_date} is not after {current_date}")

        # Location is optional: the frontend map copes when it is missing
        place = str(r.get("event_place") or "").strip() or None
        try:
            lat, lng = float(r.get("event_lat")), float(r.get("event_lng"))
            if not (-90 <= lat <= 90 and -180 <= lng <= 180):
                raise ValueError
        except (TypeError, ValueError):
            lat = lng = None
        return {"finished": False, "title": title, "narrative": narrative, "new_date": new_date,
                "place": place, "lat": lat, "lng": lng}

    result = ask_llm(prompt, max_tokens=3000, validate=valid_event)

    # 3. History always ends with independence.
    if result["finished"]:
        # The AI ran out of events: jump straight to independence
        result = {"finished": False, "title": INDEPENDENCE_TITLE, "narrative": None, "new_date": INDEPENDENCE,
                  "place": "Delhi", "lat": 28.61, "lng": 77.21}
    if result["new_date"] == INDEPENDENCE:
        # Same title and place every time, so the last event looks the same in every story
        result.update(title=INDEPENDENCE_TITLE, place="Delhi", lat=28.61, lng=77.21)
        if not result["narrative"]:
            result["narrative"] = independence_entry(character_name, row.role, row.place)

    title, narrative, new_date = result["title"], result["narrative"], result["new_date"]
    place, lat, lng = result["place"], result["lat"], result["lng"]

    # 5. Save the entry and move the character forward in time
    with engine.connect() as connection:
        connection.execute(
            text("""
                INSERT INTO entries (playthrough_id, date_range_start, date_range_end, narrative, events_referenced, event_title)
                VALUES (:playthrough_id, :start, :end, :narrative, :event_ids, :event_title)
            """),
            {
                "playthrough_id": playthrough_id,
                "start": current_date,
                "end": new_date,
                "narrative": narrative,
                "event_ids": [],
                "event_title": title,
            },
        )
        connection.execute(
            text("UPDATE playthroughs SET current_game_date = :new_date WHERE id = :id"),
            {"new_date": new_date, "id": playthrough_id},
        )
        connection.commit()

    return {
        "finished": False,
        "event_title": title,
        "narrative": narrative,
        "new_date": str(new_date),
        "event_place": place,
        "event_lat": lat,
        "event_lng": lng,
        # Independence is the last event: tell the frontend so it can end the story straight away
        "final": new_date == INDEPENDENCE,
        "message": INDEPENDENCE_MESSAGE if new_date == INDEPENDENCE else None,
    }


def independence_entry(name: str, role: str, place: str) -> str:
    """The diary entry for 15 August 1947, when the AI did not write one."""
    prompt = (
        f"{name}, a {role} in {place}, India, hears that India has become independent "
        f"at midnight on 15 August 1947. Write their diary entry for that day, first person, 2-4 sentences, "
        f"using only well-known facts (Nehru's 'tryst with destiny' speech, the new flag, the joy, and the "
        f"grief of Partition). Reply with ONLY a JSON object: {{\"narrative\": \"...\"}}"
    )

    def valid(r: dict) -> str:
        text_ = str(r.get("narrative", "")).strip()
        if not text_:
            raise BadReply("empty independence entry")
        return text_

    try:
        return ask_llm(prompt, max_tokens=1500, validate=valid)
    except HTTPException:
        return (f"At midnight the radio said we are free. People in {place} are lighting lamps and singing, "
                f"but there is fear in the news from Punjab and Bengal too. I never thought I would see this day.")
