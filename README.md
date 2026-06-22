# AI Quiz Generator

Turn any PowerPoint presentation into an interactive quiz in under a minute — powered by AI.

## What it does

Upload a `.pptx` file and the app extracts all slide content, then uses an AI model to generate a fully configured quiz. After completing the quiz, you get a detailed performance breakdown with per-question AI explanations.

## Features

- **3 Question Types** — Multiple Choice (MCQ), True/False, and Fill-in-the-Blank, mixed intelligently (~70/15/15 split)
- **Difficulty Levels** — Simple (direct recall), Medium (comprehension), Complex (analysis & synthesis)
- **Hint System** — 3 lifeline hints per quiz to eliminate a wrong answer on tough questions
- **Overall Analysis** — Per-type performance breakdown, topics to review, and a personalised recommendation
- **AI Explanations** — Every wrong answer gets a detailed explanation of why the correct answer is right
- **Timer & Pace Analysis** — Tracks total time and average time per question with a verdict

## Tech Stack

- **Backend** — Python, Flask, python-pptx
- **AI** — OpenRouter API (GPT-4o-mini by default, configurable)
- **Frontend** — Vanilla HTML, CSS, JavaScript (no frameworks)

## Setup (local)

1. Clone the repo and create a virtual environment:
   ```
   git clone https://github.com/YOUR_USERNAME/quiz-app.git
   cd quiz-app
   python -m venv venv
   venv\Scripts\activate   # Windows
   pip install -r requirements.txt
   ```

2. Create a `.env` file in the root directory:
   ```
   OPENROUTER_API_KEY=your_api_key_here
   OPENROUTER_MODEL=openai/gpt-4o-mini
   ```

3. Run the app:
   ```
   python app.py
   ```
   Then open `http://127.0.0.1:5000` in your browser.

## Deployment

The app is production-ready with Gunicorn. See the `Procfile` for the start command. Set `OPENROUTER_API_KEY` as an environment variable on your hosting platform (Render, Railway, Fly.io, etc.).

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `OPENROUTER_API_KEY` | Yes | Your OpenRouter API key |
| `OPENROUTER_MODEL` | No | Model to use (default: `openai/gpt-4o-mini`) |
