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
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5174", "http://127.0.0.1:5174"],
    allow_methods=["*"],
    allow_headers=["*"],
)

client = OpenAI(
    api_key=os.getenv("OPENROUTER_API_KEY"),
    base_url="https://openrouter.ai/api/v1",
)

engine = create_engine("postgresql://postgres:chronicle123@localhost:5432/chronicle")


class PlaythroughRequest(BaseModel):
    year: int = Field(ge=1200, le=1946)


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

# Every story ends at Indian independence.
INDEPENDENCE = date(1947, 8, 15)
INDEPENDENCE_TITLE = "Independence of India"
# The chronicle may only reach independence from here: earlier, the AI must find the events in between
INDEPENDENCE_FROM = date(1946, 1, 1)


def max_gap_years(current: date) -> int:
    """Longest jump allowed to the next event: events are sparser in the record before 1700."""
    return 30 if current.year < 1700 else 15
INDEPENDENCE_MESSAGE = "India became independent on 15 August 1947. The chronicle ends here."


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
    """Start a chronicle at a year. No character: each event is told through the people it happened to."""
    with engine.connect() as connection:
        new_id = connection.execute(
            text("""
                INSERT INTO playthroughs (place, region, start_year, role, character_state, current_game_date, seed)
                VALUES ('India', 'India', :start_year, 'chronicle', '{}', :current_game_date, 0)
                RETURNING id
            """),
            {"start_year": data.year, "current_game_date": f"{data.year}-01-01"},
        ).scalar()
        connection.commit()
    return {"playthrough_id": new_id, "start_year": data.year}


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


def on_map(lat, lng) -> bool:
    """South Asia only: places elsewhere (London, Lisbon) are shown without a location."""
    return lat is not None and 5 <= lat <= 38 and 60 <= lng <= 98


def parse_coords(r: dict, lat_key: str = "lat", lng_key: str = "lng"):
    try:
        lat, lng = float(r.get(lat_key)), float(r.get(lng_key))
    except (TypeError, ValueError):
        return None, None
    return (lat, lng) if on_map(lat, lng) else (None, None)


def parse_people(r: dict) -> dict:
    """The people-centred parts of a reply: headline, voice and the other places affected. All optional."""
    voice = r.get("voice") if isinstance(r.get("voice"), dict) else {}
    elsewhere = []
    for e in r.get("elsewhere") or []:
        if not isinstance(e, dict) or not str(e.get("place") or "").strip() or not str(e.get("text") or "").strip():
            continue
        lat, lng = parse_coords(e)
        elsewhere.append({"place": str(e["place"]).strip(), "text": str(e["text"]).strip(), "lat": lat, "lng": lng})
    return {
        "headline": str(r.get("headline") or "").strip() or None,
        "voice": str(voice.get("quote") or "").strip().strip('"') or None,
        "voice_who": str(voice.get("who") or "").strip() or None,
        "elsewhere": elsewhere[:2],
    }


PEOPLE_INSTRUCTIONS = (
    "Write about what the event did to the ORDINARY PEOPLE of {place}: traders, artisans, farmers, labourers, "
    "boatmen, women, children. Prices, food, work, homes, fear, people fleeing or arriving, who lost and who "
    "gained. Rulers and generals stay in the background. Keep the history accurate: remember who actually ruled "
    "the place at that time, and do not invent events or effects that did not happen.\n"
    "- headline: what it meant for the people there, 3-9 words, NOT the event's name "
    "(e.g. \"Surat's markets stood empty for weeks\")\n"
    "- narrative: 3-5 sentences, plain and concrete, third person\n"
    "- voice: one short first-person line (max 25 words) that an ordinary person there might have said, and who "
    "they were (e.g. \"a dyer in Surat\"); no names\n"
    "- elsewhere: 0-2 other places in South Asia the event affected, each with lat, lng and one sentence on what "
    "happened to the people there\n"
)


