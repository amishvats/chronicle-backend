-- Chronicle database tables. Run once on an empty "chronicle" database.

CREATE TABLE IF NOT EXISTS playthroughs (
    id                serial PRIMARY KEY,
    place             text NOT NULL,
    region            text,
    start_year        integer NOT NULL,
    role              text NOT NULL,
    character_state   jsonb,
    current_game_date date NOT NULL,
    seed              integer,
    created_at        timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS entries (
    id                serial PRIMARY KEY,
    playthrough_id    integer NOT NULL REFERENCES playthroughs(id) ON DELETE CASCADE,
    date_range_start  date,
    date_range_end    date,
    narrative         text,
    events_referenced integer[] DEFAULT '{}',
    event_title       text,
    created_at        timestamptz DEFAULT now(),
    headline          text,
    around            text,
    event_place       text,
    voice             text,
    voice_who         text,
    elsewhere         jsonb
);

CREATE TABLE IF NOT EXISTS historical_events (
    id          serial PRIMARY KEY,
    title       text NOT NULL,
    description text,
    region      text,
    start_date  date,
    end_date    date,
    severity    integer,
    category    text
);
