# Revision Register

A rule-based spaced-revision tracker for exam prep — built on the classic
**Leitner box system**. No AI, no ML, just deterministic scheduling logic:
mark a topic "Easy" or "Hard" after revising it, and the register tells you
exactly when to look at it again.

## How the scheduling works

Every new topic starts in **Box 1**. Each time you revise it:

- **Easy** → box goes up one level (max Box 5), next revision is pushed further out
- **Hard** → box resets to Box 1, you'll see it again tomorrow

| Box | Next revision |
|-----|----------------|
| 1   | 1 day  |
| 2   | 3 days |
| 3   | 7 days |
| 4   | 16 days |
| 5   | 35 days |

"Readiness %" is just the average box level across all topics — plain
arithmetic, not a model.

## Run locally

```bash
cd backend
python -m venv venv
venv\Scripts\activate       # Windows
# source venv/bin/activate  # Mac/Linux

pip install -r requirements.txt
python app.py
```

Open `http://127.0.0.1:5000` — Flask serves both the API and the frontend,
so there's only one server to run.

## Project structure

```
study-planner/
├── backend/
│   ├── app.py            # Flask API + box-scheduling logic
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── script.js
└── README.md
```

## Deploy

Ready to deploy as-is (gunicorn is already in requirements.txt) — works on
Render, Railway, or PythonAnywhere. Come back and I'll walk you through it
step by step, then we'll push it to GitHub.
