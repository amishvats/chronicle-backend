# Chronicle: a people's history of India

Pick a year between 1200 and 1946 and move forward event by event until Independence on 15 August 1947. Each event is told through the ordinary people of the place where it happened.

- `main.py`: the FastAPI backend (Postgres, plus free AI models through OpenRouter)
- `chronicle-frontend/`: the React + Vite frontend

## What you need

- Python 3.11 or newer
- Node.js 20 or newer
- Docker (for Postgres)
- An OpenRouter API key, free from https://openrouter.ai/keys

## Setup (once)

```bash
git clone https://github.com/amishvats/chronicle-backend.git
cd chronicle-backend

# 1. Database
docker run -d --name chronicle-db -e POSTGRES_PASSWORD=chronicle123 -e POSTGRES_DB=chronicle -p 5432:5432 postgres:16
# wait a few seconds for it to start, then create the tables
docker exec -i chronicle-db psql -U postgres -d chronicle < schema.sql

# 2. Backend
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
echo "OPENROUTER_API_KEY=your-key-here" > .env

# 3. Frontend
cd chronicle-frontend
npm install
```

## Run

In two terminals:

```bash
# terminal 1, in chronicle-backend/
source venv/bin/activate        # Windows: venv\Scripts\activate
uvicorn main:app --port 8000

# terminal 2, in chronicle-backend/chronicle-frontend/
npm run dev
```

Open http://localhost:5173.

If port 8000 is taken, run the backend on another port (for example `--port 8001`) and create `chronicle-frontend/.env.local` with `VITE_API_URL=http://localhost:8001`.

Next time, start the database with `docker start chronicle-db`.

The free AI allows about 50 requests a day. It resets at midnight UTC. "Try a sample" works without the AI.
