@echo off
echo ============================================
echo  AI Quiz Generator
echo ============================================
echo.

if not exist venv (
    echo Virtual environment not found. Run setup.bat first.
    pause
    exit /b 1
)

if not exist .env (
    echo .env file not found. Run setup.bat first.
    pause
    exit /b 1
)

call venv\Scripts\activate
echo Starting server at http://localhost:5000
echo Press Ctrl+C to stop.
echo.
python app.py