@app.post("/playthroughs/{playthrough_id}/advance")
def advance_playthrough(playthrough_id: str):
    # 1. Load the chronicle and the events already told
    with engine.connect() as connection:
        row = connection.execute(
            text("SELECT * FROM playthroughs WHERE id = :id"),
            {"id": playthrough_id},
        ).fetchone()

        if row is None:
            raise HTTPException(status_code=404, detail="Chronicle not found")

        past_rows = connection.execute(
            text("""SELECT event_title, event_place FROM entries
                    WHERE playthrough_id = :id AND event_title IS NOT NULL ORDER BY id"""),
            {"id": playthrough_id},
        ).fetchall()

    current_date = row.current_game_date
    if current_date >= INDEPENDENCE:
        return {"finished": True, "message": INDEPENDENCE_MESSAGE}

    past_titles = [r.event_title for r in past_rows]
    recent_places = ", ".join(r.event_place for r in past_rows[-3:] if r.event_place) or "none yet"

    # 2. One call: the next real event, and what it did to the people where it happened
    already = "; ".join(past_titles) if past_titles else "none yet"
    prompt = (
        f"You are writing a people's history of India, one event at a time. The current date is {current_date}.\n\n"
        f"STEP 1. Pick the NEXT major, well-documented event in Indian history that happens AFTER {current_date} "
        f"(in {current_date.year} or later: everything before that has already been told) and no later than "
        f"{INDEPENDENCE} (Indian independence, where this chronicle ends), and within {max_gap_years(current_date)} "
        f"years of {current_date.year}: the very next turning point, not a later one. "
        f"Do not repeat any of these events: {already}. "
        f"Vary the regions of India; the last events were in: {recent_places}. Give its exact date and the city or "
        f"town in South Asia where it mainly happened, with approximate latitude and longitude.\n\n"
        f"STEP 2. " + PEOPLE_INSTRUCTIONS.format(place="that place") + "\n"
        f'Reply with ONLY a JSON object: {{"event_title": "...", "event_date": "YYYY-MM-DD", "event_place": "...", '
        f'"event_lat": 0.0, "event_lng": 0.0, "headline": "...", "narrative": "...", '
        f'"voice": {{"quote": "...", "who": "..."}}, "elsewhere": [{{"place": "...", "lat": 0.0, "lng": 0.0, "text": "..."}}]}}\n'
        f'Only if the date is already in 1946 or 1947 and nothing is left before independence, reply with '
        f'{{"event_title": "FINISHED"}}.'
    )

    used = {t.strip().lower() for t in past_titles}

    def valid_event(r: dict) -> dict:
        title = str(r.get("event_title", "")).strip()
        too_early = current_date < INDEPENDENCE_FROM
        if title.upper() == "FINISHED":
            if too_early:
                raise BadReply(f"said FINISHED in {current_date.year}, decades of events are left")
            return {"finished": True}
        narrative = str(r.get("narrative", "")).strip()
        if not title or not narrative:
            raise BadReply("reply was missing the event or the narrative")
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
        if new_date == INDEPENDENCE and too_early:
            raise BadReply(f"jumped to independence from {current_date.year}, skipping the events in between")
        if new_date.year - current_date.year > max_gap_years(current_date) and new_date != INDEPENDENCE:
            raise BadReply(f"jumped from {current_date.year} to {new_date.year}, skipping the events in between")
        lat, lng = parse_coords(r, "event_lat", "event_lng")
        place = str(r.get("event_place") or "").strip() or None
        if lat is None:
            place = None  # off the map or missing: shown without a location
        return {"finished": False, "title": title, "narrative": narrative, "new_date": new_date,
                "place": place, "lat": lat, "lng": lng, **parse_people(r)}

    result = ask_llm(prompt, max_tokens=3000, validate=valid_event)

    # 3. History always ends with independence, told the same way every time
    if result["finished"] or result["new_date"] == INDEPENDENCE:
        result = independence_entry()

    # 4. Save the entry and move the chronicle forward
    new_date = result["new_date"]
    with engine.connect() as connection:
        connection.execute(
            text("""
                INSERT INTO entries (playthrough_id, date_range_start, date_range_end, narrative, events_referenced,
                                     event_title, event_place, headline, voice, voice_who, elsewhere)
                VALUES (:playthrough_id, :start, :end, :narrative, :event_ids,
                        :event_title, :event_place, :headline, :voice, :voice_who, :elsewhere)
            """),
            {
                "playthrough_id": playthrough_id,
                "start": current_date,
                "end": new_date,
                "narrative": result["narrative"],
                "event_ids": [],
                "event_title": result["title"],
                "event_place": result["place"],
                "headline": result["headline"],
                "voice": result["voice"],
                "voice_who": result["voice_who"],
                "elsewhere": json.dumps(result["elsewhere"]),
            },
        )
        connection.execute(
            text("UPDATE playthroughs SET current_game_date = :new_date WHERE id = :id"),
            {"new_date": new_date, "id": playthrough_id},
        )
        connection.commit()

    final = new_date == INDEPENDENCE
    return {
        "finished": False,
        "event_title": result["title"],
        "new_date": str(new_date),
        "event_place": result["place"],
        "event_lat": result["lat"],
        "event_lng": result["lng"],
        "headline": result["headline"],
        "narrative": result["narrative"],
        "voice": result["voice"],
        "voice_who": result["voice_who"],
        "elsewhere": result["elsewhere"],
        # Independence is the last event: tell the frontend so it can end the chronicle straight away
        "final": final,
        "message": INDEPENDENCE_MESSAGE if final else None,
    }


