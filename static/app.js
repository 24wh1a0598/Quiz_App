'use strict';

// ── State ──
const state = {
  slides:        [],
  fileName:      '',
  slideCount:    0,
  totalWords:    0,
  numQuestions:  10,
  difficulty:    'Medium',
  questions:     [],
  answers:       {},   // { questionIndex: 'A'|'B'|'C'|'D' }
  currentIdx:    0,
  timerInterval: null,
  elapsedSecs:   0,
  hints: {
    total:     3,
    remaining: 3,
    used:      {},  // { questionIndex: eliminatedLetter }
  },
};

// ── Helpers ──
const $    = id  => document.getElementById(id);
const show = id  => $(id).classList.remove('hidden');
const hide = id  => $(id).classList.add('hidden');

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(`screen-${name}`).classList.add('active');
  const labels = {
    upload:    'Step 1 of 3',
    configure: 'Step 2 of 3',
    quiz:      'Step 3 of 3',
    results:   'Quiz complete',
  };
  $('stepIndicator').textContent = labels[name] || '';
}

// ── Upload Screen ──
function initUpload() {
  const dropZone  = $('dropZone');
  const fileInput = $('fileInput');

  dropZone.addEventListener('click', () => {
    if (!dropZone.classList.contains('loading')) fileInput.click();
  });

  dropZone.addEventListener('dragover', e => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });

  dropZone.addEventListener('dragleave', e => {
    if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove('drag-over');
  });

  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  });

  fileInput.addEventListener('change', e => {
    if (e.target.files[0]) processFile(e.target.files[0]);
    fileInput.value = '';
  });

  $('continueBtn').addEventListener('click', () => {
    showScreen('configure');
    renderConfigure();
  });
}

async function processFile(file) {
  if (!file.name.toLowerCase().endsWith('.pptx')) {
    showUploadError('Only .pptx files are supported. Please upload a PowerPoint file.');
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    showUploadError('File size exceeds the 25 MB limit.');
    return;
  }

  hideUploadError();
  setDropZoneLoading(true);
  hide('fileSuccess');
  $('continueBtn').disabled = true;

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res  = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'Upload failed');

    state.slides     = data.slides;
    state.fileName   = file.name;
    state.slideCount = data.slide_count;
    state.totalWords = data.total_words;

    $('fileNameText').textContent = file.name;
    $('fileMetaText').textContent =
      `Parsed successfully · ${data.slide_count} slides · ${data.total_words.toLocaleString()} words extracted`;
    show('fileSuccess');
    $('continueBtn').disabled = false;
  } catch (err) {
    showUploadError(err.message);
  } finally {
    setDropZoneLoading(false);
  }
}

function setDropZoneLoading(on) {
  const dz = $('dropZone');
  dz.classList.toggle('loading', on);
  $('dropContent').innerHTML = on
    ? `<div class="spinner"></div><p class="drop-title">Parsing file…</p>`
    : `<div class="drop-icon">📄</div>
       <p class="drop-title">Drag &amp; drop your .pptx here</p>
       <p class="drop-sub">or click to browse files · .pptx only · max 25 MB</p>`;
}

function showUploadError(msg) { $('uploadError').textContent = msg; show('uploadError'); }
function hideUploadError()    { hide('uploadError'); }

// ── Configure Screen ──
function initConfigure() {
  const slider = $('questionSlider');
  slider.addEventListener('input', () => {
    state.numQuestions = parseInt(slider.value, 10);
    $('questionCount').textContent = state.numQuestions;
    updateSliderTrack(slider);
    updateTypePreview(state.numQuestions);
  });

  document.querySelectorAll('.diff-card').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.diff-card').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.difficulty = btn.dataset.diff;
      updateDiffDescription();
    });
  });

  $('generateBtn').addEventListener('click', generateQuiz);
}

function renderConfigure() {
  $('sourceFileDisplay').textContent = `${state.fileName} · ${state.slideCount} slides`;
  const slider = $('questionSlider');
  slider.value = state.numQuestions;
  $('questionCount').textContent = state.numQuestions;
  updateSliderTrack(slider);
  updateDiffDescription();
  updateTypePreview(state.numQuestions);
  hide('generateError');
  hide('loadingState');
  $('generateBtn').disabled = false;
}

