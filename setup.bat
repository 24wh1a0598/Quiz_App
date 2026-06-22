@echo off
echo ============================================
echo  AI Quiz Generator - Setup
echo ============================================
echo.

echo [1/3] Creating virtual environment...
python -m venv venv
if errorlevel 1 (
    echo ERROR: Failed to create virtual environment.
    pause
    exit /b 1
)

echo [2/3] Installing dependencies...
call venv\Scripts\activate
pip install -r requirements.txt
if errorlevel 1 (
    echo ERROR: Failed to install dependencies.
    pause
    exit /b 1
)

echo [3/3] Creating .env file...
if not exist .env (
    copy .env.example .env
    echo.
    echo  *** ACTION REQUIRED ***
    echo  Open .env and replace "your_openrouter_api_key_here" with your real API key.
    echo  You can get a key at: https://openrouter.ai/keys
) else (
    echo  .env already exists — skipping.
)

echo.
echo ============================================
echo  Setup complete!
echo  1. Edit .env with your OpenRouter API key
echo  2. Run: run.bat
echo ============================================
pause
