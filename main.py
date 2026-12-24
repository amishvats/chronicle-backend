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
from pydantic import BaseModel
from sqlalchemy import create_engine, text
from dotenv import load_dotenv
from openai import OpenAI
from datetime import date
import json
import os

load_dotenv()
MODEL = os.getenv("MODEL_NAME", "anthropic/claude-haiku-4.5")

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
    place: str
    year: int
    role: str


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


MODELS = [
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "nvidia/nemotron-3.5-lightning:free",
]

def ask_llm(prompt: str, max_tokens: int, tries: int = 4) -> dict:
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
            time.sleep(3)
            continue

        choice = response.choices[0]
        print(f"TRY {attempt}: finish={choice.finish_reason} model={response.model}")

        content = (choice.message.content or "").strip()
        if choice.finish_reason == "length" or not content:
            last_error = f"reply was cut off or empty (finish={choice.finish_reason})"
            continue

        try:
            return extract_json(content)
        except HTTPException:
            last_error = "model returned invalid JSON"
            continue

    raise HTTPException(status_code=502, detail=f"LLM failed after {tries} tries: {last_error}")


@app.post("/playthroughs")
def create_playthrough(data: PlaythroughRequest):
    prompt = (
        f"Create a fictional character living in {data.place}, India in the year {data.year}, "
        f"working as a {data.role}. Respond with ONLY a compact one-line JSON object with exactly "
        f"these fields: name, age (number), occupation, location, personality_traits (list of 3 "
        f"single words). No extra text, just the JSON."
    )
    character_state = ask_llm(prompt, max_tokens=800)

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

    return {"playthrough_id": new_id, "region": "India", "character_state": character_state}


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
        "character_state": row.character_state,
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

    # 2. Ask the LLM for the next event AND the diary entry in one call
    already = "; ".join(past_titles) if past_titles else "none yet"
    prompt = (
        f"A fictional character named {character_name}, a {row.role} living in {row.place}, India, "
        f"is living through history. The current date is {current_date}.\n\n"
        f"Pick the NEXT major, well-documented event in Indian history that happens AFTER {current_date}. "
        f"It should be relevant to Indian history overall. "
        f"Do not repeat any of these events already used: {already}.\n\n"
        f"Then write a short first-person diary entry (2-4 sentences) as {character_name}, "
        f"experiencing or hearing about that event. Only use real, well-known facts; do not invent facts.\n\n"
        f'Reply with ONLY a JSON object: {{"event_title": "...", "event_date": "YYYY-MM-DD", "narrative": "..."}}\n'
        f'If there is no further well-documented event, reply with {{"event_title": "FINISHED"}}.'
    )

    result = ask_llm(prompt, max_tokens=3000)

    # 3. Story over?
    title = str(result.get("event_title", "")).strip()
    if title.upper() == "FINISHED":
        return {"finished": True, "message": "No further events. Your story ends here."}

    # 4. Validate the date and narrative
    narrative = str(result.get("narrative", "")).strip()
    try:
        new_date = date.fromisoformat(str(result.get("event_date", "")))
    except ValueError:
        raise HTTPException(status_code=502, detail="Model returned an invalid date. Try again.")

    if new_date <= current_date:
        raise HTTPException(status_code=502, detail="Model returned a date in the past. Try again.")
    if not title or not narrative:
        raise HTTPException(status_code=502, detail="Model reply was incomplete. Try again.")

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
    }