function updateTypePreview(n) {
  const tf   = Math.max(1, Math.round(n * 0.15));
  const fill = Math.max(1, Math.round(n * 0.15));
  const mcq  = n - tf - fill;
  $('typePreview').innerHTML = `
    <p class="type-preview-label">Question mix for <strong>${n}</strong> questions</p>
    <div class="type-preview-chips">
      <div class="tp-chip tp-mcq">
        <span class="tp-count">${mcq}</span>
        <span class="tp-name">MCQ</span>
      </div>
      <div class="tp-chip tp-tf">
        <span class="tp-count">${tf}</span>
        <span class="tp-name">True / False</span>
      </div>
      <div class="tp-chip tp-fill">
        <span class="tp-count">${fill}</span>
        <span class="tp-name">Fill Blank</span>
      </div>
    </div>
  `;
}

function updateSliderTrack(slider) {
  const pct = ((slider.value - 5) / (30 - 5)) * 100;
  slider.style.setProperty('--pct', pct + '%');
}

function updateDiffDescription() {
  const map = {
    Simple:  'Simple → direct factual recall from slide content',
    Medium:  'Medium → balanced recall and scenario questions across all slides',
    Complex: 'Complex → analytical and synthesis questions requiring deeper thinking',
  };
  $('diffDescription').textContent = map[state.difficulty] || '';
}

async function generateQuiz() {
  $('generateBtn').disabled = true;
  show('loadingState');
  hide('generateError');

  try {
    const res  = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slides:         state.slides,
        num_questions:  state.numQuestions,
        difficulty:     state.difficulty,
        variation_seed: Math.floor(Math.random() * 99999),
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'Generation failed');

    state.questions  = data.quiz.questions;
    state.answers    = {};
    state.currentIdx = 0;
    state.hints      = { total: 3, remaining: 3, used: {} };

    showScreen('quiz');
    renderQuestion();
    updateProgress();
    startTimer();
  } catch (err) {
    $('generateError').textContent = err.message;
    show('generateError');
  } finally {
    $('generateBtn').disabled = false;
    hide('loadingState');
  }
}

// ── Quiz Screen ──
function renderQuestion() {
  const q     = state.questions[state.currentIdx];
  if (!q) return;

  const qType    = q.type || 'mcq';
  const hintUsed = state.hints.used[state.currentIdx];

  // Type badge
  const badgeHtml =
    qType === 'true_false' ? '<span class="q-type-badge q-type-tf">True / False</span>' :
    qType === 'fill_blank' ? '<span class="q-type-badge q-type-fb">Fill in the Blank</span>' : '';

  $('questionLabel').innerHTML =
    `<span class="q-label-text">QUESTION ${state.currentIdx + 1}</span>${badgeHtml}`;
  $('stepIndicator').textContent = `Question ${state.currentIdx + 1} of ${state.questions.length}`;

  // Format question text — highlight blank placeholder for fill_blank
  let qText = escapeHTML(q.question);
  if (qType === 'fill_blank') {
    qText = qText.replace(/\[___\]/g, '<span class="blank-placeholder">___</span>');
  }
  $('questionText').innerHTML = qText;

  // Which option letters to render
  const letters = qType === 'true_false' ? ['A', 'B'] : ['A', 'B', 'C', 'D'];

  const list = $('optionsList');
  list.innerHTML = '';
  letters.forEach(letter => {
    const isEliminated = hintUsed === letter;
    const isSelected   = state.answers[state.currentIdx] === letter;

    const btn = document.createElement('button');
    btn.className = 'option-btn'
      + (isSelected   ? ' selected'   : '')
      + (isEliminated ? ' eliminated' : '');
    btn.disabled = isEliminated;
    btn.innerHTML = `
      <span class="option-letter">${letter}</span>
      <span class="option-text">${escapeHTML(q.options[letter] || '')}</span>
      ${isEliminated
        ? '<span class="eliminated-label">eliminated</span>'
        : '<span class="option-check">✓</span>'}`;
    if (!isEliminated) btn.addEventListener('click', () => selectAnswer(letter));
    list.appendChild(btn);
  });

  // Hint row — hide for True/False (only 2 options, hint makes no sense)
  const hintRow = $('hintRow');
  if (qType === 'true_false') {
    hintRow.classList.add('hidden');
  } else {
    hintRow.classList.remove('hidden');
    const hintBtn = $('hintBtn');
    const canHint = !hintUsed && state.hints.remaining > 0;
    hintBtn.disabled = !canHint;
    $('hintBtnText').textContent = hintUsed
      ? '💡 Hint used — one wrong answer removed'
      : `💡 Use Hint — eliminate a wrong answer`;
    $('hintRemaining').textContent =
      state.hints.remaining === 1 ? '1 hint left' : `${state.hints.remaining} hints left`;
    $('hintRemaining').className =
      'hint-remaining' + (state.hints.remaining === 0 ? ' exhausted' : '');
  }

  $('prevBtn').disabled = state.currentIdx === 0;

  const isLast = state.currentIdx === state.questions.length - 1;
  const next   = $('nextBtn');
  next.textContent = isLast ? 'Submit Quiz' : 'Next →';
  next.onclick     = isLast ? submitQuiz : nextQuestion;
}

