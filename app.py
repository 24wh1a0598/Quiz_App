from flask import Flask, request, jsonify, render_template
from flask_cors import CORS
from io import BytesIO
import os
import json
import re
from pptx import Presentation
import requests
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
CORS(app)

OPENROUTER_API_KEY = os.getenv('OPENROUTER_API_KEY', '')
OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
MODEL = os.getenv('OPENROUTER_MODEL', 'openai/gpt-4o-mini')


def get_shape_text(shape):
    """Recursively extract text from a shape, handling groups and tables."""
    texts = []
    try:
        # Grouped shapes (shape_type 6 = GROUP)
        if shape.shape_type == 6:
            for s in shape.shapes:
                texts.extend(get_shape_text(s))
        # Tables
        elif shape.has_table:
            for row in shape.table.rows:
                for cell in row.cells:
                    t = cell.text.strip()
                    if t:
                        texts.append(t)
        # Text frames (most common)
        elif hasattr(shape, 'text_frame'):
            for para in shape.text_frame.paragraphs:
                line = ''.join(run.text for run in para.runs).strip()
                if line:
                    texts.append(line)
        # Fallback
        elif hasattr(shape, 'text') and shape.text.strip():
            texts.append(shape.text.strip())
    except Exception:
        pass
    return texts


def extract_json(text):
    """Robustly extract JSON object from LLM response text."""
    try:
        return json.loads(text)
    except Exception:
        pass
    match = re.search(r'```(?:json)?\s*([\s\S]*?)\s*```', text)
    if match:
        try:
            return json.loads(match.group(1))
        except Exception:
            pass
    match = re.search(r'\{[\s\S]*\}', text)
    if match:
        try:
            return json.loads(match.group(0))
        except Exception:
            pass
    raise ValueError("Could not parse JSON from AI response")


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/upload', methods=['POST'])
def upload_pptx():
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400

    file = request.files['file']
    if not file.filename.lower().endswith('.pptx'):
        return jsonify({'error': 'Only .pptx files are supported'}), 400

    try:
        file_bytes = file.read()
        if len(file_bytes) > 25 * 1024 * 1024:
            return jsonify({'error': 'File too large. Maximum size is 25 MB'}), 400

        prs = Presentation(BytesIO(file_bytes))
        slides = []
        total_words = 0

        for i, slide in enumerate(prs.slides):
            texts = []
            for shape in slide.shapes:
                texts.extend(get_shape_text(shape))
            text = '\n'.join(texts)
            word_count = len(text.split()) if text else 0
            total_words += word_count
            slides.append({
                'slide_number': i + 1,
                'text': text,
                'word_count': word_count
            })

        print(f"[upload] {len(prs.slides)} slides, {total_words} words, "
              f"{sum(1 for s in slides if s['text'])} slides with content")

        content_slides = [s for s in slides if s['text']]
        return jsonify({
            'success': True,
            'slide_count': len(prs.slides),
            'total_words': total_words,
            'slides': slides,
            'preview': content_slides[:3]
        })
    except Exception as e:
        return jsonify({'error': f'Failed to parse file: {str(e)}'}), 500