INDEPENDENCE_FALLBACK = {
    "headline": "Delhi celebrated while families waited for news",
    "narrative": (
        "At midnight crowds filled the streets of Delhi to hear that India was free, and the next day people "
        "gathered in their thousands to see the flag raised at the Red Fort. Shopkeepers handed out sweets and "
        "children waved paper flags. But many families in the city had relatives across the new border, and "
        "trains from Punjab were already arriving full of people who had lost everything."
    ),
    "voice": "We danced all night. In the morning my father sat by the radio, waiting for news of his brother in Lahore.",
    "voice_who": "a schoolgirl in Delhi",
    "elsewhere": [
        {"place": "Lahore", "lat": 31.55, "lng": 74.34,
         "text": "Hindu and Sikh families left their homes for India while violence spread through the city."},
        {"place": "Calcutta", "lat": 22.57, "lng": 88.36,
         "text": "The city celebrated quietly, still shaken by the riots of the year before."},
    ],
}


def independence_entry() -> dict:
    """The last entry: 15 August 1947 in Delhi, through the eyes of its people."""
    prompt = (
        "On 15 August 1947 India became independent. " + PEOPLE_INSTRUCTIONS.format(place="Delhi") +
        "Use only well-known facts (Nehru's 'tryst with destiny' speech at midnight, the flag raised at the Red Fort, "
        "the celebrations, and the grief and fear of Partition). "
        'Reply with ONLY a JSON object: {"headline": "...", "narrative": "...", '
        '"voice": {"quote": "...", "who": "..."}, "elsewhere": [{"place": "...", "lat": 0.0, "lng": 0.0, "text": "..."}]}'
    )

    def valid(r: dict) -> dict:
        narrative = str(r.get("narrative", "")).strip()
        if not narrative:
            raise BadReply("empty independence entry")
        return {"narrative": narrative, **parse_people(r)}

    try:
        people = ask_llm(prompt, max_tokens=2000, validate=valid)
    except HTTPException:
        people = INDEPENDENCE_FALLBACK
    return {"title": INDEPENDENCE_TITLE, "new_date": INDEPENDENCE, "place": "Delhi", "lat": 28.61, "lng": 77.21,
            "headline": people["headline"] or INDEPENDENCE_FALLBACK["headline"], "narrative": people["narrative"],
            "voice": people["voice"], "voice_who": people["voice_who"], "elsewhere": people["elsewhere"]}