function useHint() {
  if (state.hints.remaining <= 0) return;
  const q     = state.questions[state.currentIdx];
  const qType = q.type || 'mcq';
  if (qType === 'true_false') return;
  if (state.hints.used[state.currentIdx]) return;

  const userAnswer = state.answers[state.currentIdx];

  // Prefer eliminating wrong options the user hasn't selected
  let candidates = ['A', 'B', 'C', 'D'].filter(l =>
    l !== q.correct_answer && l !== userAnswer
  );
  // Fallback if user already selected the only other wrong option
  if (candidates.length === 0) {
    candidates = ['A', 'B', 'C', 'D'].filter(l => l !== q.correct_answer);
  }
  if (candidates.length === 0) return;

  const toEliminate = candidates[Math.floor(Math.random() * candidates.length)];
  state.hints.used[state.currentIdx] = toEliminate;
  state.hints.remaining--;

  renderQuestion();
}

function selectAnswer(letter) {
  state.answers[state.currentIdx] = letter;
  document.querySelectorAll('.option-btn:not(.eliminated)').forEach(btn => {
    const l = btn.querySelector('.option-letter').textContent;
    btn.classList.toggle('selected', l === letter);
  });
}

function nextQuestion() {
  if (state.currentIdx < state.questions.length - 1) {
    state.currentIdx++;
    renderQuestion();
    updateProgress();
  }
}

function prevQuestion() {
  if (state.currentIdx > 0) {
    state.currentIdx--;
    renderQuestion();
    updateProgress();
  }
}

function updateProgress() {
  const pct = ((state.currentIdx + 1) / state.questions.length) * 100;
  $('progressFill').style.width = pct + '%';
}

function submitQuiz() {
  const unanswered = state.questions.filter((_, i) => !state.answers[i]).length;
  if (unanswered > 0) {
    if (!confirm(`You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}. Submit anyway?`)) return;
  }
  stopTimer();
  showScreen('results');
  renderResults();
}

// ── Timer ──
function startTimer() {
  state.elapsedSecs = 0;
  updateTimerDisplay();
  state.timerInterval = setInterval(() => {
    state.elapsedSecs++;
    updateTimerDisplay();
  }, 1000);
}

function stopTimer() {
  if (state.timerInterval) { clearInterval(state.timerInterval); state.timerInterval = null; }
}

function updateTimerDisplay() {
  const m = Math.floor(state.elapsedSecs / 60).toString().padStart(2, '0');
  const s = (state.elapsedSecs % 60).toString().padStart(2, '0');
  $('timerBadge').textContent = `⏱ ${m}:${s}`;
}