@app.route('/api/generate', methods=['POST'])
def generate_quiz():
    if not OPENROUTER_API_KEY:
        return jsonify({'error': 'OPENROUTER_API_KEY not set. Add it to your .env file.'}), 500

    data = request.get_json()
    if not data:
        return jsonify({'error': 'No data provided'}), 400

    slides = data.get('slides', [])
    num_questions = max(5, min(30, int(data.get('num_questions', 10))))
    difficulty = data.get('difficulty', 'Medium')
    variation_seed = data.get('variation_seed', 1)  # different each attempt

    content_slides = [s for s in slides if s.get('text', '').strip()]
    if not content_slides:
        return jsonify({'error': 'No slide content found to generate questions from'}), 400

    combined_text = '\n\n'.join(
        f"[Slide {s['slide_number']}]\n{s['text']}" for s in content_slides
    )
    if len(combined_text) > 12000:
        combined_text = combined_text[:12000]

    # Question type distribution: ~70% MCQ, ~15% True/False, ~15% Fill-in-the-blank
    num_tf   = max(1, round(num_questions * 0.15))
    num_fill = max(1, round(num_questions * 0.15))
    num_mcq  = num_questions - num_tf - num_fill

    difficulty_map = {
        'Simple': (
            "SIMPLE — Test only direct recall:\n"
            "• Ask 'What is...?', 'Which term describes...?', 'According to the slides...?' style questions\n"
            "• Every answer is explicitly stated word-for-word in the slides\n"
            "• Distractors are related terms that are factually incorrect"
        ),
        'Medium': (
            "MEDIUM — Test comprehension and application:\n"
            "• 40% recall questions, 60% scenario/application questions\n"
            "• Require understanding of WHY or HOW, not just WHAT\n"
            "• Use 'Which approach is BEST for...', 'What would result if...', 'Why does X happen?' style stems\n"
            "• Distractors are plausible and partially correct — require careful reading to eliminate"
        ),
        'Complex': (
            "COMPLEX — Test analysis, synthesis, and critical evaluation. This must be GENUINELY HARD:\n"
            "• ZERO direct recall questions — every question requires multi-step reasoning\n"
            "• Use stems like: 'A researcher observes X — what is the MOST LIKELY explanation?', "
            "'Which of the following would UNDERMINE the claim that...', "
            "'Given constraints A and B, which approach BEST balances...', "
            "'What is the CRITICAL flaw in the following reasoning...'\n"
            "• Distractors must be sophisticated — each sounds highly plausible and is only wrong due to "
            "a subtle but crucial distinction that requires deep understanding to spot\n"
            "• Include 'best answer' questions where multiple options are partially correct but only one "
            "is fully defensible\n"
            "• Questions should challenge a student who has memorised the slides but not truly understood them"
        ),
    }

    prompt = f"""You are an expert quiz designer. Create exactly {num_questions} questions from the PowerPoint content below.

QUESTION TYPE DISTRIBUTION — strictly follow these exact counts:
• {num_mcq} standard MCQ questions (type: "mcq") — 4 answer options: A, B, C, D
• {num_tf} True/False questions (type: "true_false") — exactly 2 options: A = "True", B = "False" — no other options
• {num_fill} fill-in-the-blank questions (type: "fill_blank") — question stem contains [___] marking the blank, 4 options A/B/C/D complete the blank

{difficulty_map.get(difficulty, difficulty_map['Medium'])}

VARIATION INSTRUCTION (attempt #{variation_seed}): Generate a FRESH set of questions. \
Focus on DIFFERENT concepts, slide sections, and question angles than the most obvious choices. \
Avoid predictable or generic questions about the most prominent headings.

RULES:
1. MCQ and fill_blank: exactly 4 options A/B/C/D. True/False: exactly 2 options A="True" B="False" — do NOT add C or D.
2. Exactly one correct answer; plausible distractors for the rest
3. Distribute questions evenly across ALL slides — do not cluster on one topic
4. Vary which letter holds the correct answer — spread A, B, C, D evenly (for MCQ/fill_blank)
5. Each question MUST include "slide_number" — use the [Slide N] number the question content is drawn from
6. Include a clear explanation: why the correct answer is right AND why each wrong option is incorrect
7. Mix question types throughout the list — do NOT group all T/F or fill_blank together
8. For fill_blank: embed [___] naturally in a sentence so the options logically complete it

Return ONLY valid JSON — no other text, no markdown fences:
{{
  "questions": [
    {{
      "id": 1,
      "type": "mcq",
      "slide_number": 2,
      "question": "Question stem?",
      "options": {{"A": "...", "B": "...", "C": "...", "D": "..."}},
      "correct_answer": "B",
      "explanation": "B is correct because... A is wrong because... C is wrong because... D is wrong because..."
    }},
    {{
      "id": 2,
      "type": "true_false",
      "slide_number": 4,
      "question": "A statement from the slides that is either true or false.",
      "options": {{"A": "True", "B": "False"}},
      "correct_answer": "A",
      "explanation": "This is true because..."
    }},
    {{
      "id": 3,
      "type": "fill_blank",
      "slide_number": 6,
      "question": "The primary purpose of [___] is to improve system reliability.",
      "options": {{"A": "option one", "B": "option two", "C": "correct answer", "D": "option four"}},
      "correct_answer": "C",
      "explanation": "C is correct because... A is wrong because..."
    }}
  ]
}}

SLIDE CONTENT:
{combined_text}"""

    try:
        resp = requests.post(
            OPENROUTER_URL,
            headers={
                'Authorization': f'Bearer {OPENROUTER_API_KEY}',
                'Content-Type': 'application/json',
                'HTTP-Referer': 'http://localhost:5000',
                'X-Title': 'AI Quiz Generator'
            },
            json={
                'model': MODEL,
                'messages': [{'role': 'user', 'content': prompt}],
                'temperature': 0.92,
                'max_tokens': 4000
            },
            timeout=120
        )

        if resp.status_code != 200:
            err = resp.json().get('error', {})
            msg = err.get('message', resp.text) if isinstance(err, dict) else resp.text
            return jsonify({'error': f'API error: {msg}'}), 500

        content = resp.json()['choices'][0]['message']['content']
        quiz_data = extract_json(content)

        if 'questions' not in quiz_data or not quiz_data['questions']:
            return jsonify({'error': 'AI returned an empty question set. Try again.'}), 500

        return jsonify({'success': True, 'quiz': quiz_data})

    except ValueError as e:
        return jsonify({'error': str(e)}), 500
    except requests.exceptions.Timeout:
        return jsonify({'error': 'Request timed out. Try fewer questions or a shorter file.'}), 500
    except Exception as e:
        return jsonify({'error': f'Generation failed: {str(e)}'}), 500


if __name__ == '__main__':
    app.run(debug=True, port=5000)