// ── Results Screen ──
function renderResults() {
  const total   = state.questions.length;
  let   correct = 0;
  state.questions.forEach((q, i) => { if (state.answers[i] === q.correct_answer) correct++; });
  const wrong = total - correct;
  const pct   = total > 0 ? Math.round((correct / total) * 100) : 0;

  // Score circle
  const circumference = 2 * Math.PI * 45;
  const targetOffset  = circumference * (1 - pct / 100);
  const fill          = $('scoreCircleFill');
  const strokeColor   = pct >= 70 ? '#22c55e' : pct >= 50 ? '#f59e0b' : '#ef4444';
  fill.style.stroke           = strokeColor;
  fill.style.strokeDasharray  = circumference.toFixed(2);
  fill.style.transition       = 'none';
  fill.style.strokeDashoffset = circumference.toFixed(2);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    fill.style.transition       = 'stroke-dashoffset 1.1s cubic-bezier(0.16, 1, 0.3, 1)';
    fill.style.strokeDashoffset = targetOffset.toFixed(2);
  }));

  $('scoreNum').textContent = `${correct}/${total}`;
  $('scorePct').textContent = `${pct}%`;

  // Time analysis
  const secs    = state.elapsedSecs;
  const avgSecs = total > 0 ? Math.round(secs / total) : 0;
  const mm      = Math.floor(secs / 60).toString().padStart(2, '0');
  const ss      = (secs % 60).toString().padStart(2, '0');
  const timeStr = `${mm}:${ss}`;

  const timePace =
    avgSecs < 15 ? { label: 'Lightning fast',  note: 'You answered almost instantly — great confidence!' } :
    avgSecs < 30 ? { label: 'Quick thinking',   note: 'Snappy answers suggest strong familiarity with the material.' } :
    avgSecs < 60 ? { label: 'Steady pace',      note: 'A measured approach — good balance of speed and thought.' } :
    avgSecs < 90 ? { label: 'Thoughtful',       note: 'You took your time reasoning through each question.' } :
                   { label: 'Very methodical',  note: 'Careful and thorough — every answer was well considered.' };

  const verdict =
    pct >= 80 && avgSecs < 30 ? 'Excellent mastery — fast AND accurate!' :
    pct >= 80 && avgSecs < 60 ? 'Strong performance with a composed approach.' :
    pct >= 80                 ? 'Great score — thorough reasoning paid off.' :
    pct >= 60 && avgSecs < 30 ? 'Good score, but slowing down may improve accuracy.' :
    pct >= 60                 ? 'Solid attempt — a second pass could push you higher.' :
    pct >= 40                 ? 'Keep studying — revisit the highlighted areas below.' :
                                'Review the material carefully before your next attempt.';

  const msgs = [
    { min: 90, text: `Outstanding — ${correct} out of ${total} correct!` },
    { min: 70, text: `Nice work — ${correct} correct, ${wrong} to review` },
    { min: 50, text: `Good effort — ${correct} correct, keep practising!` },
    { min:  0, text: `${correct} correct — review the material and try again` },
  ];
  $('scoreMessage').textContent  = msgs.find(m => pct >= m.min).text;
  $('scoreSubtitle').textContent = `${state.difficulty} difficulty · ${total} questions · ${timeStr} total`;
  $('correctBadge').textContent  = `✓ ${correct} correct`;
  $('wrongBadge').textContent    = `✗ ${wrong} wrong`;

  $('scoreTimeBlock').innerHTML = `
    <div class="time-row">
      <span class="time-chip">⏱ ${timeStr}</span>
      <span class="time-avg">avg. ${avgSecs}s / question</span>
      <span class="time-pace-label">${timePace.label}</span>
    </div>
    <p class="time-verdict">${verdict} ${timePace.note}</p>
  `;

  // Overall analysis
  renderOverallAnalysis();

  // Per-question feedback
  const list = $('feedbackList');
  list.innerHTML = '';
  state.questions.forEach((q, i) => {
    const qType    = q.type || 'mcq';
    const userAns  = state.answers[i];
    const isOK     = userAns === q.correct_answer;
    const userText = userAns ? `${userAns} — ${escapeHTML(q.options[userAns])}` : 'Not answered';
    const corrText = `${q.correct_answer} — ${escapeHTML(q.options[q.correct_answer])}`;

    const typePill =
      qType === 'true_false' ? '<span class="feedback-type-pill tf">T/F</span>' :
      qType === 'fill_blank' ? '<span class="feedback-type-pill fb">Fill</span>' : '';

    const hintNote = state.hints.used[i]
      ? `<span class="hint-used-note">💡 Hint used (${state.hints.used[i]} eliminated)</span>`
      : '';

    const item = document.createElement('div');
    item.className = `feedback-item ${isOK ? 'correct' : 'wrong'}`;

    let questionDisplay = escapeHTML(truncate(q.question, 80));
    if (qType === 'fill_blank') {
      questionDisplay = questionDisplay.replace(/\[___\]/g, '<u>___</u>');
    }

    item.innerHTML = `
      <div class="feedback-item-header">
        <div class="feedback-icon ${isOK ? 'correct' : 'wrong'}">${isOK ? '✓' : '✗'}</div>
        <span class="feedback-q-label">${typePill} Q${i + 1} · ${questionDisplay}</span>
        ${hintNote}
      </div>
      <p class="feedback-answer-line">
        Your answer: ${userText}${isOK ? ' — correct' : ` · Correct: ${corrText}`}
      </p>
      ${!isOK && q.explanation
        ? `<div class="feedback-explanation"><strong>Explanation:</strong> ${escapeHTML(q.explanation)}</div>`
        : ''}`;
    list.appendChild(item);
  });
}

function renderOverallAnalysis() {
  const container = $('overallAnalysis');
  const total     = state.questions.length;

  // Per-type stats
  const typeStats = {
    mcq:        { t: 0, c: 0, label: 'Multiple Choice', icon: '⊙', theme: 'teal'   },
    true_false:  { t: 0, c: 0, label: 'True / False',   icon: '⊞', theme: 'indigo' },
    fill_blank:  { t: 0, c: 0, label: 'Fill in Blank',  icon: '⊟', theme: 'gold'   },
  };
  state.questions.forEach((q, i) => {
    const type = q.type || 'mcq';
    if (typeStats[type]) {
      typeStats[type].t++;
      if (state.answers[i] === q.correct_answer) typeStats[type].c++;
    }
  });

  const hintsUsed  = state.hints.total - state.hints.remaining;
  const totalRight = Object.values(typeStats).reduce((s, v) => s + v.c, 0);
  const pct        = total > 0 ? Math.round((totalRight / total) * 100) : 0;

  // Wrong questions for review list
  const wrongItems = state.questions
    .map((q, i) => ({ q, i }))
    .filter(({ q, i }) => state.answers[i] !== q.correct_answer && state.answers[i])
    .slice(0, 5);

  // Type stat cards
  const typeCardsHtml = Object.entries(typeStats)
    .filter(([, s]) => s.t > 0)
    .map(([, s]) => {
      const p         = Math.round((s.c / s.t) * 100);
      const barColor  = p >= 70 ? 'var(--green)' : p >= 50 ? '#f59e0b' : 'var(--red)';
      return `
        <div class="analysis-type-card analysis-${s.theme}">
          <p class="atc-label">${s.label}</p>
          <p class="atc-score">${s.c}<span class="atc-total">/${s.t}</span></p>
          <div class="atc-bar-track">
            <div class="atc-bar-fill" style="width:${p}%;background:${barColor}"></div>
          </div>
          <p class="atc-pct" style="color:${barColor}">${p}%</p>
        </div>`;
    }).join('');

  // Review topics
  const reviewHtml = wrongItems.length === 0
    ? `<div class="analysis-all-correct">🎉 You answered every attempted question correctly!</div>`
    : `<div class="review-list">
        <p class="review-list-label">Questions to revisit:</p>
        <ul>
          ${wrongItems.map(({ q }) => {
            let text = truncate(q.question, 90);
            if ((q.type || 'mcq') === 'fill_blank') text = text.replace(/\[___\]/g, '___');
            return `<li>${escapeHTML(text)}</li>`;
          }).join('')}
        </ul>
      </div>`;

  // Recommendation
  const rec = generateRecommendation(typeStats, pct, hintsUsed);

  container.innerHTML = `
    <h3 class="results-section-title">Overall Analysis</h3>
    <div class="analysis-type-row">${typeCardsHtml}</div>
    ${hintsUsed > 0
      ? `<div class="hints-used-bar">
           💡 You used <strong>${hintsUsed} of ${state.hints.total}</strong> hint${hintsUsed !== 1 ? 's' : ''} during this quiz
         </div>`
      : ''}
    ${reviewHtml}
    <div class="recommendation-box">
      <span class="rec-star">✦</span>
      <p>${rec}</p>
    </div>
  `;
  show('overallAnalysis');
}

function generateRecommendation(typeStats, pct, hintsUsed) {
  const typeLabels = {
    mcq:        'multiple-choice',
    true_false:  'true/false',
    fill_blank:  'fill-in-the-blank',
  };

  let worstType = null, worstPct = Infinity;
  let bestType  = null, bestPct  = -1;
  Object.entries(typeStats).forEach(([key, s]) => {
    if (s.t === 0) return;
    const p = Math.round((s.c / s.t) * 100);
    if (p < worstPct) { worstPct = p; worstType = key; }
    if (p > bestPct)  { bestPct  = p; bestType  = key; }
  });

  let rec;
  if (pct >= 85) {
    rec = `Excellent command of the material! `;
    if (worstType && worstPct < 80 && worstType !== bestType)
      rec += `Your ${typeLabels[worstType]} questions had the most room to improve — sharpen those for a perfect score.`;
    else
      rec += `Keep up this level of preparation for future quizzes.`;
  } else if (pct >= 65) {
    rec = `Solid performance with clear room to grow. `;
    if (worstType) rec += `Focus your revision on ${typeLabels[worstType]} questions — that's where most marks were lost. `;
    rec += `One more pass through the material should push you over the line.`;
  } else if (pct >= 45) {
    rec = `You have a working grasp of the material but need more study. `;
    if (worstType) rec += `${typeLabels[worstType].charAt(0).toUpperCase() + typeLabels[worstType].slice(1)} questions proved the toughest — revisit those sections carefully. `;
    rec += `Review the explanations below and retake the quiz to confirm.`;
  } else {
    rec = `The material needs a more thorough review before your next attempt. `;
    rec += `Work through each wrong answer and its explanation below. `;
    if (worstType) rec += `Pay special attention to ${typeLabels[worstType]} questions.`;
  }

  if (hintsUsed === state.hints.total) {
    rec += ` You used all ${state.hints.total} hints — try the next attempt without them to gauge true recall.`;
  } else if (hintsUsed === 0 && pct < 60) {
    rec += ` Tip: you have 3 hints per quiz to eliminate a wrong option — use them wisely next time!`;
  }

  return rec.trim();
}

function initResults() {
  $('retakeBtn').addEventListener('click', () => {
    state.answers    = {};
    state.currentIdx = 0;
    state.hints      = { total: 3, remaining: 3, used: {} };
    showScreen('quiz');
    renderQuestion();
    updateProgress();
    startTimer();
  });

  $('uploadNewBtn').addEventListener('click', () => {
    stopTimer();
    state.slides    = [];
    state.fileName  = '';
    state.questions = [];
    state.answers   = {};
    hide('fileSuccess');
    hideUploadError();
    $('continueBtn').disabled = true;
    setDropZoneLoading(false);
    showScreen('upload');
  });
}

// ── Utility ──
function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(str, max) {
  return str.length > max ? str.slice(0, max) + '…' : str;
}

// ── Boot ──
document.addEventListener('DOMContentLoaded', () => {
  initUpload();
  initConfigure();
  initResults();
  $('prevBtn').addEventListener('click', prevQuestion);
  $('hintBtn').addEventListener('click', useHint);
  showScreen('upload');
});
