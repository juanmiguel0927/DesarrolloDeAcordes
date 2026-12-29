(() => {
  'use strict';

  /* =====================================================================
     1. MUSIC THEORY ENGINE & GUITAR VOICINGS (Sets 6-4-3-2, 5-4-3-2, 4-3-2-1)
  ===================================================================== */
  const FLAT_NAMES  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const SHARP_KEYS  = new Set([2, 4, 7, 9, 11]);
  const LETTERS     = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const LETTER_PC   = [0, 2, 4, 5, 7, 9, 11];
  const GUITAR_OPEN_MIDI   = [40, 45, 50, 55, 59, 64]; // E2, A2, D3, G3, B3, E4
  const REQUINTO_OPEN_MIDI = [45, 50, 55, 60, 64, 69]; // A2, D3, G3, C4, E4, A4 (+5 semitonos / 4ª justa)
  const GUITAR_LABELS      = ['6 (E)', '5 (A)', '4 (D)', '3 (G)', '2 (B)', '1 (e)'];
  const REQUINTO_LABELS    = ['6 (A)', '5 (D)', '4 (G)', '3 (C)', '2 (E)', '1 (a)'];
  let STRING_OPEN_MIDI     = [...GUITAR_OPEN_MIDI];
  let STRING_LABELS        = [...GUITAR_LABELS];

  function applyInstrumentTuning(inst) {
    const isReq = inst === 'requinto';
    STRING_OPEN_MIDI = isReq ? [...REQUINTO_OPEN_MIDI] : [...GUITAR_OPEN_MIDI];
    STRING_LABELS = isReq ? [...REQUINTO_LABELS] : [...GUITAR_LABELS];
    if (typeof ALGO_VOICING_CACHE !== 'undefined') ALGO_VOICING_CACHE.clear();
  }

  function mod12(n) { return ((n % 12) + 12) % 12; }

  function noteName(pc, keyPc = 0, preferSharp = false) {
    const idx = mod12(pc);
    if (preferSharp) return SHARP_NAMES[idx];
    return SHARP_KEYS.has(mod12(keyPc)) ? SHARP_NAMES[idx] : FLAT_NAMES[idx];
  }

  function parseNoteSpelling(name) {
    if (!name || typeof name !== 'string') return { letterIdx: 0, acc: 0 };
    const letterIdx = LETTERS.indexOf(name[0]);
    if (letterIdx < 0) return { letterIdx: 0, acc: 0 };
    let acc = 0;
    for (let i = 1; i < name.length; i++) {
      if (name[i] === '#') acc++;
      else if (name[i] === 'b') acc--;
    }
    return { letterIdx, acc };
  }

  function spellInterval(rootName, letterStep, semitones) {
    const { letterIdx, acc } = parseNoteSpelling(rootName);
    const rootPc = mod12(LETTER_PC[letterIdx] + acc);
    const targetPc = mod12(rootPc + semitones);
    const targetLetter = (letterIdx + letterStep + 7) % 7;
    let diff = mod12(targetPc - LETTER_PC[targetLetter]);
    if (diff > 6) diff -= 12;
    if (diff < -1 || diff > 1) return FLAT_NAMES[targetPc];
    const accStr = diff === 1 ? '#' : (diff === -1 ? 'b' : '');
    return LETTERS[targetLetter] + accStr;
  }

  // Exact Sub7 spelling: b5 of base dominant = b2 of target chord (E->Bb, F->Cb, G->Db, C->Gb, D->Ab, A->Eb)
  function spellSub7ToTarget(targetName) {
    return spellInterval(targetName, 1, 1);
  }

  function midiToNoteOctave(midi, keyPc = 0, preferSharp = false) {
    const name = noteName(midi, keyPc, preferSharp);
    const oct = Math.floor(midi / 12) - 1;
    return `${name}${oct}`;
  }

  function formatSignedInterval(semitones) {
    if (semitones === 0) return '=';
    const dir = semitones > 0 ? '↑' : '↓';
    const abs = Math.abs(semitones);
    const map = { 1: '½', 2: '2M', 3: '3m', 4: '3M', 5: '4J', 6: 'Trit', 7: '5J', 8: '6m', 9: '6M', 10: '7m', 11: '7M', 12: '8ª' };
    return `${dir}${map[abs] || `${abs}st`}`;
  }

  function formatBassStep(fromPc, toPc) {
    let diff = mod12(toPc - fromPc);
    if (diff > 6) diff -= 12;
    return { diff, label: formatSignedInterval(diff) };
  }

  const INTERVAL_LABELS = {
    0: 'R', 1: 'b9', 2: '9', 3: 'b3', 4: '3', 5: '11',
    6: 'b5', 7: '5', 8: '#5', 9: '13', 10: 'b7', 11: '7'
  };

  const INTERVAL_TO_STEP_SEMI = {
    'R': [0, 0], '1': [0, 0],
    'b9': [1, 1], '9': [1, 2], '#9': [1, 3],
    'b3': [2, 3], '3': [2, 4],
    '11': [3, 5], '#11': [3, 6],
    'b5': [4, 6], '5': [4, 7], '#5': [4, 8],
    'b13': [5, 8], '13': [5, 9], '6': [5, 9],
    'bb7': [6, 9], 'b7': [6, 10], '7': [6, 11]
  };

  function getIntervalLabel(semitones, chordType) {
    const s = mod12(semitones);
    if (chordType === 'dim7' && s === 9) return 'bb7';
    if ((chordType === '7alt' || chordType === '7#9') && s === 3) return '#9';
    if ((chordType === 'maj7' || chordType === 'maj9') && s === 6) return '#11';
    if (chordType === 'maj9' && s === 9) return '6';
    if ((chordType === 'aug' || chordType === '7alt') && s === 8) return '#5';
    if (s === 8) return 'b13';
    return INTERVAL_LABELS[s] || '';
  }

  // Spell any chord tone coherently with its chord root & interval (e.g. A7 -> A C# E G, never A Db E G)
  function spellChordNote(chordObj, noteObj, fallbackKeyPc = 0) {
    if (!noteObj) return '';
    const rootStr = chordObj && chordObj.symbol ? chordObj.symbol.match(/^[A-G][#b]?/)?.[0] : null;
    const spec = rootStr && noteObj.interval ? INTERVAL_TO_STEP_SEMI[noteObj.interval] : null;
    if (spec) {
      return spellInterval(rootStr, spec[0], spec[1]);
    }
    return noteName(noteObj.pc, fallbackKeyPc);
  }

  function intervalColor(label) {
    if (label === 'R') return { bg: '#f43f5e', text: '#ffffff' };
    if (label === '3' || label === 'b3') return { bg: '#f59e0b', text: '#0f172a' };
    if (label === '7' || label === 'b7' || label === 'bb7') return { bg: '#0ea5e9', text: '#ffffff' };
    if (label === '5' || label === 'b5' || label === '#5') return { bg: '#10b981', text: '#0f172a' };
    return { bg: '#8b5cf6', text: '#ffffff' };
  }

  const VOICING_LIB = {
    '6432': {
      strings: [0, 2, 3, 4],
      shapes: {
        'maj7':    { bassOffset: 0,  offsets: [0, 1, 1, 0],   caged: 'Drop 3 (Maj7)', formula: 'R - 7 - 3 - 5' },
        'maj9':    { bassOffset: 0,  offsets: [0, 1, 1, 2],   caged: 'Drop 3 (Maj13 / 6)', formula: 'R - 7 - 3 - 13' },
        'maj7/3':  { bassOffset: 4,  offsets: [0, -2, 0, 0],  caged: 'Drop 3 (1ª Inv Maj7)', formula: '3 - R - 5 - 7' },
        'maj7/5':  { bassOffset: 7,  offsets: [0, -1, 1, -2], caged: 'Drop 3 (2ª Inv Maj7)', formula: '5 - 3 - 7 - R' },
        'maj7/7':  { bassOffset: 11, offsets: [0, -2, -2, -2],caged: 'Drop 3 (3ª Inv Maj7)', formula: '7 - 5 - R - 3' },
        '7':       { bassOffset: 0,  offsets: [0, 0, 1, 0],   caged: 'Drop 3 (Dom 7)', formula: 'R - b7 - 3 - 5' },
        '13':      { bassOffset: 0,  offsets: [0, 0, 1, 2],   caged: 'Drop 3 (Dom 13)', formula: 'R - b7 - 3 - 13' },
        '9':       { bassOffset: 0,  offsets: [0, 0, 1, 0],   caged: 'Drop 3 (Dom 7)', formula: 'R - b7 - 3 - 5' },
        '7b5':     { bassOffset: 0,  offsets: [0, 0, 1, -1],  caged: 'Drop 3 (Sub7 X7b5 en 6ª)', formula: 'R - b7 - 3 - b5' },
        '7alt':    { bassOffset: 0,  offsets: [0, 0, 1, 1],   caged: 'Drop 3 (7#5 / Alt)', formula: 'R - b7 - 3 - #5' },
        '7/3':     { bassOffset: 4,  offsets: [0, -2, 0, -1], caged: 'Drop 3 (1ª Inv Dom7)', formula: '3 - R - 5 - b7' },
        '7/5':     { bassOffset: 7,  offsets: [0, -1, 0, -2], caged: 'Drop 3 (2ª Inv Dom7)', formula: '5 - 3 - b7 - R' },
        '7/b7':    { bassOffset: 10, offsets: [0, -1, -1, -1],caged: 'Drop 3 (3ª Inv Dom7)', formula: 'b7 - 5 - R - 3' },
        'm7':      { bassOffset: 0,  offsets: [0, 0, 0, 0],   caged: 'Drop 3 (m7)', formula: 'R - b7 - b3 - 5' },
        'm6':      { bassOffset: 0,  offsets: [0, -1, 0, 0],  caged: 'Drop 3 (m6)', formula: 'R - 6 - b3 - 5' },
        'm9':      { bassOffset: 0,  offsets: [0, 0, 0, 2],   caged: 'Drop 3 (m7/13)', formula: 'R - b7 - b3 - 13' },
        'mMaj7':   { bassOffset: 0,  offsets: [0, 1, 0, 0],   caged: 'Drop 3 (mMaj7)', formula: 'R - 7 - b3 - 5' },
        'm7/b3':   { bassOffset: 3,  offsets: [0, -1, 1, 0],  caged: 'Drop 3 (1ª Inv m7)', formula: 'b3 - R - 5 - b7' },
        'm7/5':    { bassOffset: 7,  offsets: [0, -2, 0, -2], caged: 'Drop 3 (2ª Inv m7)', formula: '5 - b3 - b7 - R' },
        'm7/b7':   { bassOffset: 10, offsets: [0, -1, -1, -2],caged: 'Drop 3 (3ª Inv m7)', formula: 'b7 - 5 - R - b3' },
        'm7b5':    { bassOffset: 0,  offsets: [0, 0, 0, -1],  caged: 'Forma E (Semidisminuido)', formula: 'R - b7 - b3 - b5' },
        'm7b5/b3': { bassOffset: 3,  offsets: [0, -1, 0, 0],  caged: 'Forma G (1ª Inv ø)', formula: 'b3 - R - b5 - b7' },
        'm7b5/b7': { bassOffset: 10, offsets: [0, -2, -1, -2],caged: 'Forma D (3ª Inv ø)', formula: 'b7 - b5 - R - b3' },
        'm7b5/b5': { bassOffset: 6,  offsets: [0, -1, 1, -1], caged: 'Forma G (2ª Inv ø)', formula: 'b5 - b3 - b7 - R' },
        'dim7':    { bassOffset: 0,  offsets: [0, -1, 0, -1], caged: 'Simétrico (Disminuido 7)', formula: 'R - bb7 - b3 - b5' },
        'aug':     { bassOffset: 0,  offsets: [0, 2, 1, 1],   caged: 'Aumentado Simétrico', formula: 'R - R - 3 - #5' }
      }
    },
    '5432': {
      strings: [1, 2, 3, 4],
      shapes: {
        'maj7':    { bassOffset: 0,  offsets: [0, 2, 1, 2],   caged: 'Drop 2 (Maj7)', formula: 'R - 5 - 7 - 3' },
        'maj9':    { bassOffset: 0,  offsets: [0, -1, 1, 0],  caged: 'Drop 2 (Maj9)', formula: 'R - 3 - 7 - 9' },
        'maj7/3':  { bassOffset: 4,  offsets: [0, 2, -2, 1],  caged: 'Drop 2 (1ª Inv Maj7)', formula: '3 - 7 - R - 5' },
        'maj7/5':  { bassOffset: 7,  offsets: [0, 0, -1, 2],  caged: 'Drop 2 (2ª Inv Maj7)', formula: '5 - R - 3 - 7' },
        'maj7/7':  { bassOffset: 11, offsets: [0, 0, -2, -1], caged: 'Drop 2 (3ª Inv Maj7)', formula: '7 - 3 - 5 - R' },
        '7':       { bassOffset: 0,  offsets: [0, 2, 0, 2],   caged: 'Drop 2 (Dom 7)', formula: 'R - 5 - b7 - 3' },
        '13':      { bassOffset: 0,  offsets: [0, -1, 0, 0],  caged: 'Drop 2 (Dom 9)', formula: 'R - 3 - b7 - 9' },
        '9':       { bassOffset: 0,  offsets: [0, -1, 0, 0],  caged: 'Drop 2 (Sub7 X7(9) en 5ª)', formula: 'R - 3 - b7 - 9' },
        '7b5':     { bassOffset: 0,  offsets: [0, 1, 0, 2],   caged: 'Drop 2 (7b5)', formula: 'R - b5 - b7 - 3' },
        '7alt':    { bassOffset: 0,  offsets: [0, -1, 0, 1],  caged: 'Drop 2 (7#9 / Alt)', formula: 'R - 3 - b7 - #9' },
        '7/3':     { bassOffset: 4,  offsets: [0, 1, -2, 1],  caged: 'Drop 2 (1ª Inv Dom7)', formula: '3 - b7 - R - 5' },
        '7/5':     { bassOffset: 7,  offsets: [0, 0, -1, 1],  caged: 'Drop 2 (2ª Inv Dom7)', formula: '5 - R - 3 - b7' },
        '7/b7':    { bassOffset: 10, offsets: [0, 1, -1, 0],  caged: 'Drop 2 (3ª Inv Dom7)', formula: 'b7 - 3 - 5 - R' },
        'm7':      { bassOffset: 0,  offsets: [0, 2, 0, 1],   caged: 'Drop 2 (m7)', formula: 'R - 5 - b7 - b3' },
        'm6':      { bassOffset: 0,  offsets: [0, 2, -1, 1],  caged: 'Drop 2 (m6)', formula: 'R - 5 - 6 - b3' },
        'm9':      { bassOffset: 0,  offsets: [0, -2, 0, 0],  caged: 'Drop 2 (m7(9))', formula: 'R - b3 - b7 - 9' },
        'mMaj7':   { bassOffset: 0,  offsets: [0, 2, 1, 1],   caged: 'Drop 2 (mMaj7)', formula: 'R - 5 - 7 - b3' },
        'm7/b3':   { bassOffset: 3,  offsets: [0, 2, -1, 2],  caged: 'Drop 2 (1ª Inv m7)', formula: 'b3 - b7 - R - 5' },
        'm7/5':    { bassOffset: 7,  offsets: [0, 0, -2, 1],  caged: 'Drop 2 (2ª Inv m7)', formula: '5 - R - b3 - b7' },
        'm7/b7':   { bassOffset: 10, offsets: [0, 0, -1, 0],  caged: 'Drop 2 (3ª Inv m7)', formula: 'b7 - b3 - 5 - R' },
        'm7b5':    { bassOffset: 0,  offsets: [0, 1, 0, 1],   caged: 'Forma A (Semidisminuido)', formula: 'R - b5 - b7 - b3' },
        'm7b5/b3': { bassOffset: 3,  offsets: [0, 2, -1, 1],  caged: 'Forma C (1ª Inv ø)', formula: 'b3 - b7 - R - b5' },
        'm7b5/b7': { bassOffset: 10, offsets: [0, 0, -2, 0],  caged: 'Forma C (3ª Inv ø)', formula: 'b7 - b3 - b5 - R' },
        'm7b5/b5': { bassOffset: 6,  offsets: [0, 1, -1, 2],  caged: 'Forma E (2ª Inv ø)', formula: 'b5 - R - b3 - b7' },
        'dim7':    { bassOffset: 0,  offsets: [0, 1, -1, 1],  caged: 'Simétrico (Disminuido 7)', formula: 'R - b5 - bb7 - b3' },
        'aug':     { bassOffset: 0,  offsets: [0, -1, -2, -2],caged: 'Aumentado Simétrico', formula: 'R - 3 - #5 - R' }
      }
    },
    '4321': {
      strings: [2, 3, 4, 5],
      shapes: {
        'maj7':    { bassOffset: 0,  offsets: [0, 2, 2, 2],   caged: 'Drop 2 Agudo (Maj7)', formula: 'R - 5 - 7 - 3' },
        'maj9':    { bassOffset: 0,  offsets: [0, -1, 2, 0],  caged: 'Drop 2 Agudo (Maj9)', formula: 'R - 3 - 7 - 9' },
        'maj7/3':  { bassOffset: 4,  offsets: [0, 2, -1, 1],  caged: 'Drop 2 Agudo (1ª Inv Maj7)', formula: '3 - 7 - R - 5' },
        'maj7/5':  { bassOffset: 7,  offsets: [0, 0, 0, 2],   caged: 'Drop 2 Agudo (2ª Inv Maj7)', formula: '5 - R - 3 - 7' },
        'maj7/7':  { bassOffset: 11, offsets: [0, 0, -1, -1], caged: 'Drop 2 Agudo (3ª Inv Maj7)', formula: '7 - 3 - 5 - R' },
        '7':       { bassOffset: 0,  offsets: [0, 2, 1, 2],   caged: 'Drop 2 Agudo (Dom 7)', formula: 'R - 5 - b7 - 3' },
        '13':      { bassOffset: 0,  offsets: [0, -1, 0, 0],  caged: 'Drop 2 Agudo (6/9 / 13ª)', formula: 'R - 3 - 13 - 9' },
        '9':       { bassOffset: 0,  offsets: [0, 2, 1, 0],   caged: 'Drop 2 Agudo (7(9))', formula: 'R - 5 - b7 - 9' },
        '7b5':     { bassOffset: 0,  offsets: [0, 1, 1, 2],   caged: 'Drop 2 Agudo (7b5)', formula: 'R - b5 - b7 - 3' },
        '7alt':    { bassOffset: 0,  offsets: [0, 1, 1, 1],   caged: 'Drop 2 Agudo (7b5#9 / Alt)', formula: 'R - b5 - b7 - #9' },
        '7/3':     { bassOffset: 4,  offsets: [0, 1, -1, 1],  caged: 'Drop 2 Agudo (1ª Inv Dom7)', formula: '3 - b7 - R - 5' },
        '7/5':     { bassOffset: 7,  offsets: [0, 0, 0, 1],   caged: 'Drop 2 Agudo (2ª Inv Dom7)', formula: '5 - R - 3 - b7' },
        '7/b7':    { bassOffset: 10, offsets: [0, 1, 0, 0],   caged: 'Drop 2 Agudo (3ª Inv Dom7)', formula: 'b7 - 3 - 5 - R' },
        'm7':      { bassOffset: 0,  offsets: [0, 2, 1, 1],   caged: 'Drop 2 Agudo (m7)', formula: 'R - 5 - b7 - b3' },
        'm6':      { bassOffset: 0,  offsets: [0, 2, 0, 1],   caged: 'Drop 2 Agudo (m6)', formula: 'R - 5 - 6 - b3' },
        'm9':      { bassOffset: 0,  offsets: [0, -2, 1, 0],  caged: 'Drop 2 Agudo (m7(9))', formula: 'R - b3 - b7 - 9' },
        'mMaj7':   { bassOffset: 0,  offsets: [0, 2, 2, 1],   caged: 'Drop 2 Agudo (mMaj7)', formula: 'R - 5 - 7 - b3' },
        'm7/b3':   { bassOffset: 3,  offsets: [0, 2, 0, 2],   caged: 'Drop 2 Agudo (1ª Inv m7)', formula: 'b3 - b7 - R - 5' },
        'm7/5':    { bassOffset: 7,  offsets: [0, 0, -1, 1],  caged: 'Drop 2 Agudo (2ª Inv m7)', formula: '5 - R - b3 - b7' },
        'm7/b7':   { bassOffset: 10, offsets: [0, 0, 0, 0],   caged: 'Drop 2 Agudo (3ª Inv m7)', formula: 'b7 - b3 - 5 - R' },
        'm7b5':    { bassOffset: 0,  offsets: [0, 1, 1, 1],   caged: 'Drop 2 Agudo (Semidisminuido)', formula: 'R - b5 - b7 - b3' },
        'm7b5/b3': { bassOffset: 3,  offsets: [0, 2, 0, 1],   caged: 'Drop 2 Agudo (1ª Inv ø)', formula: 'b3 - b7 - R - b5' },
        'm7b5/b7': { bassOffset: 10, offsets: [0, 0, -1, 0],  caged: 'Drop 2 Agudo (3ª Inv ø)', formula: 'b7 - b3 - b5 - R' },
        'm7b5/b5': { bassOffset: 6,  offsets: [0, 1, 0, 2],   caged: 'Drop 2 Agudo (2ª Inv ø)', formula: 'b5 - R - b3 - b7' },
        'dim7':    { bassOffset: 0,  offsets: [0, 1, 0, 1],   caged: 'Drop 2 Agudo (Disminuido 7)', formula: 'R - b5 - bb7 - b3' },
        'aug':     { bassOffset: 0,  offsets: [0, -1, -1, -2],caged: 'Drop 2 Agudo (Aumentado)', formula: 'R - 3 - #5 - R' }
      }
    },
    'rootless': {
      strings: [2, 3, 4, 5],
      shapes: {
        'maj7':    { bassOffset: 4,  offsets: [0, 2, 1, 1],   caged: 'Sin Fundamental (3-7-9-5)', formula: '3 - 7 - 9 - 5' },
        'maj9':    { bassOffset: 4,  offsets: [0, 2, 1, 1],   caged: 'Sin Fundamental (3-7-9-5)', formula: '3 - 7 - 9 - 5' },
        'maj7/3':  { bassOffset: 4,  offsets: [0, 2, 1, 1],   caged: 'Sin Fundamental (3-7-9-5)', formula: '3 - 7 - 9 - 5' },
        'maj7/5':  { bassOffset: 4,  offsets: [0, 2, 1, 1],   caged: 'Sin Fundamental (3-7-9-5)', formula: '3 - 7 - 9 - 5' },
        'maj7/7':  { bassOffset: 4,  offsets: [0, 2, 1, 1],   caged: 'Sin Fundamental (3-7-9-5)', formula: '3 - 7 - 9 - 5' },
        '7':       { bassOffset: 4,  offsets: [0, 1, 1, 1],   caged: 'Sin Fundamental (3-b7-9-5)', formula: '3 - b7 - 9 - 5' },
        '13':      { bassOffset: 10, offsets: [0, 1, 2, 2],   caged: 'Sin Fundamental (b7-3-13-9)', formula: 'b7 - 3 - 13 - 9' },
        '9':       { bassOffset: 4,  offsets: [0, 1, 1, 1],   caged: 'Sin Fundamental (3-b7-9-5)', formula: '3 - b7 - 9 - 5' },
        '7b5':     { bassOffset: 4,  offsets: [0, 1, 1, 0],   caged: 'Sin Fundamental (3-b7-9-b5)', formula: '3 - b7 - 9 - b5' },
        '7alt':    { bassOffset: 4,  offsets: [0, 1, 2, 2],   caged: 'Sin Fundamental (3-b7-#9-#5)', formula: '3 - b7 - #9 - #5' },
        '7/3':     { bassOffset: 4,  offsets: [0, 1, 1, 1],   caged: 'Sin Fundamental (3-b7-9-5)', formula: '3 - b7 - 9 - 5' },
        '7/5':     { bassOffset: 10, offsets: [0, 1, 2, 2],   caged: 'Sin Fundamental (b7-3-13-9)', formula: 'b7 - 3 - 13 - 9' },
        '7/b7':    { bassOffset: 10, offsets: [0, 1, 2, 2],   caged: 'Sin Fundamental (b7-3-13-9)', formula: 'b7 - 3 - 13 - 9' },
        'm7':      { bassOffset: 3,  offsets: [0, 2, 2, 2],   caged: 'Sin Fundamental (b3-b7-9-5)', formula: 'b3 - b7 - 9 - 5' },
        'm6':      { bassOffset: 3,  offsets: [0, 1, 2, 2],   caged: 'Sin Fundamental (b3-6-9-5)', formula: 'b3 - 6 - 9 - 5' },
        'm9':      { bassOffset: 3,  offsets: [0, 2, 2, 2],   caged: 'Sin Fundamental (b3-b7-9-5)', formula: 'b3 - b7 - 9 - 5' },
        'mMaj7':   { bassOffset: 3,  offsets: [0, 3, 2, 2],   caged: 'Sin Fundamental (b3-7-9-5)', formula: 'b3 - 7 - 9 - 5' },
        'm7/b3':   { bassOffset: 3,  offsets: [0, 2, 2, 2],   caged: 'Sin Fundamental (b3-b7-9-5)', formula: 'b3 - b7 - 9 - 5' },
        'm7/5':    { bassOffset: 3,  offsets: [0, 2, 2, 2],   caged: 'Sin Fundamental (b3-b7-9-5)', formula: 'b3 - b7 - 9 - 5' },
        'm7/b7':   { bassOffset: 3,  offsets: [0, 2, 2, 2],   caged: 'Sin Fundamental (b3-b7-9-5)', formula: 'b3 - b7 - 9 - 5' },
        'm7b5':    { bassOffset: 3,  offsets: [0, 2, 2, 1],   caged: 'Sin Fundamental (b3-b7-9-b5)', formula: 'b3 - b7 - 9 - b5' },
        'm7b5/b3': { bassOffset: 3,  offsets: [0, 2, 2, 1],   caged: 'Sin Fundamental (b3-b7-9-b5)', formula: 'b3 - b7 - 9 - b5' },
        'm7b5/b7': { bassOffset: 3,  offsets: [0, 2, 2, 1],   caged: 'Sin Fundamental (b3-b7-9-b5)', formula: 'b3 - b7 - 9 - b5' },
        'm7b5/b5': { bassOffset: 3,  offsets: [0, 2, 2, 1],   caged: 'Sin Fundamental (b3-b7-9-b5)', formula: 'b3 - b7 - 9 - b5' },
        'dim7':    { bassOffset: 3,  offsets: [0, 1, 0, 1],   caged: 'Sin Fundamental (°7 Simétrico)', formula: 'b3 - bb7 - R - b5' },
        'aug':     { bassOffset: 4,  offsets: [0, 1, 1, 2],   caged: 'Sin Fundamental (3-b7-9-#5)', formula: '3 - b7 - 9 - #5' }
      }
    }
  };

  function getBassOffsetForType(type) {
    const shape = VOICING_LIB['6432'].shapes[type];
    return shape ? shape.bassOffset : 0;
  }

  function formatChordSymbol(rootPc, type, keyPc = 0, preferSharp = false, explicitRoot = null) {
    const r = explicitRoot || noteName(rootPc, keyPc, preferSharp);
    const sp = (letterStep, semis) => spellInterval(r, letterStep, semis);
    switch (type) {
      case 'maj7':    return `${r}Maj7`;
      case 'maj9':    return `${r}Maj9`;
      case 'maj7/3':  return `${r}Maj7/${sp(2, 4)}`;
      case 'maj7/5':  return `${r}Maj7/${sp(4, 7)}`;
      case 'maj7/7':  return `${r}Maj7/${sp(6, 11)}`;
      case '7':       return `${r}7`;
      case '13':      return `${r}13`;
      case '9':       return `${r}7(9)`;
      case '7b5':     return `${r}7(b5)`;
      case '7alt':    return `${r}7(alt)`;
      case '7/3':     return `${r}7/${sp(2, 4)}`;
      case '7/5':     return `${r}7/${sp(4, 7)}`;
      case '7/b7':    return `${r}7/${sp(6, 10)}`;
      case 'm7':      return `${r}m7`;
      case 'm6':      return `${r}m6`;
      case 'm9':      return `${r}m7(9)`;
      case 'mMaj7':   return `${r}mMaj7`;
      case 'm7/b3':   return `${r}m7/${sp(2, 3)}`;
      case 'm7/5':    return `${r}m7/${sp(4, 7)}`;
      case 'm7/b7':   return `${r}m7/${sp(6, 10)}`;
      case 'm7b5':    return `${r}m7(b5)`;
      case 'm7b5/b3': return `${r}m7(b5)/${sp(2, 3)}`;
      case 'm7b5/b7': return `${r}m7(b5)/${sp(6, 10)}`;
      case 'm7b5/b5': return `${r}m7(b5)/${sp(4, 6)}`;
      case 'dim7':    return `${r}°7`;
      case 'aug':     return `${r}aug`;
      default:        return `${r}${type}`;
    }
  }

  const VALID_STRING_SETS = [
    'auto', '6432', '5432', '4321',
    'drop2_6', 'drop3_5', 'drop24_6', 'drop24_5',
    'drop23_6', 'drop23_5', 'dd23_6',
    'shell', 'shell_6', 'shell_5', 'rl_t1', 'rl_t2', 'rl_t3', 'rl_t4', 'rootless'
  ];

  const CHORD_TYPE_SPEC = {
    'maj7':    { ivs: [0, 4, 7, 11], bass: 0, rlKey: 'maj7' },
    'maj9':    { ivs: [0, 4, 11, 2], bass: 0, rlKey: 'maj7' },
    'maj7/3':  { ivs: [0, 4, 7, 11], bass: 4, rlKey: 'maj7' },
    'maj7/5':  { ivs: [0, 4, 7, 11], bass: 7, rlKey: 'maj7' },
    'maj7/7':  { ivs: [0, 4, 7, 11], bass: 11, rlKey: 'maj7' },
    '7':       { ivs: [0, 4, 7, 10], bass: 0, rlKey: '7' },
    '13':      { ivs: [0, 4, 9, 10], bass: 0, rlKey: '7' },
    '9':       { ivs: [0, 4, 10, 2], bass: 0, rlKey: '7' },
    '7b5':     { ivs: [0, 4, 6, 10], bass: 0, rlKey: '7' },
    '7alt':    { ivs: [0, 4, 8, 10], bass: 0, rlKey: '7alt' },
    '7/3':     { ivs: [0, 4, 7, 10], bass: 4, rlKey: '7' },
    '7/5':     { ivs: [0, 4, 7, 10], bass: 7, rlKey: '7' },
    '7/b7':    { ivs: [0, 4, 7, 10], bass: 10, rlKey: '7' },
    'm7':      { ivs: [0, 3, 7, 10], bass: 0, rlKey: 'm7' },
    'm6':      { ivs: [0, 3, 7, 9],  bass: 0, rlKey: 'm7' },
    'm9':      { ivs: [0, 3, 10, 2], bass: 0, rlKey: 'm7' },
    'mMaj7':   { ivs: [0, 3, 7, 11], bass: 0, rlKey: 'm7' },
    'm7/b3':   { ivs: [0, 3, 7, 10], bass: 3, rlKey: 'm7' },
    'm7/5':    { ivs: [0, 3, 7, 10], bass: 7, rlKey: 'm7' },
    'm7/b7':   { ivs: [0, 3, 7, 10], bass: 10, rlKey: 'm7' },
    'm7b5':    { ivs: [0, 3, 6, 10], bass: 0, rlKey: 'm7b5' },
    'm7b5/b3': { ivs: [0, 3, 6, 10], bass: 3, rlKey: 'm7b5' },
    'm7b5/b5': { ivs: [0, 3, 6, 10], bass: 6, rlKey: 'm7b5' },
    'm7b5/b7': { ivs: [0, 3, 6, 10], bass: 10, rlKey: 'm7b5' },
    'dim7':    { ivs: [0, 3, 6, 9],  bass: 0, rlKey: 'dim7' },
    'aug':     { ivs: [0, 4, 8, 10], bass: 0, rlKey: '7alt' }
  };

  const ALGO_VOICING_CACHE = new Map();

  function applyDropTransform(sortedNotes, dropType) {
    const n = [...sortedNotes];
    if (dropType === 'drop2') n[n.length - 2] -= 12;
    else if (dropType === 'drop3') n[n.length - 3] -= 12;
    else if (dropType === 'drop23') { n[n.length - 2] -= 12; n[n.length - 3] -= 12; }
    else if (dropType === 'drop24') { n[n.length - 2] -= 12; n[n.length - 4] -= 12; }
    else if (dropType === 'doubleDrop2Drop3') { n[n.length - 2] -= 24; n[n.length - 3] -= 12; }
    return n.sort((a, b) => a - b);
  }

  function isThirdInterval(iv) {
    return iv === '3' || iv === 'b3';
  }
  function isSeventhInterval(iv) {
    return iv === '7' || iv === 'b7' || iv === 'bb7' || iv === '6';
  }

  function voiceLeadingCost(prevVoicing, candNotes, rootPc, type) {
    const candFrets = candNotes.map(n => n.fret);
    const minF = Math.min(...candFrets);
    const maxF = Math.max(...candFrets);
    const span = maxF - minF;
    // Strict practical range: frets 1..10 ONLY (no open strings, never past fret 10 whenever a 1..10 position exists)
    const outOfRangePenalty = (maxF > 10 ? 600 + (maxF - 10) * 250 : 0) + (minF < 1 ? 600 : 0);

    if (!prevVoicing || !Array.isArray(prevVoicing.notes) || !prevVoicing.notes.length) {
      return outOfRangePenalty + span * 10 + Math.abs(minF - 4) * 3;
    }

    const prevNotes = prevVoicing.notes;
    const prevAvgFret = prevNotes.reduce((a, n) => a + n.fret, 0) / prevNotes.length;
    const candAvgFret = candFrets.reduce((a, f) => a + f, 0) / candFrets.length;

    // 1. Guide-tone (3rd & 7th) voice leading: keep common tone (3->7 / 7->3) or move by half/whole step
    const prev3 = prevNotes.find(n => isThirdInterval(n.interval));
    const prev7 = prevNotes.find(n => isSeventhInterval(n.interval));
    const annotated = candNotes.map(n => ({ ...n, interval: n.interval || getIntervalLabel(n.pc - rootPc, type) }));
    const cand3 = annotated.find(n => isThirdInterval(n.interval));
    const cand7 = annotated.find(n => isSeventhInterval(n.interval));

    let guideCost = 0;
    if ((prev3 || prev7) && (cand3 || cand7)) {
      const dist = (a, b) => (a && b) ? Math.abs(a.midi - b.midi) : 4;
      const crossDist = dist(prev3, cand7) + dist(prev7, cand3); // 3ª→7ª y 7ª→3ª
      const directDist = dist(prev3, cand3) + dist(prev7, cand7); // 3ª→3ª y 7ª→7ª
      const bestGuide = Math.min(crossDist, directDist);
      guideCost = bestGuide * 10;
      if (crossDist <= 2) guideCost -= 8;
    }

    // 2. Melodic soprano continuity + closest voice movement across all notes (sorted low-to-high)
    const pMidis = prevNotes.map(n => n.midi).sort((a, b) => a - b);
    const cMidis = candNotes.map(n => n.midi).sort((a, b) => a - b);
    const pairs = Math.min(pMidis.length, cMidis.length);
    let voiceMove = 0;
    for (let i = 0; i < pairs; i++) {
      voiceMove += Math.abs(cMidis[i] - pMidis[i]);
    }
    const prevTop = pMidis[pMidis.length - 1];
    const candTop = cMidis[cMidis.length - 1];
    const topJump = Math.abs(candTop - prevTop);
    // Strongly reward singing stepwise melodic motion (1-2 semitones) and common tones in soprano!
    const melodicTopCost = topJump === 0 ? 1 : (topJump === 1 ? -6 : (topJump === 2 ? -4 : (topJump <= 4 ? topJump * 6 + 6 : topJump * 11 + 18)));

    // 3. Hand position proximity + frets 1..10 range + ergonomic span
    const fretJump = Math.abs(candAvgFret - prevAvgFret);
    const bigJumpPenalty = fretJump > 3 ? (fretJump - 3) * 18 : 0;
    return outOfRangePenalty + guideCost + melodicTopCost + voiceMove * 3.5 + fretJump * 6.5 + bigJumpPenalty + span * 4;
  }

  function findOptimalFingeringForPitches(basePitches, bassStringIdx, maxSpanAllowed = 4, prevVoicing = null, rootPc = 0, type = '7') {
    const collect = (maxFretLimit) => {
      const valid = [];
      for (let octShift = -3; octShift <= 3; octShift++) {
        const shifted = basePitches.map(p => p + octShift * 12);
        const search = (noteIdx, fings) => {
          if (noteIdx === shifted.length) { valid.push(fings); return; }
          const target = shifted[noteIdx];
          const startStr = fings.length > 0 ? (fings[fings.length - 1].stringIdx + 1) : 0;
          for (let sIdx = startStr; sIdx < 6; sIdx++) {
            if (noteIdx === 0 && sIdx !== bassStringIdx) continue;
            const fret = target - STRING_OPEN_MIDI[sIdx];
            if (fret >= 1 && fret <= maxFretLimit) {
              const nextFings = fings.concat({ stringIdx: sIdx, fret, midi: target, pc: mod12(target) });
              const frets = nextFings.map(f => f.fret);
              const span = frets.length > 1 ? (Math.max(...frets) - Math.min(...frets)) : 0;
              if (span <= maxSpanAllowed) search(noteIdx + 1, nextFings);
            }
          }
        };
        search(0, []);
      }
      return valid;
    };
    // Strictly prefer frets 1..10 first; only expand if zero playable positions exist
    let valid = collect(10);
    if (!valid.length) valid = collect(12);
    if (!valid.length) return null;
    valid.sort((a, b) => voiceLeadingCost(prevVoicing, a, rootPc, type) - voiceLeadingCost(prevVoicing, b, rootPc, type));
    return valid[0];
  }

  function buildAlgoDropVoicing(rootPc, type, dropType, bassStringNum, setLabel, prevVoicing = null) {
    const spec = CHORD_TYPE_SPEC[type] || CHORD_TYPE_SPEC['7'];
    const rootMidiBase = 60 + mod12(rootPc);
    const bassStringIdx = 6 - bassStringNum;
    const maxSpan = (dropType === 'doubleDrop2Drop3') ? 6 : ((dropType === 'drop24' || dropType === 'drop23') ? 5 : 4);

    let pitches = spec.ivs.map(iv => rootMidiBase + iv).sort((a, b) => a - b);
    const candidates = [];
    for (let inv = 0; inv < pitches.length; inv++) {
      const dropped = applyDropTransform(pitches, dropType);
      const bassIv = mod12(dropped[0] - rootMidiBase);
      candidates.push({ dropped, bassIv });
      pitches = [...pitches];
      pitches[0] += 12;
      pitches.sort((a, b) => a - b);
    }

    const match = candidates.find(c => c.bassIv === spec.bass) || candidates[0];
    const isExplicitSlashBass = type.includes('/');
    let fing = null;
    if (prevVoicing && !isExplicitSlashBass) {
      // Melodic inversion voice-leading: test ALL inversions strictly within frets 1..10 and pick the smoothest melodic link!
      const melFings = [];
      candidates.forEach(c => {
        const f = findOptimalFingeringForPitches(c.dropped, bassStringIdx, maxSpan, prevVoicing, rootPc, type);
        if (f && Math.max(...f.map(x => x.fret)) <= 10) {
          const basePenalty = (c.bassIv === spec.bass) ? 0 : 4;
          melFings.push({ f, cost: voiceLeadingCost(prevVoicing, f, rootPc, type) + basePenalty });
        }
      });
      if (melFings.length) {
        melFings.sort((a, b) => a.cost - b.cost);
        fing = melFings[0].f;
      }
    }
    if (!fing) {
      fing = findOptimalFingeringForPitches(match.dropped, bassStringIdx, maxSpan, prevVoicing, rootPc, type);
    }
    // If requested inversion still exceeds fret 10, find the closest melodic inversion strictly within frets 1..10!
    if (!fing || Math.max(...fing.map(f => f.fret)) > 10) {
      const altFings = [];
      candidates.forEach(c => {
        const f = findOptimalFingeringForPitches(c.dropped, bassStringIdx, maxSpan, prevVoicing, rootPc, type);
        if (f && Math.max(...f.map(x => x.fret)) <= 10) altFings.push(f);
      });
      if (altFings.length) {
        altFings.sort((a, b) => voiceLeadingCost(prevVoicing, a, rootPc, type) - voiceLeadingCost(prevVoicing, b, rootPc, type));
        fing = altFings[0];
      }
    }
    if (!fing) return null;

    const tabArr = ['X', 'X', 'X', 'X', 'X', 'X'];
    const notes = fing.map(f => {
      tabArr[f.stringIdx] = String(f.fret);
      return { ...f, interval: getIntervalLabel(f.pc - rootPc, type) };
    });
    const formula = notes.map(n => n.interval).join(' - ');
    const invLabel = spec.bass === 0 ? 'Posición Fundamental'
      : (spec.bass === 3 || spec.bass === 4 ? '1ª Inversión (3ª en bajo)'
      : (spec.bass === 6 || spec.bass === 7 ? '2ª Inversión (5ª en bajo)' : '3ª Inversión (7ª en bajo)'));

    return {
      set: `${dropType}_${bassStringNum}`,
      setLabel,
      caged: `${setLabel} · ${invLabel}`,
      formula,
      bassFret: notes[0].fret,
      notes,
      tabString: tabArr.join(' - ')
    };
  }

  function buildShellOrRootlessVoicing(rootPc, type, modeKey, prevVoicing = null) {
    const spec = CHORD_TYPE_SPEC[type] || CHORD_TYPE_SPEC['7'];
    const rootMidiBase = 60 + mod12(rootPc);
    const rlSpecs = {
      'maj7': { guide: [4, 11], fifth: 7, ext1: 2, ext2: 9 },
      '7':    { guide: [4, 10], fifth: 7, ext1: 2, ext2: 9 },
      '7alt': { guide: [4, 10], fifth: 8, ext1: 3, ext2: 8 },
      'm7':   { guide: [3, 10], fifth: 7, ext1: 2, ext2: 5 },
      'm7b5': { guide: [3, 10], fifth: 6, ext1: 5, ext2: 8 },
      'dim7': { guide: [3, 9],  fifth: 6, ext1: 2, ext2: 5 }
    };
    const rl = rlSpecs[spec.rlKey] || rlSpecs['7'];

    if (modeKey === 'shell' || modeKey === 'shell_6' || modeKey === 'shell_5') {
      const [g3, g7] = rl.guide;
      const shellLayouts = [];
      if (modeKey === 'shell' || modeKey === 'shell_6') {
        shellLayouts.push({ bassStr: 0, strings: [0, 2, 3], ivs: [0, g7, g3], label: 'Shell Voicing (6ª · 6-4-3)' });
        shellLayouts.push({ bassStr: 0, strings: [0, 1, 2], ivs: [0, g3, g7], label: 'Shell Voicing (6ª · 6-5-4)' });
      }
      if (modeKey === 'shell' || modeKey === 'shell_5') {
        shellLayouts.push({ bassStr: 1, strings: [1, 2, 3], ivs: [0, g3, g7], label: 'Shell Voicing (5ª · 5-4-3)' });
        shellLayouts.push({ bassStr: 1, strings: [1, 3, 4], ivs: [0, g7, g3], label: 'Shell Voicing (5ª · 5-3-2)' });
      }

      const shellCandidates = [];
      shellLayouts.forEach((lay, layOrder) => {
        const bassPc = mod12(rootPc);
        for (let bFret = 1; bFret <= 10; bFret++) {
          if (mod12(STRING_OPEN_MIDI[lay.bassStr] + bFret) !== bassPc) continue;
          const bassMidi = STRING_OPEN_MIDI[lay.bassStr] + bFret;
          const s1 = lay.strings[1], s2 = lay.strings[2];
          const pc1 = mod12(rootPc + lay.ivs[1]);
          const pc2 = mod12(rootPc + lay.ivs[2]);

          const frets1 = [];
          const frets2 = [];
          for (let f = Math.max(1, bFret - 3); f <= Math.min(10, bFret + 3); f++) {
            if (mod12(STRING_OPEN_MIDI[s1] + f) === pc1 && STRING_OPEN_MIDI[s1] + f > bassMidi) frets1.push(f);
            if (mod12(STRING_OPEN_MIDI[s2] + f) === pc2 && STRING_OPEN_MIDI[s2] + f > bassMidi) frets2.push(f);
          }
          frets1.forEach(f1 => {
            frets2.forEach(f2 => {
              const m1 = STRING_OPEN_MIDI[s1] + f1;
              const m2 = STRING_OPEN_MIDI[s2] + f2;
              if (m2 <= m1) return;
              const allFrets = [bFret, f1, f2].filter(x => x > 0);
              const span = allFrets.length ? (Math.max(...allFrets) - Math.min(...allFrets)) : 0;
              if (span > 3) return;
              const fingArr = [
                { stringIdx: lay.bassStr, fret: bFret, midi: bassMidi, pc: bassPc },
                { stringIdx: s1, fret: f1, midi: m1, pc: pc1 },
                { stringIdx: s2, fret: f2, midi: m2, pc: pc2 }
              ];
              const score = voiceLeadingCost(prevVoicing, fingArr, rootPc, type) + (layOrder % 2) * 2;
              shellCandidates.push({ lay, score, fing: fingArr });
            });
          });
        }
      });

      if (shellCandidates.length) {
        shellCandidates.sort((a, b) => a.score - b.score);
        const best = shellCandidates[0];
        const tabArr = ['X', 'X', 'X', 'X', 'X', 'X'];
        const notes = best.fing.map(f => {
          tabArr[f.stringIdx] = String(f.fret);
          return { ...f, interval: getIntervalLabel(f.pc - rootPc, type) };
        });
        return {
          set: modeKey,
          setLabel: best.lay.label,
          caged: best.lay.label,
          formula: notes.map(n => n.interval).join(' - '),
          bassFret: notes[0].fret,
          notes,
          tabString: tabArr.join(' - ')
        };
      }
      return null;
    }

    const [g3, g7] = rl.guide;
    const f5 = rl.fifth;
    const is3Notes = (modeKey === 'rl_t1' || modeKey === 'rl_t2');
    const strings = is3Notes ? [2, 3, 4] : [2, 3, 4, 5];
    let combos = [];
    let labelTitle = '';
    if (modeKey === 'rl_t1') {
      labelTitle = 'Rootless Tipo 1 (3-5-7 · Cdas 4-3-2)';
      combos = [[g3, f5, g7], [g3, g7, f5], [g7, g3, f5], [g7, f5, g3], [f5, g3, g7], [f5, g7, g3]];
    } else if (modeKey === 'rl_t2') {
      labelTitle = 'Rootless Tipo 2 (3/7 + Ext. 2ª Cda)';
      combos = [[g3, g7, rl.ext1], [g7, g3, rl.ext1], [g3, g7, rl.ext2], [g7, g3, rl.ext2]];
    } else if (modeKey === 'rl_t3') {
      labelTitle = 'Rootless Tipo 3 (3-5-7 + Ext. 1ª Cda)';
      combos = [[g3, g7, f5, rl.ext1], [g7, g3, f5, rl.ext1], [g3, f5, g7, rl.ext1], [g7, f5, g3, rl.ext1], [g3, g7, f5, rl.ext2], [g7, g3, f5, rl.ext2]];
    } else {
      labelTitle = 'Rootless Tipo 4 (3/7 + Doble Ext. 2ª y 1ª)';
      combos = [[g3, g7, rl.ext1, rl.ext2], [g7, g3, rl.ext1, rl.ext2], [g3, g7, rl.ext2, rl.ext1], [g7, g3, rl.ext2, rl.ext1]];
    }

    const candidates = [];
    combos.forEach(ivCombo => {
      const lists = strings.map((sIdx, i) => {
        const targetPc = mod12(rootPc + ivCombo[i]);
        const frets = [];
        for (let f = 1; f <= 10; f++) {
          if (mod12(STRING_OPEN_MIDI[sIdx] + f) === targetPc) frets.push(f);
        }
        return frets;
      });
      const walk = (d, cur) => {
        if (d === lists.length) {
          const frets = cur.map(c => c.fret);
          const minF = Math.min(...frets), maxF = Math.max(...frets);
          const maxAllowed = minF >= 5 ? 4 : 3;
          if (maxF - minF > maxAllowed) return;
          const pcs = new Set(cur.map(c => c.pc));
          if (pcs.size !== cur.length) return;
          const sortedM = [...cur].sort((a, b) => a.midi - b.midi);
          for (let k = 0; k < sortedM.length - 1; k++) {
            if (sortedM[k + 1].midi - sortedM[k].midi === 1) return;
          }
          candidates.push({ cur, score: voiceLeadingCost(prevVoicing, cur, rootPc, type) });
          return;
        }
        const sIdx = strings[d];
        lists[d].forEach(fret => walk(d + 1, cur.concat({ stringIdx: sIdx, fret, midi: STRING_OPEN_MIDI[sIdx] + fret, pc: mod12(STRING_OPEN_MIDI[sIdx] + fret) })));
      };
      walk(0, []);
    });

    if (!candidates.length) return null;
    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[0].cur;
    const tabArr = ['X', 'X', 'X', 'X', 'X', 'X'];
    const notes = best.map(f => {
      tabArr[f.stringIdx] = String(f.fret);
      return { ...f, interval: getIntervalLabel(f.pc - rootPc, type) };
    });
    return {
      set: modeKey,
      setLabel: labelTitle,
      caged: labelTitle,
      formula: notes.map(n => n.interval).join(' - '),
      bassFret: notes[0].fret,
      notes,
      tabString: tabArr.join(' - ')
    };
  }

  function pickClosestPair(primary, alternate, prevVoicing, rootPc, type) {
    if (!primary) return alternate;
    if (!alternate) return primary;
    const pMax = Math.max(...primary.notes.map(n => n.fret));
    const aMax = Math.max(...alternate.notes.map(n => n.fret));
    // Never exceed fret 10 if the alternate bass string fits strictly inside frets 1..10!
    if (pMax > 10 && aMax <= 10) return alternate;
    if (!prevVoicing) return primary;
    const pCost = voiceLeadingCost(prevVoicing, primary.notes, rootPc, type);
    const aCost = voiceLeadingCost(prevVoicing, alternate.notes, rootPc, type);
    if (aMax <= 10 && aCost + 14 < pCost) return alternate;
    return primary;
  }

  function computeVoicing(rootPc, type, stringSetPref = 'auto', prevVoicing = null, nextHint = null, targetMelodyPc = null) {
    const prevKey = prevVoicing ? prevVoicing.notes.map(n => `${n.stringIdx}:${n.fret}`).join(',') : '';
    const nextKey = nextHint ? `${nextHint.rootPc}:${nextHint.type}` : '';
    const melKey = Number.isInteger(targetMelodyPc) ? String(mod12(targetMelodyPc)) : '';
    const instTag = STRING_OPEN_MIDI[0] === 45 ? 'req' : 'gtr';
    const cacheKey = `${instTag}|${rootPc}|${type}|${stringSetPref}|${prevKey}|${nextKey}|${melKey}`;
    if (ALGO_VOICING_CACHE.has(cacheKey)) return ALGO_VOICING_CACHE.get(cacheKey);

    const algoMap = {
      'drop2_6':  () => pickClosestPair(
        buildAlgoDropVoicing(rootPc, type, 'drop2', 6, 'Drop 2 (Bajo 6ª)', prevVoicing),
        buildAlgoDropVoicing(rootPc, type, 'drop2', 5, 'Drop 2 (Bajo 5ª · enlace)', prevVoicing),
        prevVoicing, rootPc, type
      ),
      'drop3_5':  () => pickClosestPair(
        buildAlgoDropVoicing(rootPc, type, 'drop3', 5, 'Drop 3 (Bajo 5ª)', prevVoicing),
        buildAlgoDropVoicing(rootPc, type, 'drop3', 6, 'Drop 3 (Bajo 6ª · enlace)', prevVoicing),
        prevVoicing, rootPc, type
      ),
      'drop24_6': () => pickClosestPair(
        buildAlgoDropVoicing(rootPc, type, 'drop24', 6, 'Drop 2 & 4 (Bajo 6ª)', prevVoicing),
        buildAlgoDropVoicing(rootPc, type, 'drop24', 5, 'Drop 2 & 4 (Bajo 5ª · enlace)', prevVoicing),
        prevVoicing, rootPc, type
      ),
      'drop24_5': () => pickClosestPair(
        buildAlgoDropVoicing(rootPc, type, 'drop24', 5, 'Drop 2 & 4 (Bajo 5ª)', prevVoicing),
        buildAlgoDropVoicing(rootPc, type, 'drop24', 6, 'Drop 2 & 4 (Bajo 6ª · enlace)', prevVoicing),
        prevVoicing, rootPc, type
      ),
      'drop23_6': () => pickClosestPair(
        buildAlgoDropVoicing(rootPc, type, 'drop23', 6, 'Drop 2 & 3 (Bajo 6ª)', prevVoicing),
        buildAlgoDropVoicing(rootPc, type, 'drop23', 5, 'Drop 2 & 3 (Bajo 5ª · enlace)', prevVoicing),
        prevVoicing, rootPc, type
      ),
      'drop23_5': () => pickClosestPair(
        buildAlgoDropVoicing(rootPc, type, 'drop23', 5, 'Drop 2 & 3 (Bajo 5ª)', prevVoicing),
        buildAlgoDropVoicing(rootPc, type, 'drop23', 6, 'Drop 2 & 3 (Bajo 6ª · enlace)', prevVoicing),
        prevVoicing, rootPc, type
      ),
      'dd23_6':   () => buildAlgoDropVoicing(rootPc, type, 'doubleDrop2Drop3', 6, 'Doble Drop 2 & 3 (6ª)', prevVoicing),
      'shell':    () => buildShellOrRootlessVoicing(rootPc, type, 'shell', prevVoicing),
      'shell_6':  () => pickClosestPair(
        buildShellOrRootlessVoicing(rootPc, type, 'shell_6', prevVoicing),
        buildShellOrRootlessVoicing(rootPc, type, 'shell_5', prevVoicing),
        prevVoicing, rootPc, type
      ),
      'shell_5':  () => pickClosestPair(
        buildShellOrRootlessVoicing(rootPc, type, 'shell_5', prevVoicing),
        buildShellOrRootlessVoicing(rootPc, type, 'shell_6', prevVoicing),
        prevVoicing, rootPc, type
      ),
      'rl_t1':    () => buildShellOrRootlessVoicing(rootPc, type, 'rl_t1', prevVoicing),
      'rl_t2':    () => buildShellOrRootlessVoicing(rootPc, type, 'rl_t2', prevVoicing),
      'rl_t3':    () => buildShellOrRootlessVoicing(rootPc, type, 'rl_t3', prevVoicing),
      'rl_t4':    () => buildShellOrRootlessVoicing(rootPc, type, 'rl_t4', prevVoicing)
    };
    if (algoMap[stringSetPref]) {
      const res = algoMap[stringSetPref]();
      if (res) {
        if (ALGO_VOICING_CACHE.size > 4000) ALGO_VOICING_CACHE.clear();
        ALGO_VOICING_CACHE.set(cacheKey, res);
        return res;
      }
    }

    const buildLibNotes = (setKey, octShift = 0, overrideType = null) => {
      const lib = VOICING_LIB[setKey];
      const useType = overrideType || type;
      const sh = lib.shapes[useType] || lib.shapes['7'];
      const bassPc = mod12(rootPc + sh.bassOffset);
      const openPc = mod12(STRING_OPEN_MIDI[lib.strings[0]]);
      const minOff = Math.min(...sh.offsets);
      let bf = mod12(bassPc - openPc);
      if (bf + minOff <= 0) bf += 12;
      bf += octShift * 12;
      const frets = sh.offsets.map(off => bf + off);
      if (Math.min(...frets) < 1 || Math.max(...frets) > 12) return null;
      const tabArr = ['X', 'X', 'X', 'X', 'X', 'X'];
      const notes = lib.strings.map((sIdx, i) => {
        const fret = frets[i];
        const midi = STRING_OPEN_MIDI[sIdx] + fret;
        const pc = mod12(midi);
        const interval = getIntervalLabel(pc - rootPc, useType);
        tabArr[sIdx] = String(fret);
        return { stringIdx: sIdx, fret, midi, pc, interval };
      });
      return { setKey, shape: sh, bassFret: bf, notes, tabArr, cost: voiceLeadingCost(prevVoicing, notes, rootPc, useType) };
    };

    const getFamilyInversions = (t) => {
      if (t.startsWith('maj')) return ['maj7', 'maj7/3', 'maj7/5', 'maj7/7'];
      if (t.startsWith('m7b5')) return ['m7b5', 'm7b5/b3', 'm7b5/b5', 'm7b5/b7'];
      if (t.startsWith('m7') || t === 'm9' || t === 'm6' || t === 'mMaj7') return ['m7', 'm7/b3', 'm7/5', 'm7/b7'];
      if (t === 'dim7' || t === 'aug') return [t];
      return ['7', '7/3', '7/5', '7/b7'];
    };

    // Look-ahead chromatic resolution bonus: if this chord is a leading-tone dim7 (↑½) or Sub7 (↓½)
    // resolving into nextHint, reward landing 1 fret away on the SAME bass string as the target chord!
    const nextTargetBonus = (notesArr) => {
      if (!nextHint || !notesArr || !notesArr.length) return 0;
      const isLeadDim = (type === 'dim7' && mod12(nextHint.rootPc - rootPc) === 1);
      const isSubRes  = ((type === '7b5' || type === '9' || type === '7') && mod12(rootPc - nextHint.rootPc) === 1);
      if (!isLeadDim && !isSubRes) return 0;
      const bass = notesArr[0];
      const nextFretOnSameStr = isLeadDim ? (bass.fret + 1) : (bass.fret - 1);
      if (nextFretOnSameStr >= 1 && nextFretOnSameStr <= 10 &&
          mod12(STRING_OPEN_MIDI[bass.stringIdx] + nextFretOnSameStr) === mod12(nextHint.rootPc)) {
        return -32; // Smooth 1-fret chromatic resolution on the same bass string!
      }
      return 0;
    };

    const melodyTopBonus = (notesArr) => {
      if (!Number.isInteger(targetMelodyPc) || !notesArr || !notesArr.length) return 0;
      const topNote = notesArr.reduce((best, n) => (n.midi > best.midi ? n : best), notesArr[0]);
      const topPc = mod12(topNote.midi);
      const tPc = mod12(targetMelodyPc);
      if (topPc === tPc) return -42; // Exact Chord-Melody soprano match!
      const semiDist = Math.min(mod12(topPc - tPc), mod12(tPc - topPc));
      return semiDist === 1 ? -10 : (semiDist === 2 ? -4 : 8);
    };

    const isChordMel = Number.isInteger(targetMelodyPc);
    const candidateSets = isChordMel
      ? (VOICING_LIB[stringSetPref] ? [stringSetPref, ...['4321', '5432', '6432'].filter(s => s !== stringSetPref)] : ['4321', '5432', '6432'])
      : ((stringSetPref === '6432' || stringSetPref === '5432')
          ? (!prevVoicing ? [stringSetPref] : [stringSetPref, stringSetPref === '6432' ? '5432' : '6432'])
          : (VOICING_LIB[stringSetPref]
              ? [stringSetPref]
              : (type === '7b5' || type === '13' ? ['6432', '5432'] : (type === '9' || type === 'm9' ? ['5432', '6432'] : ['6432', '5432']))));

    const libCands = [];
    const isExplicitSlash = type.includes('/');
    const searchTypes = (isChordMel || (prevVoicing && !isExplicitSlash && state.mode !== 'walking'))
      ? [type, ...getFamilyInversions(type).filter(t => t !== type)]
      : [type];

    candidateSets.forEach((sk, sOrder) => {
      searchTypes.forEach((tCand, tOrder) => {
        [-1, 0, 1].forEach(shf => {
          const c = buildLibNotes(sk, shf, tCand);
          if (c) {
            c.cost += (isChordMel ? sOrder * 4 : sOrder * 12) + (tOrder === 0 ? 0 : (isChordMel ? 1 : 5)) + nextTargetBonus(c.notes) + melodyTopBonus(c.notes);
            libCands.push(c);
          }
        });
      });
    });

    // Hard fret <= 10 guarantee: if no candidate fits strictly in frets 1..10, search adjacent sets & closest melodic inversions in 1..10!
    const hasUnder10 = libCands.some(c => Math.max(...c.notes.map(n => n.fret)) <= 10);
    if (!hasUnder10) {
      const allSets = ['6432', '5432', '4321'];
      const famInvs = getFamilyInversions(type);
      allSets.forEach((sk, sOrder) => {
        famInvs.forEach((invT, iOrder) => {
          [-1, 0, 1].forEach(shf => {
            const c = buildLibNotes(sk, shf, invT);
            if (c && Math.max(...c.notes.map(n => n.fret)) <= 10) {
              c.cost += (sk === candidateSets[0] ? 0 : 12 + sOrder * 4) + (invT === type ? 0 : 6 + iOrder * 2) + nextTargetBonus(c.notes);
              libCands.push(c);
            }
          });
        });
      });
    }

    let picked = null;
    if (libCands.length) {
      libCands.sort((a, b) => a.cost - b.cost);
      picked = libCands[0];
    } else {
      picked = buildLibNotes(candidateSets[0] || '6432', 0) || buildLibNotes('6432', 0);
    }

    const chosenSet = picked.setKey;
    const shape = picked.shape;
    const bassFret = picked.bassFret;
    const notes = picked.notes;
    const tabArr = picked.tabArr;

    const posLabel = (() => {
      if (chosenSet === 'rootless') return shape.caged || 'Sin Fundamental (3-5-7-9)';
      const strTag = chosenSet === '6432' ? '6ª cuerda' : (chosenSet === '5432' ? '5ª cuerda' : '4ª cuerda');
      if (type === '7b5') return `Sub7 X7(b5) (${strTag})`;
      if (type === '9') return `Posición 7(9) (${strTag})`;
      if (type === 'dim7') return `Disminuido Simétrico (°7 · ${strTag})`;
      if (type === 'aug') return `Aumentado Simétrico (${strTag})`;
      if (type.endsWith('/3') || type.endsWith('/b3')) return `1ª Inversión · Bajo en 3ª (${strTag})`;
      if (type.endsWith('/5') || type.endsWith('/b5')) return `2ª Inversión · Bajo en 5ª (${strTag})`;
      if (type.endsWith('/7') || type.endsWith('/b7')) return `3ª Inversión · Bajo en 7ª (${strTag})`;
      return `Posición Fundamental (${strTag})`;
    })();

    const finalObj = {
      set: chosenSet,
      setLabel: chosenSet === '6432' ? 'Set 6-4-3-2 (Drop 3)' : (chosenSet === '5432' ? 'Set 5-4-3-2 (Drop 2)' : (chosenSet === 'rootless' ? 'Sin Fundamental (3-5-7-9)' : 'Set 4-3-2-1 (Drop 2 Agudo)')),
      caged: posLabel,
      formula: shape.formula,
      bassFret,
      notes,
      tabString: tabArr.join(' - ')
    };
    ALGO_VOICING_CACHE.set(cacheKey, finalObj);
    return finalObj;
  }

  function assignFingerings(notes) {
    const fretted = notes.filter(n => n.fret > 0);
    if (!fretted.length) return notes.map(n => ({ ...n, finger: '' }));
    const sorted = [...fretted].sort((a, b) => (a.fret - b.fret) || (a.stringIdx - b.stringIdx));
    const fingerMap = new Map();
    const avail = ['1', '2', '3', '4'];
    if (sorted.length <= 4) {
      sorted.forEach(n => fingerMap.set(n.stringIdx, avail.shift() || '4'));
    } else {
      const minFret = sorted[0].fret;
      const minFretNotes = sorted.filter(n => n.fret === minFret);
      if (minFretNotes.length > 1) {
        minFretNotes.forEach(n => fingerMap.set(n.stringIdx, '1'));
        avail.shift();
        sorted.filter(n => n.fret !== minFret).forEach(n => fingerMap.set(n.stringIdx, avail.shift() || '4'));
      } else {
        sorted.forEach(n => fingerMap.set(n.stringIdx, avail.shift() || '4'));
      }
    }
    return notes.map(n => ({ ...n, finger: n.fret === 0 ? 'O' : (fingerMap.get(n.stringIdx) || '1') }));
  }

  /* =====================================================================
     2. DESARROLLO DE ACORDES (SANTOS & CORDOBÉS — 10 MODOS COMPLETOS)
  ===================================================================== */
  function buildMajorAsc4(baseType, deg2Type, isDom = false) {
    const inv1 = isDom ? '7/3' : 'maj7/3';
    const inv2 = isDom ? '7/5' : 'maj7/5';
    const inv3 = isDom ? '7/b7' : 'maj7/7';
    const d2_inv1 = deg2Type === '7' ? '7/3' : 'm7/b3';
    const d2_inv2 = deg2Type === '7' ? '7/5' : 'm7/5';
    const d2_inv3 = deg2Type === '7' ? '7/b7' : 'm7/b7';
    const pass3 = isDom ? 9 : 10;
    const pass4 = isDom ? 11 : 1;

    return [
      [
        { rel: 0, type: baseType, beats: 1, tag: 'Fund (1)', motion: 'Asc 1: Fund → 1ª Inv', tech: 'Paso Fundamental → 1ª Inversión', exp: 'Acorde básico → acorde tonal en su 2ª → acorde de paso (blue note) → 1ª inversión del inicial.', vl: 'Bajo cromático ascendente: 1 → 2 → #2 → 3.' },
        { rel: 2, type: deg2Type, beats: 1, tag: 'Tonal 2ª', motion: '2M Asc', tech: 'Acorde Tonal en 2ª', exp: 'Acorde diatónico de la escala emplazado en el segundo grado.', vl: 'Sube 1 tono.' },
        { rel: 3, type: isDom ? 'dim7' : 'm6', beats: 1, tag: isDom ? 'Paso (°7)' : 'Paso (#IIm6)', motion: 'Semitono Asc', preferSharp: true, tech: isDom ? 'Acorde de Paso (#2/b3)' : 'Paso Melódico #IIm6', exp: isDom ? 'Aprovecha la nota de paso (blue note) como puente disminuido hacia la 3ª mayor.' : 'Enlace melódico cromático con acorde m6 (ej. FMaj7 → Gm7 → G#m6 → FMaj7/A) manteniendo una conducción vocal impecable.', vl: isDom ? 'Disminuido simétrico.' : 'Conducción melódica cromática (G → G# → A).' },
        { rel: 0, type: inv1, beats: 1, tag: '1ª Inv (3)', motion: 'Semitono Asc', tech: 'Llegada a 1ª Inversión', exp: 'Primera inversión del acorde inicial con la 3ª en el bajo.', vl: 'Conecta con el 2º movimiento.' }
      ],
      [
        { rel: 0, type: inv1, beats: 1, tag: '1ª Inv (3)', motion: 'Asc 2: 1ª → 2ª Inv', tech: 'Paso 1ª → 2ª Inversión', exp: 'Primeras inversiones del básico y del tonal en 2ª, acorde de paso y 2ª inversión del inicial.', vl: 'Bajo ascendente: 3 → 4 → #4 → 5.' },
        { rel: 2, type: d2_inv1, beats: 1, tag: '1ª Inv II', motion: 'Grado Conjunto', tech: '1ª Inversión del Tonal en 2ª', exp: 'Mantiene la conducción lineal ascendente en el bajo.', vl: 'Conecta con el paso #4.' },
        { rel: 6, type: 'dim7', beats: 1, tag: 'Paso (#4°7)', motion: 'Semitono Asc', preferSharp: true, tech: 'Acorde de Paso (Blue Note #4)', exp: 'Empuja cromáticamente por semitono hacia la 5ª justa.', vl: 'Disminuido simétrico.' },
        { rel: 0, type: inv2, beats: 1, tag: '2ª Inv (5)', motion: 'Semitono Asc', tech: 'Llegada a 2ª Inversión', exp: 'Segunda inversión con la 5ª justa en el bajo.', vl: 'Cierra el 2º movimiento.' }
      ],
      [
        { rel: 0, type: inv2, beats: 1, tag: '2ª Inv (5)', motion: 'Asc 3: 2ª → 3ª Inv', tech: 'Paso 2ª → 3ª Inversión', exp: 'Segundas inversiones del básico y tonal en 2ª, acorde de paso y 3ª inversión del inicial.', vl: 'Bajo ascendente hacia la 7ª.' },
        { rel: 2, type: d2_inv2, beats: 1, tag: '2ª Inv II', motion: '2M Asc', tech: '2ª Inversión del Tonal en 2ª', exp: 'Continúa el ascenso por inversiones paralelas.', vl: 'Hacia el disminuido de paso.' },
        { rel: pass3, type: 'dim7', beats: 1, tag: 'Paso (°7)', motion: 'Semitono Asc', preferSharp: !isDom, tech: 'Acorde de Paso hacia 7ª', exp: 'Puente cromático ascendente hacia la 3ª inversión.', vl: 'Empuja por semitono.' },
        { rel: 0, type: inv3, beats: 1, tag: isDom ? '3ª Inv (b7)' : '3ª Inv (7)', motion: 'Semitono Asc', tech: 'Llegada a 3ª Inversión', exp: 'Tercera inversión con la 7ª en el bajo (se puede añadir la 9ª para mayor consonancia).', vl: 'Cierra el 3er movimiento.' }
      ],
      [
        { rel: 0, type: inv3, beats: 1, tag: isDom ? '3ª Inv (b7)' : '3ª Inv (7)', motion: 'Asc 4: 3ª → Fund', tech: 'Paso 3ª Inversión → Fundamental', exp: 'Terceras inversiones del básico y tonal en 2ª, acorde de paso y retorno a posición fundamental.', vl: 'Completa la octava entera del acorde.' },
        { rel: 2, type: d2_inv3, beats: 1, tag: '3ª Inv II', motion: 'Grado Conjunto', tech: '3ª Inversión del Tonal en 2ª', exp: 'Tensión modal en el bajo antes del paso final.', vl: 'Prepara el disminuido final.' },
        { rel: pass4, type: 'dim7', beats: 1, tag: 'Paso (°7)', motion: 'Semitono Asc', preferSharp: !isDom, tech: 'Acorde de Paso Final', exp: 'Prepara la resolución definitiva en la fundamental.', vl: 'Conducción vocal cerrada.' },
        { rel: 0, type: baseType, beats: 1, tag: 'Fund (8ª)', motion: 'Resolución', tech: 'Retorno a Fundamental', exp: 'Completa los 4 movimientos ascendentes por inversión.', vl: 'Octava completa dominada.' }
      ]
    ];
  }

  function buildMinorAsc4(baseType, deg2Rel, deg2Type, isLocrian = false, isMelodic = false) {
    const inv1 = isLocrian ? 'm7b5/b3' : 'm7/b3';
    const inv2 = isLocrian ? 'm7b5/b5' : 'm7/5';
    const inv3 = isLocrian ? 'm7b5/b7' : 'm7/b7';
    const d2_inv1 = deg2Type === 'maj7' ? 'maj7/3' : (deg2Type === 'm7b5' ? 'm7b5/b3' : 'm7/b3');
    const d2_inv2 = deg2Type === 'maj7' ? 'maj7/5' : (deg2Type === 'm7b5' ? 'm7b5/b5' : 'm7/5');
    const d2_inv3 = deg2Type === 'maj7' ? 'maj7/7' : (deg2Type === 'm7b5' ? 'm7b5/b7' : 'm7/b7');

    return [
      [
        { rel: 0, type: baseType, beats: 1, tag: 'Fund (1)', motion: 'Asc 1: Fund → 1ª Inv', tech: 'Movimiento Menor 1 (Ida y Vuelta)', exp: 'Acorde básico → tonal en su 2ª → 1ª inversión → repite tonal en su 2ª (al carecer de blue note mayor).', vl: 'Movimiento pendular elegante.' },
        { rel: deg2Rel, type: deg2Type, beats: 1, tag: 'Tonal 2ª', motion: 'Ascenso Diatónico', tech: 'Tonal en 2ª', exp: 'Acorde diatónico de la escala en el segundo grado.', vl: 'Pivote central.' },
        { rel: 0, type: inv1, beats: 1, tag: '1ª Inv (b3)', motion: 'Ascenso a b3', tech: '1ª Inversión', exp: 'Coloca la 3ª menor en el bajo.', vl: 'Regresa al acorde tonal en 2ª.' },
        { rel: deg2Rel, type: deg2Type, beats: 1, tag: 'Repite 2ª', motion: 'Retorno', tech: 'Repetición Tonal 2ª', exp: 'Cierra el primer tramo (si el siguiente acorde está a 4ª asc., reemplazar por °7 en sensible).', vl: 'Prepara el 2º movimiento.' }
      ],
      [
        { rel: 0, type: inv1, beats: 1, tag: '1ª Inv (b3)', motion: 'Asc 2: 1ª → 2ª Inv', tech: 'Movimiento Menor 2 (Ida y Vuelta)', exp: '1ª inv del básico → 1ª inv del tonal en 2ª → 2ª inv del básico → repite 1ª inv del tonal en 2ª.', vl: 'Bajo escalar de ida y vuelta.' },
        { rel: deg2Rel, type: d2_inv1, beats: 1, tag: '1ª Inv II', motion: 'Ascenso', tech: '1ª Inv del Tonal en 2ª', exp: 'Enlace diatónico por inversión.', vl: 'Hacia 2ª inversión.' },
        { rel: 0, type: inv2, beats: 1, tag: isLocrian ? '2ª Inv (b5)' : '2ª Inv (5)', motion: 'Ascenso', tech: '2ª Inversión', exp: 'Coloca la 5ª (o b5) en el bajo.', vl: 'Regresa a 1ª inv del II.' },
        { rel: deg2Rel, type: d2_inv1, beats: 1, tag: 'Repite 1ª II', motion: 'Retorno', tech: 'Repite 1ª Inv II', exp: 'Cierra el 2º movimiento.', vl: 'Conducción fluida.' }
      ],
      [
        { rel: 0, type: inv2, beats: 1, tag: isLocrian ? '2ª Inv (b5)' : '2ª Inv (5)', motion: 'Asc 3: 2ª → 3ª Inv', tech: 'Movimiento Menor 3 (Ida y Vuelta)', exp: '2ª inv del básico → 2ª inv del tonal en 2ª → 3ª inv del básico → repite 2ª inv del tonal en 2ª.', vl: 'Asciende hacia la 7ª.' },
        { rel: deg2Rel, type: d2_inv2, beats: 1, tag: '2ª Inv II', motion: 'Ascenso', tech: '2ª Inv del Tonal en 2ª', exp: 'Pivote en 2ª inversión.', vl: 'Hacia 3ª inversión.' },
        { rel: isMelodic ? 11 : 0, type: isMelodic ? 'aug' : inv3, beats: 1, tag: isMelodic ? '3ª Inv (7M)' : '3ª Inv (b7)', motion: 'Ascenso', tech: '3ª Inversión', exp: 'Alcanza la séptima en el bajo.', vl: 'Regresa a 2ª inv del II.' },
        { rel: deg2Rel, type: d2_inv2, beats: 1, tag: 'Repite 2ª II', motion: 'Retorno', tech: 'Repite 2ª Inv II', exp: 'Prepara el cierre en fundamental.', vl: 'Hacia el 4º movimiento.' }
      ],
      [
        { rel: isMelodic ? 11 : 0, type: isMelodic ? 'aug' : inv3, beats: 1, tag: isMelodic ? '3ª Inv (7M)' : '3ª Inv (b7)', motion: 'Asc 4: 3ª → Fund', tech: 'Movimiento Menor 4 (Ida y Vuelta)', exp: '3ª inv del básico → 3ª inv del tonal en 2ª → acorde inicial en fundamental → repite 3ª inv del tonal en 2ª.', vl: 'Completa el ciclo de 4 inversiones.' },
        { rel: deg2Rel, type: d2_inv3, beats: 1, tag: '3ª Inv II', motion: 'Ascenso', tech: '3ª Inv del Tonal en 2ª', exp: 'Sonoridad suspendida modal.', vl: 'Resuelve en fundamental.' },
        { rel: 0, type: isMelodic ? 'mMaj7' : baseType, beats: 1, tag: 'Fund (8ª)', motion: 'Estabilidad', tech: 'Acorde en Fundamental', exp: 'Llegada a posición fundamental.', vl: 'Último retorno al II.' },
        { rel: deg2Rel, type: d2_inv3, beats: 1, tag: 'Repite 3ª II', motion: 'Suspensión', tech: 'Repite 3ª Inv II', exp: 'Listo para reiniciar el ciclo o resolver a 4ª ascendente con °7 en sensible.', vl: 'Enlace modal completo.' }
      ]
    ];
  }

  function buildPhrygianAsc4() {
    return [
      [
        { rel: 0, type: '7alt', beats: 1, tag: 'Fund (7alt)', motion: 'Asc 1 (Nota 1 PDF)', tech: 'Mixolidio b2 b6: Fund → 1ª Inv (°7 en 3ª)', exp: 'Según la Nota 1 del PDF, en acordes 7(alt) frigios mayores se considera 1ª inversión el disminuido situado 2 tonos arriba (E°7 sobre C7alt).', vl: 'Bajo: 1 → b2 → #2 → 3.' },
        { rel: 1, type: 'maj7', beats: 1, tag: 'Tonal b2', motion: 'Semitono Asc', tech: 'Acorde Tonal bII (DbMaj7)', exp: 'Acorde diatónico frigio emplazado en la 2ª menor.', vl: 'Color frigio español/jazz.' },
        { rel: 3, type: 'dim7', beats: 1, tag: 'Paso (°7)', motion: '2M Asc', preferSharp: true, tech: 'Paso Disminuido', exp: 'Acorde de paso cromático hacia el disminuido de 3ª mayor.', vl: 'Empuja hacia E°7.' },
        { rel: 4, type: 'dim7', beats: 1, tag: '1ª Inv (3°7)', motion: 'Semitono Asc', tech: '1ª Inversión Frigia (E°7)', exp: 'Disminuido emplazado dos tonos por encima (sustituto de 7b9).', vl: 'Cierra el 1er tramo.' }
      ],
      [
        { rel: 4, type: 'dim7', beats: 1, tag: '1ª Inv (3°7)', motion: 'Asc 2: 1ª → 2ª Inv', tech: 'Mixolidio b2 b6: 1ª → 2ª Inv', exp: 'Parte del disminuido en 3ª mayor hacia el disminuido sobre la 5ª.', vl: 'Bajo: 3 → 4 → #4 → 5.' },
        { rel: 5, type: 'mMaj7', beats: 1, tag: 'Tonal 4º', motion: 'Semitono Asc', tech: 'Acorde Tonal 4º Grado (FmMaj7)', exp: 'Propio de la escala menor armónica del IV grado.', vl: 'Sube a #4°7.' },
        { rel: 6, type: 'dim7', beats: 1, tag: 'Paso (#4°7)', motion: 'Semitono Asc', preferSharp: true, tech: 'Passing Note', exp: 'Puente cromático.', vl: 'Hacia 2ª inv.' },
        { rel: 7, type: 'dim7', beats: 1, tag: '2ª Inv (5°7)', motion: 'Semitono Asc', tech: '2ª Inversión (G°7)', exp: 'Disminuido sobre la 5ª (tabla Mixolidio b2 b6).', vl: 'Cierra 2º tramo.' }
      ],
      [
        { rel: 7, type: 'dim7', beats: 1, tag: '2ª Inv (5°7)', motion: 'Asc 3: 2ª → 3ª Inv', tech: 'Mixolidio b2 b6: 2ª → 3ª Inv', exp: 'Avanza hacia el disminuido sobre b7 pasando por el relativo aumentado b6.', vl: 'Bajo: 5 → b6 → 6 → b7.' },
        { rel: 8, type: 'aug', beats: 1, tag: 'Relativo b6', motion: 'Semitono Asc', tech: 'Relativo Aumentado (Abaug)', exp: 'Color característico del Mixolidio b2 b6.', vl: 'Hacia paso cromático.' },
        { rel: 9, type: 'dim7', beats: 1, tag: 'Paso (6°7)', motion: 'Semitono Asc', tech: 'Passing Note', exp: 'Empuja hacia Bb°7.', vl: 'Semitono arriba.' },
        { rel: 10, type: 'dim7', beats: 1, tag: '3ª Inv (b7°7)', motion: 'Semitono Asc', tech: '3ª Inversión (Bb°7)', exp: 'Disminuido sobre la b7.', vl: 'Cierra 3er tramo.' }
      ],
      [
        { rel: 10, type: 'dim7', beats: 1, tag: '3ª Inv (b7°7)', motion: 'Asc 4: 3ª → Fund', tech: 'Mixolidio b2 b6: 3ª → Fund', exp: 'Retorna a la fundamental 7(alt) por movimiento cromático.', vl: 'Bajo: b7 → b7(7) → 7 → 1.' },
        { rel: 10, type: '7', beats: 1, tag: 'bVII7', motion: 'Estabilidad', tech: 'Paso Modal', exp: 'Puente hacia la sensible.', vl: 'Hacia B°7.' },
        { rel: 11, type: 'dim7', beats: 1, tag: 'Paso (B°7)', motion: 'Semitono Asc', tech: 'Sensible Cromática', exp: 'Empuja directamente a la fundamental.', vl: 'Semitono arriba.' },
        { rel: 0, type: '7alt', beats: 1, tag: 'Fund (7alt)', motion: 'Resolución', tech: 'Retorno a Fundamental', exp: 'Cierra las 4 inversiones del dominante Mixolidio b2 b6.', vl: 'Máxima tensión armónica.' }
      ]
    ];
  }

  const CHORD_TYPE_CATALOG = {
    maj7_ionian: {
      title: 'Maj7 — Escala Jónica (Desarrollo Completo)',
      baseType: 'maj7',
      ascBars: buildMajorAsc4('maj7', 'm7', false),
      descBars: [
        [
          { rel: 0, type: 'maj7', beats: 1, tag: 'Fund', motion: 'Desc 1: Fund → 2ª Inv', tech: 'Tabla Pág. 3: Jónico (Fund → 2ª)', exp: 'Fundamental → 3ª inversión (con 9ª consonante) → Relativo menor (VIm7) → 2ª inversión.', vl: 'Bajo descendente: 1 → 7 → 6 → 5.' },
          { rel: 0, type: 'maj7/7', beats: 1, tag: '3ª Inv (7)', motion: 'Semitono Desc', tech: '3ª Inversión (CMaj7/B)', exp: 'Se puede introducir la 9ª para mayor consonancia.', vl: 'Baja a la 6ª.' },
          { rel: 9, type: 'm7', beats: 1, tag: 'Relativo (6)', motion: '2M Desc', tech: 'Relativo Menor (Am7)', exp: 'Comparte 3 notas con la tónica.', vl: 'Baja a la 5ª.' },
          { rel: 0, type: 'maj7/5', beats: 1, tag: '2ª Inv (5)', motion: '2M Desc', tech: '2ª Inversión (CMaj7/G)', exp: 'Llega a la 5ª en el bajo para continuar el descenso.', vl: 'Prepara 4º → 1º.' }
        ],
        [
          { rel: 5, type: 'maj7', beats: 1, tag: '4º Grado', motion: 'Desc 2: 2ª Inv → Fund', tech: 'Tabla Pág. 3: Jónico (4º → 1º)', exp: 'Acordes tonales descendentes: IVMaj7 → IIIm7 → IIm7 → IMaj7.', vl: 'Bajo diatónico: 4 → 3 → 2 → 1.' },
          { rel: 4, type: 'm7', beats: 1, tag: '3º Grado', motion: 'Semitono Desc', tech: 'IIIm7 (Em7)', exp: 'Función de tónica en descenso.', vl: 'Baja a II.' },
          { rel: 2, type: 'm7', beats: 1, tag: '2º Grado', motion: '2M Desc', tech: 'IIm7 (Dm7)', exp: 'Prepara el reposo en la fundamental.', vl: 'Baja a I.' },
          { rel: 0, type: 'maj7', beats: 1, tag: 'Fundamental', motion: '2M Desc', tech: 'Retorno IMaj7', exp: 'Completa el desarrollo descendente de toda la octava.', vl: 'Reposo final.' }
        ]
      ]
    },
    maj7_lydian: {
      title: 'Maj7 — Escala Lidia #4 (Desarrollo Completo)',
      baseType: 'maj7',
      ascBars: buildMajorAsc4('maj7', '7', false),
      descBars: [
        [
          { rel: 0, type: 'maj7', beats: 1, tag: 'Fund', motion: 'Desc 1: Fund → 2ª Inv', tech: 'Tabla Pág. 3: Lidio (Fund → 2ª)', exp: 'Igual que Jónico en la primera mitad: CMaj7 → CMaj7/B → Am7 → CMaj7/G.', vl: 'Bajo: 1 → 7 → 6 → 5.' },
          { rel: 0, type: 'maj7/7', beats: 1, tag: '3ª Inv (7)', motion: 'Semitono Desc', tech: '3ª Inversión', exp: 'Séptima mayor en el bajo.', vl: 'Hacia relativo.' },
          { rel: 9, type: 'm7', beats: 1, tag: 'Relativo (6)', motion: '2M Desc', tech: 'Relativo Menor', exp: 'VIm7 diatónico.', vl: 'Hacia 2ª inv.' },
          { rel: 0, type: 'maj7/5', beats: 1, tag: '2ª Inv (5)', motion: '2M Desc', tech: '2ª Inversión', exp: 'Enlaza hacia el #IVm7(b5) lidio.', vl: 'Semitono abajo.' }
        ],
        [
          { rel: 6, type: 'm7b5', beats: 1, tag: '#4 Grado', motion: 'Desc 2: Lidio (#4 → 1)', preferSharp: true, tech: 'Tabla Pág. 3: Lidio (#4 → 1)', exp: 'Usa #IVm7(b5) (F#m7b5) → IIIm7 (Em7) → II7 (D7) → IMaj7.', vl: 'Bajo lidio brillante: #4 → 3 → 2 → 1.' },
          { rel: 4, type: 'm7', beats: 1, tag: '3º Grado', motion: '2M Desc', tech: 'IIIm7 (Em7)', exp: 'Conduce hacia el II7 lidio.', vl: 'Baja 1 tono.' },
          { rel: 2, type: '7', beats: 1, tag: 'II7 Lidio', motion: '2M Desc', tech: 'II7 (D7)', exp: 'El 2º grado del modo Lidio es dominante (contiene el #4).', vl: 'Resuelve a IMaj7.' },
          { rel: 0, type: 'maj7', beats: 1, tag: 'Fundamental', motion: '2M Desc', tech: 'Retorno IMaj7', exp: 'Resolución lidia completa.', vl: 'Reposo.' }
        ]
      ]
    },
    dom7_mixo: {
      title: '7 — Escala Mixolidia (Desarrollo Completo)',
      baseType: '7',
      ascBars: buildMajorAsc4('7', 'm7', true),
      descBars: [
        [
          { rel: 0, type: '7', beats: 1, tag: 'Fund', motion: 'Desc 1: Mixolidio', tech: 'Tabla Pág. 3: Mixolidio (Fund → 2ª)', exp: 'C7 → C7/Bb → Am7 → C7/G. Clásico walking descendente de dominante.', vl: 'Bajo: 1 → b7 → 6 → 5.' },
          { rel: 0, type: '7/b7', beats: 1, tag: '3ª Inv (b7)', motion: '2M Desc', tech: '3ª Inversión (C7/Bb)', exp: 'Séptima menor en el bajo.', vl: 'Semitono a la 6ª.' },
          { rel: 9, type: 'm7', beats: 1, tag: 'Relativo (6)', motion: 'Semitono Desc', tech: 'Relativo (Am7)', exp: 'VIm7 de paso.', vl: 'Baja a la 5ª.' },
          { rel: 0, type: '7/5', beats: 1, tag: '2ª Inv (5)', motion: '2M Desc', tech: '2ª Inversión (C7/G)', exp: 'Prepara la bajada desde el 4º grado.', vl: 'Hacia FMaj7.' }
        ],
        [
          { rel: 5, type: 'maj7', beats: 1, tag: '4º Grado', motion: 'Desc 2: Mixolidio (4 → 1)', tech: 'Tabla Pág. 3: Mixolidio (4º → 1º)', exp: 'FMaj7 → Em7(b5) → Dm7 → C7.', vl: 'Bajo mixolidio: 4 → 3 → 2 → 1.' },
          { rel: 4, type: 'm7b5', beats: 1, tag: '3º (ø)', motion: 'Semitono Desc', tech: 'IIIm7(b5) (Em7b5)', exp: 'El 3er grado de Mixolidio es semidisminuido (contiene la b7 del acorde).', vl: 'Baja a Dm7.' },
          { rel: 2, type: 'm7', beats: 1, tag: '2º Grado', motion: '2M Desc', tech: 'IIm7 (Dm7)', exp: 'Conduce a la fundamental.', vl: 'Baja a C7.' },
          { rel: 0, type: '7', beats: 1, tag: 'Fundamental', motion: '2M Desc', tech: 'Retorno Dom 7', exp: 'Cierra el descenso mixolidio.', vl: 'Resolución.' }
        ]
      ]
    },
    dom7_overtone: {
      title: '7 — Escala Mixolidio #4 (Desarrollo Completo)',
      baseType: '7',
      ascBars: buildMajorAsc4('7', '7', true),
      descBars: [
        [
          { rel: 0, type: '7', beats: 1, tag: 'Fund', motion: 'Desc 1: Overtone', tech: 'Tabla Pág. 3: Overtone (Fund → 2ª)', exp: 'C7 → C7/Bb → Am7 → C7/G.', vl: 'Bajo: 1 → b7 → 6 → 5.' },
          { rel: 0, type: '7/b7', beats: 1, tag: '3ª Inv (b7)', motion: '2M Desc', tech: '3ª Inversión', exp: 'Bajo en b7.', vl: 'Hacia 6ª.' },
          { rel: 9, type: 'm7', beats: 1, tag: 'Relativo (6)', motion: 'Semitono Desc', tech: 'Relativo (Am7)', exp: 'VIm7.', vl: 'Hacia 5ª.' },
          { rel: 0, type: '7/5', beats: 1, tag: '2ª Inv (5)', motion: '2M Desc', tech: '2ª Inversión', exp: 'Prepara el #4 aumentado/semidisminuido.', vl: 'Semitono abajo.' }
        ],
        [
          { rel: 6, type: 'aug', beats: 1, tag: '#4 (aug)', motion: 'Desc 2: Overtone (#4 → 1)', preferSharp: true, tech: 'Tabla Pág. 3: Mixolidio #4 (#4 → 1)', exp: 'F#aug → Em7(b5) → D7 → C7 (propio de Mixolidio #4 / menor melódica del V).', vl: 'Bajo: #4 → 3 → 2 → 1.' },
          { rel: 4, type: 'm7b5', beats: 1, tag: '3º (ø)', motion: '2M Desc', tech: 'IIIm7(b5) (Em7b5)', exp: 'Dos semidisminuidos consecutivos por tono.', vl: 'Baja a II7.' },
          { rel: 2, type: '7', beats: 1, tag: 'II7', motion: '2M Desc', tech: 'II7 (D7)', exp: 'Dominante sobre el 2º grado (#4).', vl: 'Baja a I7.' },
          { rel: 0, type: '7', beats: 1, tag: 'Fundamental', motion: '2M Desc', tech: 'Retorno I7', exp: 'Completa el descenso Overtone.', vl: 'Reposo.' }
        ]
      ]
    },
    dom7_phrygian: {
      title: '7(alt) — Mixolidio b2 b6 (Nota 1 + Tablas Pág. 3)',
      baseType: '7alt',
      ascBars: buildPhrygianAsc4(),
      descBars: [
        [
          { rel: 0, type: '7alt', beats: 1, tag: 'Fund', motion: 'Desc 1: Mixolidio b2 b6', tech: 'Tabla Pág. 3: Mixolidio b2 b6 (Fund → 2ª)', exp: 'C7(alt) → Bb°7 → Abaug → G°7. Sustituye inversiones por disminuidos y aumentado.', vl: 'Bajo: 1 → b7 → b6 → 5.' },
          { rel: 10, type: 'dim7', beats: 1, tag: '3ª Inv (b7°7)', motion: '2M Desc', tech: 'Bb°7', exp: 'Disminuido en b7.', vl: 'Baja a b6.' },
          { rel: 8, type: 'aug', beats: 1, tag: 'Relativo (b6)', motion: '2M Desc', tech: 'Abaug', exp: 'Acorde aumentado sobre el b6.', vl: 'Semitono a 5ª.' },
          { rel: 7, type: 'dim7', beats: 1, tag: '2ª Inv (5°7)', motion: 'Semitono Desc', tech: 'G°7', exp: 'Disminuido sobre la 5ª.', vl: 'Hacia FmMaj7.' }
        ],
        [
          { rel: 5, type: 'mMaj7', beats: 1, tag: '4º (mMaj7)', motion: 'Desc 2: Frigio (4 → 1)', tech: 'Tabla Pág. 3: Mixolidio b2 b6 (4º → 1º)', exp: 'FmMaj7 → E°7 → Db°7 → C7(alt) (armonía de la escala menor armónica).', vl: 'Bajo exótico: 4 → 3 → b2 → 1.' },
          { rel: 4, type: 'dim7', beats: 1, tag: '3º (°7)', motion: 'Semitono Desc', tech: 'E°7', exp: 'Disminuido sobre la sensible del IV.', vl: 'Baja a b2.' },
          { rel: 1, type: 'dim7', beats: 1, tag: 'b2 (°7)', motion: '3m Desc', tech: 'Db°7', exp: 'Disminuido sobre la 2ª menor (Tabla Mixolidio b2 b6).', vl: 'Semitono a 1.' },
          { rel: 0, type: '7alt', beats: 1, tag: 'Fundamental', motion: 'Semitono Desc', tech: 'Retorno 7(alt)', exp: 'Cierra el descenso Mixolidio b2 b6.', vl: 'Máxima tensión.' }
        ]
      ]
    },
    min7_dorian: {
      title: 'm7 — Escala Dórica (Desarrollo Completo)',
      baseType: 'm7',
      ascBars: buildMinorAsc4('m7', 2, 'm7', false, false),
      descBars: [
        [
          { rel: 0, type: 'm7', beats: 1, tag: 'Fund', motion: 'Desc 1: Dórico', tech: 'Tabla Pág. 3: Dórico (Fund → 2ª)', exp: 'Cm7 → Cm7/Bb → Am7(b5) → Cm7/G. El relativo dórico es VIm7(b5).', vl: 'Bajo: 1 → b7 → 6 → 5.' },
          { rel: 0, type: 'm7/b7', beats: 1, tag: '3ª Inv (b7)', motion: '2M Desc', tech: '3ª Inversión', exp: 'Bajo en b7.', vl: 'Semitono a 6ª.' },
          { rel: 9, type: 'm7b5', beats: 1, tag: 'Relativo (6ø)', motion: 'Semitono Desc', tech: 'Am7(b5)', exp: 'Color dórico característico (6ª mayor).', vl: 'Baja a 5ª.' },
          { rel: 0, type: 'm7/5', beats: 1, tag: '2ª Inv (5)', motion: '2M Desc', tech: '2ª Inversión', exp: 'Prepara el descenso desde IV7.', vl: 'Baja a 4º.' }
        ],
        [
          { rel: 5, type: '7', beats: 1, tag: 'IV7 Dórico', motion: 'Desc 2: Dórico (4 → 1)', tech: 'Tabla Pág. 3: Dórico (4º → 1º)', exp: 'F7 → EbMaj7 → Dm7 → Cm7.', vl: 'Bajo dórico: 4 → b3 → 2 → 1.' },
          { rel: 3, type: 'maj7', beats: 1, tag: 'b3 (Maj7)', motion: '2M Desc', tech: 'bIIIMaj7 (EbMaj7)', exp: 'Relativo mayor del tono.', vl: 'Semitono a 2º.' },
          { rel: 2, type: 'm7', beats: 1, tag: '2º (m7)', motion: 'Semitono Desc', tech: 'IIm7 (Dm7)', exp: 'Acorde menor en 2º grado (dórico).', vl: 'Baja a 1.' },
          { rel: 0, type: 'm7', beats: 1, tag: 'Fundamental', motion: '2M Desc', tech: 'Retorno Im7', exp: 'Cierra el descenso dórico.', vl: 'Reposo modal.' }
        ]
      ]
    },
    min7_melodic: {
      title: 'm7 — Dórico / Menor Melódico (Desarrollo Completo)',
      baseType: 'm7',
      ascBars: buildMinorAsc4('m7', 2, 'm7', false, true),
      descBars: [
        [
          { rel: 0, type: 'mMaj7', beats: 1, tag: 'Fund (mMaj7)', motion: 'Desc 1: Melódico', tech: 'Tabla Pág. 3: Dórico/Melódico', exp: 'Cm(Maj7) → Baug (=CmMaj7/B) → Am7(b5) → Cm7/G.', vl: 'Bajo cromático/melódico: 1 → 7 → 6 → 5.' },
          { rel: 11, type: 'aug', beats: 1, tag: 'Baug (7M)', motion: 'Semitono Desc', tech: 'Baug = CmMaj7/B', exp: 'Sustituye la 3ª inversión con el aumentado de la sensible.', vl: 'Baja a 6ª.' },
          { rel: 9, type: 'm7b5', beats: 1, tag: 'Relativo (6ø)', motion: '2M Desc', tech: 'Am7(b5)', exp: 'Semidisminuido en 6ª mayor.', vl: 'Baja a 5ª.' },
          { rel: 0, type: 'm7/5', beats: 1, tag: '2ª Inv (5)', motion: '2M Desc', tech: '2ª Inversión', exp: 'Conduce al descenso 4 → 1.', vl: 'Hacia F7.' }
        ],
        [
          { rel: 5, type: '7', beats: 1, tag: 'IV7', motion: 'Desc 2: Melódico (4 → 1)', tech: 'Descenso 4º → 1º', exp: 'F7 → Ebaug → Dm7 → CmMaj7.', vl: 'Bajo: 4 → b3 → 2 → 1.' },
          { rel: 3, type: 'aug', beats: 1, tag: 'b3 (aug)', motion: '2M Desc', tech: 'bIIIaug (Ebaug)', exp: 'Aumentado característico de la menor melódica.', vl: 'Semitono a 2º.' },
          { rel: 2, type: 'm7', beats: 1, tag: '2º (m7)', motion: 'Semitono Desc', tech: 'IIm7 (Dm7)', exp: 'Prepara la tónica.', vl: 'Baja a 1.' },
          { rel: 0, type: 'mMaj7', beats: 1, tag: 'Fundamental', motion: '2M Desc', tech: 'Retorno mMaj7', exp: 'Cierra el descenso menor melódico.', vl: 'Sonoridad moderna.' }
        ]
      ]
    },
    min7_aeolian: {
      title: 'm7 — Escala Eólica (Desarrollo Completo)',
      baseType: 'm7',
      ascBars: buildMinorAsc4('m7', 2, 'm7b5', false, false),
      descBars: [
        [
          { rel: 0, type: 'm7', beats: 1, tag: 'Fund', motion: 'Desc 1: Eólico', tech: 'Tabla Pág. 3: Eólico (Fund → 2ª)', exp: 'Cm7 → Cm7/Bb → AbMaj7 → Cm7/G. El relativo eólico es bVIMaj7.', vl: 'Bajo: 1 → b7 → b6 → 5.' },
          { rel: 0, type: 'm7/b7', beats: 1, tag: '3ª Inv (b7)', motion: '2M Desc', tech: '3ª Inversión', exp: 'Bajo en b7.', vl: 'Baja a b6.' },
          { rel: 8, type: 'maj7', beats: 1, tag: 'Relativo (b6)', motion: '2M Desc', tech: 'AbMaj7', exp: 'Acorde bVIMaj7 propio del modo eólico.', vl: 'Semitono a 5ª.' },
          { rel: 0, type: 'm7/5', beats: 1, tag: '2ª Inv (5)', motion: 'Semitono Desc', tech: '2ª Inversión', exp: 'Enlaza hacia IVm7.', vl: 'Baja a 4º.' }
        ],
        [
          { rel: 5, type: 'm7', beats: 1, tag: 'IVm7', motion: 'Desc 2: Eólico (4 → 1)', tech: 'Tabla Pág. 3: Eólico (4º → 1º)', exp: 'Fm7 → EbMaj7 → Dm7(b5) → Cm7.', vl: 'Bajo eólico: 4 → b3 → 2 → 1.' },
          { rel: 3, type: 'maj7', beats: 1, tag: 'b3 (Maj7)', motion: '2M Desc', tech: 'EbMaj7', exp: 'Relativo mayor.', vl: 'Semitono a 2º.' },
          { rel: 2, type: 'm7b5', beats: 1, tag: '2º (ø)', motion: 'Semitono Desc', tech: 'Dm7(b5)', exp: 'El 2º grado eólico es semidisminuido.', vl: 'Baja a 1.' },
          { rel: 0, type: 'm7', beats: 1, tag: 'Fundamental', motion: '2M Desc', tech: 'Retorno Im7', exp: 'Cierra el descenso eólico.', vl: 'Reposo menor.' }
        ]
      ]
    },
    min7_harmonic: {
      title: 'm7 — Eólico / Menor Armónico (Desarrollo Completo)',
      baseType: 'm7',
      ascBars: buildMinorAsc4('m7', 2, 'm7b5', false, true),
      descBars: [
        [
          { rel: 0, type: 'mMaj7', beats: 1, tag: 'Fund', motion: 'Desc 1: Armónico', tech: 'Tabla Pág. 3: Eólico/Armónico', exp: 'CmMaj7 → Baug (o Cm7/Bb) → AbMaj7 → Cm7/G.', vl: 'Bajo: 1 → 7 → b6 → 5.' },
          { rel: 11, type: 'aug', beats: 1, tag: 'Baug (7M)', motion: 'Semitono Desc', tech: 'Baug (Sensible)', exp: 'Aumentado sobre la 7ª mayor armónica.', vl: 'Baja 3ª menor a b6.' },
          { rel: 8, type: 'maj7', beats: 1, tag: 'Relativo (b6)', motion: '3m Desc', tech: 'AbMaj7', exp: 'bVIMaj7.', vl: 'Semitono a 5ª.' },
          { rel: 0, type: 'm7/5', beats: 1, tag: '2ª Inv (5)', motion: 'Semitono Desc', tech: '2ª Inversión', exp: 'Hacia Fm7.', vl: 'Baja a 4º.' }
        ],
        [
          { rel: 5, type: 'm7', beats: 1, tag: 'IVm7', motion: 'Desc 2: Armónico (4 → 1)', tech: 'Descenso 4º → 1º', exp: 'Fm7 → Ebaug → Dm7(b5) → CmMaj7.', vl: 'Bajo: 4 → b3 → 2 → 1.' },
          { rel: 3, type: 'aug', beats: 1, tag: 'b3 (aug)', motion: '2M Desc', tech: 'Ebaug', exp: 'Aumentado del 3er grado menor armónico.', vl: 'Semitono a 2º.' },
          { rel: 2, type: 'm7b5', beats: 1, tag: '2º (ø)', motion: 'Semitono Desc', tech: 'Dm7(b5)', exp: 'Semidisminuido del II.', vl: 'Baja a 1.' },
          { rel: 0, type: 'mMaj7', beats: 1, tag: 'Fundamental', motion: '2M Desc', tech: 'Retorno ImMaj7', exp: 'Cierre menor armónico.', vl: 'Color clásico/jazz.' }
        ]
      ]
    },
    m7b5_locrian: {
      title: 'm7(b5) — Escala Locria (Desarrollo Completo)',
      baseType: 'm7b5',
      ascBars: buildMinorAsc4('m7b5', 1, 'maj7', true, false),
      descBars: [
        [
          { rel: 0, type: 'm7b5', beats: 1, tag: 'Fund (ø)', motion: 'Desc 1: Locrio', tech: 'Tabla Pág. 3: Locrio (Fund → 2ª)', exp: 'Cm7(b5) → Cm7(b5)/Bb → Ab7 → Cm7(b5)/Gb.', vl: 'Bajo locrio: 1 → b7 → b6 → b5.' },
          { rel: 0, type: 'm7b5/b7', beats: 1, tag: '3ª Inv (b7)', motion: '2M Desc', tech: '3ª Inversión ø', exp: 'Bajo en b7.', vl: 'Baja a b6.' },
          { rel: 8, type: '7', beats: 1, tag: 'Relativo (b6 7)', motion: '2M Desc', tech: 'Ab7', exp: 'El relativo del semidisminuido es dominante (bVI7).', vl: 'Baja a b5.' },
          { rel: 0, type: 'm7b5/b5', beats: 1, tag: '2ª Inv (b5)', motion: '2M Desc', tech: '2ª Inversión ø (Gb)', exp: 'Tritono en el bajo.', vl: 'Semitono a 4º.' }
        ],
        [
          { rel: 5, type: 'm7', beats: 1, tag: '4º (m7)', motion: 'Desc 2: Locrio (4 → 1)', tech: 'Tabla Pág. 3: Locrio (4º → 1º)', exp: 'Fm7 → Ebm7 → DbMaj7 → Cm7(b5).', vl: 'Bajo locrio: 4 → b3 → b2 → 1.' },
          { rel: 3, type: 'm7', beats: 1, tag: 'b3 (m7)', motion: '2M Desc', tech: 'Ebm7', exp: 'Acorde menor en b3.', vl: 'Baja a b2.' },
          { rel: 1, type: 'maj7', beats: 1, tag: 'b2 (Maj7)', motion: '2M Desc', tech: 'DbMaj7', exp: 'El 2º grado locrio es bIIMaj7.', vl: 'Semitono a 1.' },
          { rel: 0, type: 'm7b5', beats: 1, tag: 'Fundamental', motion: 'Semitono Desc', tech: 'Retorno m7(b5)', exp: 'Completa el desarrollo locrio.', vl: 'Tensión lista para V7.' }
        ]
      ]
    }
  };

  /* =====================================================================
     3. WALKING BASS GUITAR (MOVIMIENTOS DE FUNDAMENTALES — J. M. RÍOS)
  ===================================================================== */
  const LAB_MOVEMENTS = {
    walk_2_sub7: {
      title: '1. Anticipación Sub7 — Ritmo a 2 Tiempos (I - VI - II - V)',
      rhythmBadge: 'Ritmo: 2 Tiempos → Negras',
      motionBadge: 'Anticipación Sub7',
      baseBars: [
        [{ rel: 0, type: 'maj7', beats: 2 }, { rel: 9, type: '7', beats: 2 }],
        [{ rel: 2, type: 'm7', beats: 2 }, { rel: 7, type: '7', beats: 2 }]
      ],
      variants: [
        {
          name: 'Recurso 1 Mayor: F - D7 - Gm7 - C7',
          bars: [
            [
              { rel: 0, type: 'maj7', beats: 1, tag: 'I', motion: 'Anticipación Sub7', tech: 'Walking a 2 Tiempos (Ej. 1)', exp: 'Se anticipa un sustituto tritonal (Sub7) un semitono por encima de cada acorde de llegada.', vl: 'Regla guitarrística: 5ª cuerda X7(9), 6ª cuerda X7(b5).' },
              { rel: 10, type: '9', beats: 1, tag: 'Sub7→VI (5ª)', motion: 'Semitono Desc', tech: 'Eb7(9) en 5ª cuerda', exp: 'Sustituto tritonal anticipando el VI7 (D7).', vl: 'Baja 1 traste a D7.' },
              { rel: 9, type: '7', beats: 1, tag: 'VI7', motion: 'Llegada', tech: 'D7 (VI7)', exp: 'Dominante secundaria hacia el IIm7.', vl: 'Prepara Ab7(b5).' },
              { rel: 3, type: '7b5', beats: 1, tag: 'Sub7→II (6ª)', motion: 'Semitono Desc', tech: 'Ab7(b5) en 6ª cuerda', exp: 'Sustituto tritonal anticipando Gm7.', vl: 'Baja 1 traste a Gm7.' }
            ],
            [
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: 'Llegada', tech: 'Gm7 (IIm7)', exp: 'Llegada cromática desde Ab7(b5).', vl: 'Prepara Db7(9).' },
              { rel: 8, type: '9', beats: 1, tag: 'Sub7→V (5ª)', motion: 'Semitono Desc', tech: 'Db7(9) en 5ª cuerda', exp: 'Sustituto tritonal anticipando el V7 (C7).', vl: 'Baja 1 traste a C7.' },
              { rel: 7, type: '7', beats: 1, tag: 'V7', motion: 'Llegada', tech: 'C7 (V7)', exp: 'Dominante principal.', vl: 'Prepara Gb7(b5).' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7→I (6ª)', motion: 'Semitono Desc', tech: 'Gb7(b5) en 6ª cuerda', exp: 'Sustituto tritonal resolviendo cromáticamente a la tónica.', vl: 'Baja 1 traste a F.' }
            ]
          ]
        },
        {
          name: 'Variante Menor (Im7 - VIø - IIø - V7alt)',
          baseBars: [
            [{ rel: 0, type: 'm7', beats: 2 }, { rel: 9, type: 'm7b5', beats: 2 }],
            [{ rel: 2, type: 'm7b5', beats: 2 }, { rel: 7, type: '7alt', beats: 2 }]
          ],
          bars: [
            [
              { rel: 0, type: 'm7', beats: 1, tag: 'Im7', motion: 'Anticipación Sub7', tech: 'Turnaround Menor con Sub7', exp: 'Misma regla de anticipación tritonal aplicada a un turnaround en modo menor.', vl: 'Alternancia cómoda 6ª y 5ª cuerda.' },
              { rel: 10, type: '9', beats: 1, tag: 'Sub7→VIø', motion: 'Semitono Desc', tech: 'Sub7 en 5ª cuerda', exp: 'Resuelve por semitono hacia el VIø.', vl: 'Semitono descendente.' },
              { rel: 9, type: 'm7b5', beats: 1, tag: 'VIø', motion: 'Llegada', tech: 'Semidisminuido VI', exp: 'Paso hacia el IIø.', vl: 'Prepara Sub7.' },
              { rel: 3, type: '7b5', beats: 1, tag: 'Sub7→IIø', motion: 'Semitono Desc', tech: 'Sub7 en 6ª cuerda', exp: 'Anticipa cromáticamente el IIø.', vl: 'Baja 1 traste.' }
            ],
            [
              { rel: 2, type: 'm7b5', beats: 1, tag: 'IIø', motion: 'Llegada', tech: 'IIm7(b5)', exp: 'Subdominante menor.', vl: 'Prepara Sub7 del V.' },
              { rel: 8, type: '9', beats: 1, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Sub7 en 5ª cuerda', exp: 'Anticipa el V7(alt).', vl: 'Baja 1 traste.' },
              { rel: 7, type: '7alt', beats: 1, tag: 'V7alt', motion: 'Llegada', tech: 'V7 Alterado', exp: 'Dominante alterado menor.', vl: 'Prepara Sub7 de la tónica.' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7→Im7', motion: 'Semitono Desc', tech: 'Sub7 en 6ª cuerda', exp: 'Resuelve por semitono al Im7.', vl: 'Cierre cromático.' }
            ]
          ]
        }
      ]
    },
    walk_4_asc4: {
      title: '2. Enlace a 4ª Justa Ascendente — 4 Tiempos (Todos los Tipos)',
      rhythmBadge: 'Ritmo: 4 Tiempos (Negras)',
      motionBadge: '↑ 4ª Justa',
      baseBars: [
        [{ rel: 0, type: '7', beats: 4 }],
        [{ rel: 5, type: '7', beats: 4 }]
      ],
      variants: [
        {
          name: 'Dom7 Principal: F7 → Am7(b5) → Cm7(9) → B7(9) | Bb7',
          bars: [
            [
              { rel: 0, type: '7', beats: 1, tag: 'I7', motion: '4ª Justa Asc', tech: 'IIm7 del destino + Sub7 (Ej. 2)', exp: 'Enlaza hacia la 4ª ascendente usando IIIø, luego el IIm7 del grado de llegada (Cm7) y el Sub7 (B7).', vl: 'Bajo: F → A → C → B → Bb.' },
              { rel: 4, type: 'm7b5', beats: 1, tag: 'IIIø', motion: '3M Asc', tech: 'Am7(b5) = F9 sin raíz', exp: 'Sube a la 3ª mayor del acorde de partida.', vl: 'Conduce al IIm7 del destino.' },
              { rel: 7, type: 'm9', beats: 1, tag: 'IIm7 del IV', motion: '3m Asc', tech: 'Cm7(9) en 5ª cuerda', exp: 'IIm7 del tono hacia donde vamos (Bb7).', vl: 'Prepara el descenso cromático.' },
              { rel: 6, type: '9', beats: 1, tag: 'Sub7→IV', motion: 'Semitono Desc', tech: 'B7(9) en 5ª cuerda', exp: 'Sustituto tritonal resolviendo medio tono arriba de Bb7.', vl: 'Baja 1 traste a Bb7.' }
            ],
            [
              { rel: 5, type: '7', beats: 4, tag: 'IV7 (Llegada)', motion: 'Resolución 4ª Asc', tech: 'Acorde de Llegada (Bb7)', exp: 'Resolución limpia del enlace por semitono descendente.', vl: 'Bajo reposa en IV.' }
            ]
          ]
        },
        {
          name: 'Dom7 Var. A (Ascenso): F7 → Gm7 → G#°7 → F7/A | Bb7',
          bars: [
            [
              { rel: 0, type: '7', beats: 1, tag: 'I7', motion: '4ª Justa Asc', tech: 'Desarrollo Interno Ascendente', exp: 'Sube desde la fundamental hasta la 1ª inversión pasando por el II y el #II°7.', vl: 'Bajo cromático ascendente: F → G → G# → A → Bb.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: '2M Asc', tech: 'Acorde Tonal en 2ª (Gm7)', exp: 'Paso diatónico ascendente.', vl: 'Sube medio tono.' },
              { rel: 3, type: 'dim7', beats: 1, tag: '#II°7', motion: 'Semitono Asc', preferSharp: true, tech: 'G#°7 (Blue Note)', exp: 'Disminuido de paso hacia la 3ª mayor.', vl: 'Empuja hacia F7/A.' },
              { rel: 0, type: '7/3', beats: 1, tag: 'I7/3', motion: 'Semitono Asc', tech: '1ª Inversión (F7/A)', exp: 'La 3ª mayor (A) funciona como sensible hacia Bb7.', vl: 'Resuelve 1 traste arriba a Bb7.' }
            ],
            [
              { rel: 5, type: '7', beats: 4, tag: 'IV7 (Llegada)', motion: 'Resolución Semitono', tech: 'Llegada a Bb7', exp: 'A → Bb crea un bajo ascendente continuo de 5 notas.', vl: 'Máxima fluidez.' }
            ]
          ]
        },
        {
          name: 'Dom7 Var. B: F7 → F7/A → Cm7(9) → B7(9) | Bb7',
          bars: [
            [
              { rel: 0, type: '7', beats: 1, tag: 'I7', motion: '4ª Justa Asc', tech: 'Variante con 1ª Inversión', exp: 'Usa F7/A en tiempo 2 antes del II-SubV del acorde destino.', vl: 'Bajo: F → A → C → B → Bb.' },
              { rel: 0, type: '7/3', beats: 1, tag: 'I7/3', motion: '3M Asc', tech: '1ª Inversión (F7/A)', exp: 'Refuerza la armonía de F7 sin añadir la 9ª.', vl: 'Sube a Cm7(9).' },
              { rel: 7, type: 'm9', beats: 1, tag: 'IIm7 del IV', motion: '3m Asc', tech: 'Cm7(9)', exp: 'IIm7 del destino.', vl: 'Baja cromáticamente.' },
              { rel: 6, type: '9', beats: 1, tag: 'Sub7→IV', motion: 'Semitono Desc', tech: 'B7(9)', exp: 'Sustituto tritonal.', vl: 'Resuelve en Bb7.' }
            ],
            [
              { rel: 5, type: '7', beats: 4, tag: 'IV7 (Llegada)', motion: 'Resolución', tech: 'Llegada a Bb7', exp: 'Enlace elegante en 5ª y 6ª cuerda.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Dom7 Var. C: F7 → Gm7 → Cm7(9) → B7(9) | Bb7',
          bars: [
            [
              { rel: 0, type: '7', beats: 1, tag: 'I7', motion: '4ª Justa Asc', tech: 'Variante con IIm7 de paso', exp: 'Combina el paso tonal Gm7 con el II-SubV hacia el IV grado.', vl: 'Bajo: F → G → C → B → Bb.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: '2M Asc', tech: 'Gm7', exp: 'Paso diatónico.', vl: 'Salta a Cm7(9).' },
              { rel: 7, type: 'm9', beats: 1, tag: 'IIm7 del IV', motion: '4J Asc', tech: 'Cm7(9)', exp: 'IIm7 de Bb7.', vl: 'Baja a B7(9).' },
              { rel: 6, type: '9', beats: 1, tag: 'Sub7→IV', motion: 'Semitono Desc', tech: 'B7(9)', exp: 'Sub7 del destino.', vl: 'Resuelve en Bb7.' }
            ],
            [
              { rel: 5, type: '7', beats: 4, tag: 'IV7 (Llegada)', motion: 'Resolución', tech: 'Llegada a Bb7', exp: 'Resolución cromática.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Acorde Mayor (Maj7 → IVMaj7): FMaj7 → Gm7 → G#m6 → FMaj7/A | BbMaj7',
          baseBars: [[{ rel: 0, type: 'maj7', beats: 4 }], [{ rel: 5, type: 'maj7', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: 'maj7', beats: 1, tag: 'IMaj7', motion: '4ª Asc (Mayor)', tech: 'Ascenso Melódico Mayor hacia IVMaj7', exp: 'Sube por grados conjuntos usando #IIm6 (G#m6) hasta la 1ª inversión (FMaj7/A) que actúa como sensible de BbMaj7.', vl: 'Bajo: F → G → G# → A → Bb.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: '2M Asc', tech: 'Tonal 2ª (Gm7)', exp: 'Acorde tonal en 2ª.', vl: 'Hacia paso cromático.' },
              { rel: 3, type: 'm6', beats: 1, tag: '#IIm6', motion: 'Semitono Asc', preferSharp: true, tech: 'Paso Melódico G#m6', exp: 'Acorde m6 cromático con enlace melódico suave en las 4 voces hacia FMaj7/A.', vl: 'Hacia 1ª inv.' },
              { rel: 0, type: 'maj7/3', beats: 1, tag: 'IMaj7/3', motion: 'Semitono Asc', tech: 'FMaj7/A', exp: 'La 3ª en el bajo resuelve por semitono al IVMaj7.', vl: 'Sube 1 traste a BbMaj7.' }
            ],
            [
              { rel: 5, type: 'maj7', beats: 4, tag: 'IVMaj7', motion: 'Resolución 4ª Asc', tech: 'Llegada IVMaj7', exp: 'Resolución diatónica mayor.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Menor Eólico a 4ª (Im7 → IVm7): Fm7 → Gm7(b5) → Fm7/Ab → A°7 | Bbm7',
          baseBars: [[{ rel: 0, type: 'm7', beats: 4 }], [{ rel: 5, type: 'm7', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: 'm7', beats: 1, tag: 'Im7 Eólico', motion: '4ª Asc (Menor)', tech: 'Nota Pág. 2 (Disminuido en Sensible)', exp: 'Cuando el siguiente acorde está a 4ª asc., en el 4º tiempo se reemplaza la repetición del II por el °7 en la sensible del acorde destino (equivale a I7alt).', vl: 'Bajo: F → G → Ab → A → Bb.' },
              { rel: 2, type: 'm7b5', beats: 1, tag: 'IIø', motion: '2M Asc', tech: 'Tonal en 2ª Eólica', exp: 'II semidisminuido del modo eólico.', vl: 'Sube a 1ª inv.' },
              { rel: 0, type: 'm7/b3', beats: 1, tag: 'Im7/b3', motion: 'Semitono Asc', tech: '1ª Inversión', exp: '3ª menor en el bajo.', vl: 'Prepara el disminuido.' },
              { rel: 4, type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'A°7 = F7(b9)', exp: 'Convierte temporalmente el acorde menor en dominante alterado del siguiente.', vl: 'Resuelve por semitono a Bbm7.' }
            ],
            [
              { rel: 5, type: 'm7', beats: 4, tag: 'IVm7', motion: 'Resolución 4ª Asc', tech: 'Llegada a IVm7', exp: 'Enlace clásico de jazz menor (ej. Am7 → Dm7).', vl: 'Reposo menor.' }
            ]
          ]
        },
        {
          name: 'Semidisminuido a 4ª (IIø → V7alt): Fm7(b5) → GbMaj7 → Fm7(b5)/Ab → A°7 | Bb7alt',
          baseBars: [[{ rel: 0, type: 'm7b5', beats: 4 }], [{ rel: 5, type: '7alt', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: 'm7b5', beats: 1, tag: 'IIø', motion: '4ª Asc (ø → V7)', tech: 'Desarrollo Locrio hacia V7', exp: 'Combina el ascenso locrio (bIIMaj7 y 1ª inversión) con el disminuido en la sensible del V7.', vl: 'Bajo: F → Gb → Ab → A → Bb.' },
              { rel: 1, type: 'maj7', beats: 1, tag: 'bIIMaj7', motion: 'Semitono Asc', tech: 'Tonal 2ª Locria', exp: 'Acorde diatónico sobre b2.', vl: 'Sube a 1ª inv.' },
              { rel: 0, type: 'm7b5/b3', beats: 1, tag: 'IIø/b3', motion: '2M Asc', tech: '1ª Inversión ø', exp: '3ª menor en el bajo.', vl: 'Hacia sensible.' },
              { rel: 4, type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'A°7', exp: 'Conduce cromáticamente al V7(alt).', vl: 'Sube 1 traste.' }
            ],
            [
              { rel: 5, type: '7alt', beats: 4, tag: 'V7(alt)', motion: 'Resolución', tech: 'Llegada a Dominante', exp: 'Conexión fluida en IIø - V7alt menor.', vl: 'Tensión lista para tónica.' }
            ]
          ]
        }
      ]
    },
    walk_4_desc4: {
      title: '3. Enlace a 4ª Justa Descendente — 4 Tiempos (Todos los Tipos)',
      rhythmBadge: 'Ritmo: 4 Tiempos (Negras)',
      motionBadge: '↓ 4ª Justa',
      baseBars: [
        [{ rel: 5, type: '7', beats: 4 }],
        [{ rel: 0, type: '7', beats: 4 }]
      ],
      variants: [
        {
          name: 'Dom7 Original (Ej. 3): Bb7(9) → Bb7/Ab → Gm7 → Gb7(b5) | F7',
          bars: [
            [
              { rel: 5, type: '9', beats: 1, tag: 'IV7(9)', motion: '4ª Justa Desc', tech: 'IIm7 del destino + Sub7 (Ej. 3)', exp: 'Baja por la 3ª inversión hacia el IIm7 del grado de llegada (Gm7) y su Sub7 en 6ª cuerda (Gb7b5).', vl: 'Bajo descendente escalar y cromático: Bb → Ab → G → Gb → F.' },
              { rel: 5, type: '7/b7', beats: 1, tag: 'IV7/b7', motion: '2M Desc', tech: '3ª Inversión (Bb7/Ab)', exp: 'Paso descendente hacia Gm7.', vl: 'Semitono abajo.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7 del I', motion: 'Semitono Desc', tech: 'Gm7 (IIm7 del destino)', exp: 'Prepara el sustituto tritonal.', vl: 'Semitono abajo.' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7→I (6ª)', motion: 'Semitono Desc', tech: 'Gb7(b5) en 6ª cuerda', exp: 'Sustituto tritonal del C7 resolviendo a F7.', vl: 'Baja 1 traste a F7.' }
            ],
            [
              { rel: 0, type: '7', beats: 4, tag: 'I7 (Llegada)', motion: 'Resolución 4ª Desc', tech: 'Retorno a I7 (F7)', exp: 'Línea de bajo clásica de Blues (compás 2 → 3 o 6 → 7).', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Acorde Mayor (IVMaj7 → IMaj7): BbMaj7 → BbMaj7/A → Gm7 → Gb7(b5) | FMaj7',
          baseBars: [[{ rel: 5, type: 'maj7', beats: 4 }], [{ rel: 0, type: 'maj7', beats: 4 }]],
          bars: [
            [
              { rel: 5, type: 'maj7', beats: 1, tag: 'IVMaj7', motion: '4ª Desc (Mayor)', tech: 'Descenso Mayor con Sub7', exp: 'Usa la 3ª inversión mayor (BbMaj7/A), luego IIm7 y Sub7(b5) hacia la tónica.', vl: 'Bajo: Bb → A → G → Gb → F.' },
              { rel: 5, type: 'maj7/7', beats: 1, tag: '3ª Inv (7)', motion: 'Semitono Desc', tech: 'BbMaj7/A', exp: 'Séptima mayor en el bajo.', vl: 'Baja a G.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: '2M Desc', tech: 'Gm7', exp: 'Prepara el cierre cromático.', vl: 'Baja a Gb.' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7 (6ª)', motion: 'Semitono Desc', tech: 'Gb7(b5)', exp: 'Sustituto tritonal en 6ª cuerda.', vl: 'Resuelve en FMaj7.' }
            ],
            [
              { rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Resolución', tech: 'Llegada IMaj7', exp: 'Cierre cadencial suave.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Acorde Menor (IVm7 → Im7): Bbm7 → Bbm7/Ab → Gm7(b5) → Gb7(b5) | Fm7',
          baseBars: [[{ rel: 5, type: 'm7', beats: 4 }], [{ rel: 0, type: 'm7', beats: 4 }]],
          bars: [
            [
              { rel: 5, type: 'm7', beats: 1, tag: 'IVm7', motion: '4ª Desc (Menor)', tech: 'Descenso Menor IIø - Sub7', exp: 'En modo menor, el II del destino es semidisminuido (Gm7b5) seguido de Gb7(b5).', vl: 'Bajo: Bb → Ab → G → Gb → F.' },
              { rel: 5, type: 'm7/b7', beats: 1, tag: '3ª Inv (b7)', motion: '2M Desc', tech: 'Bbm7/Ab', exp: 'Paso descendente.', vl: 'Semitono a G.' },
              { rel: 2, type: 'm7b5', beats: 1, tag: 'IIø del Im', motion: 'Semitono Desc', tech: 'Gm7(b5)', exp: 'II semidisminuido del tono de llegada.', vl: 'Semitono a Gb.' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7 (6ª)', motion: 'Semitono Desc', tech: 'Gb7(b5)', exp: 'Resuelve cromáticamente al Im7.', vl: 'Baja 1 traste a Fm7.' }
            ],
            [
              { rel: 0, type: 'm7', beats: 4, tag: 'Im7', motion: 'Resolución', tech: 'Retorno a Im7', exp: 'Muy usado en Blues Menor (Mr. P.C.).', vl: 'Reposo menor.' }
            ]
          ]
        },
        {
          name: 'Semidisminuido (IVø → Iø): Bbm7(b5) → Bbm7(b5)/Ab → Gm7(b5) → Gb7(b5) | Fm7(b5)',
          baseBars: [[{ rel: 5, type: 'm7b5', beats: 4 }], [{ rel: 0, type: 'm7b5', beats: 4 }]],
          bars: [
            [
              { rel: 5, type: 'm7b5', beats: 1, tag: 'IVø', motion: '4ª Desc (ø)', tech: 'Descenso Semidisminuido + Sub7', exp: 'Aplica el mismo movimiento de 4ª descendente a acordes m7(b5): 3ª inversión → IIø → Sub7.', vl: 'Bajo: Bb → Ab → G → Gb → F.' },
              { rel: 5, type: 'm7b5/b7', beats: 1, tag: '3ª Inv ø', motion: '2M Desc', tech: 'Bbm7(b5)/Ab', exp: 'Séptima menor en el bajo.', vl: 'Semitono a G.' },
              { rel: 2, type: 'm7b5', beats: 1, tag: 'IIø', motion: 'Semitono Desc', tech: 'Gm7(b5)', exp: 'Paso diatónico hacia el Sub7.', vl: 'Semitono a Gb.' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7 (6ª)', motion: 'Semitono Desc', tech: 'Gb7(b5)', exp: 'Resuelve cromáticamente al Iø.', vl: 'Baja 1 traste a Fm7(b5).' }
            ],
            [
              { rel: 0, type: 'm7b5', beats: 4, tag: 'Iø', motion: 'Resolución', tech: 'Llegada a Iø', exp: 'Enlace completo para semidisminuidos a 4ª descendente.', vl: 'Reposo.' }
            ]
          ]
        }
      ]
    },
    walk_4_asc5: {
      title: '4. Enlace a 5ª Justa Ascendente — 4 Tiempos (Todos los Tipos)',
      rhythmBadge: 'Ritmo: 4 Tiempos (Negras)',
      motionBadge: '↑ 5ª Justa',
      baseBars: [
        [{ rel: 0, type: 'maj7', beats: 4 }],
        [{ rel: 7, type: '7', beats: 4 }]
      ],
      variants: [
        {
          name: 'Maj7 Original (Ej. 4): FMaj7 → Am7 → BbMaj7 → B°7 | C7',
          bars: [
            [
              { rel: 0, type: 'maj7', beats: 1, tag: 'IMaj7', motion: '5ª Justa Asc', tech: 'IIIm7 → IVMaj7 → #IV°7 (Ej. 4)', exp: 'Sube por grados diatónicos (IIIm7 y IVMaj7) y cierra con el disminuido cromático #IV°7 hacia el V7.', vl: 'Bajo ascendente: F → A → Bb → B → C.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'IIIm7', motion: '3M Asc', tech: 'Am7 (IIIm7)', exp: 'Tercer grado diatónico.', vl: 'Semitono a IV.' },
              { rel: 5, type: 'maj7', beats: 1, tag: 'IVMaj7', motion: 'Semitono Asc', tech: 'BbMaj7 (IVMaj7)', exp: 'Cuarto grado subdominante.', vl: 'Semitono a #IV°7.' },
              { rel: 6, type: 'dim7', beats: 1, tag: '#IV°7', motion: 'Semitono Asc', preferSharp: false, tech: 'B°7 (Sensible del V)', exp: 'Disminuido de paso cromático hacia el V7.', vl: 'Sube 1 traste a C7.' }
            ],
            [
              { rel: 7, type: '7', beats: 4, tag: 'V7 (Llegada)', motion: 'Resolución 5ª Asc', tech: 'Llegada a C7', exp: 'Enlace clásico de standards en compases hacia el V grado.', vl: 'Tensión dominante.' }
            ]
          ]
        },
        {
          name: 'Dom7 a 5ª Asc (I7 → V7): F7 → Am7(b5) → Bb7 → B°7 | C7',
          baseBars: [[{ rel: 0, type: '7', beats: 4 }], [{ rel: 7, type: '7', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: '7', beats: 1, tag: 'I7', motion: '5ª Asc (Dom)', tech: 'IIIø → IV7 → #IV°7', exp: 'Versión Blues/Mixolidia del Ej. 4: utiliza Am7(b5), Bb7 y B°7 hacia C7.', vl: 'Bajo: F → A → Bb → B → C.' },
              { rel: 4, type: 'm7b5', beats: 1, tag: 'IIIø', motion: '3M Asc', tech: 'Am7(b5)', exp: '3er grado mixolidio.', vl: 'Sube a Bb7.' },
              { rel: 5, type: '7', beats: 1, tag: 'IV7', motion: 'Semitono Asc', tech: 'Bb7', exp: 'Acorde blues de 4º grado.', vl: 'Sube a B°7.' },
              { rel: 6, type: 'dim7', beats: 1, tag: '#IV°7', motion: 'Semitono Asc', tech: 'B°7', exp: 'Sensible disminuida del V7.', vl: 'Resuelve en C7.' }
            ],
            [
              { rel: 7, type: '7', beats: 4, tag: 'V7', motion: 'Resolución', tech: 'Llegada V7', exp: 'Muy eficaz en la vuelta al V grado.', vl: 'Dominante.' }
            ]
          ]
        },
        {
          name: 'Menor a 5ª Asc (Im7 → V7): Fm7 → AbMaj7 → Bbm7 → B°7 | C7alt',
          baseBars: [[{ rel: 0, type: 'm7', beats: 4 }], [{ rel: 7, type: '7alt', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: 'm7', beats: 1, tag: 'Im7', motion: '5ª Asc (Menor)', tech: 'bIIIMaj7 → IVm7 → #IV°7', exp: 'Adaptación menor del Ej. 4: sube por bIII, IVm7 y el disminuido cromático hacia el V7(alt).', vl: 'Bajo: F → Ab → Bb → B → C.' },
              { rel: 3, type: 'maj7', beats: 1, tag: 'bIIIMaj7', motion: '3m Asc', tech: 'AbMaj7', exp: 'Relativo mayor.', vl: 'Sube a Bbm7.' },
              { rel: 5, type: 'm7', beats: 1, tag: 'IVm7', motion: '2M Asc', tech: 'Bbm7', exp: 'Subdominante menor.', vl: 'Sube a B°7.' },
              { rel: 6, type: 'dim7', beats: 1, tag: '#IV°7', motion: 'Semitono Asc', tech: 'B°7', exp: 'Aproximación cromática al V7.', vl: 'Sube 1 traste.' }
            ],
            [
              { rel: 7, type: '7alt', beats: 4, tag: 'V7(alt)', motion: 'Resolución', tech: 'Llegada a V7alt', exp: 'Prepara el retorno a tónica menor.', vl: 'Máxima tensión.' }
            ]
          ]
        },
        {
          name: 'Semidisminuido a 5ª Asc (Iø → V7alt): Fm7(b5) → Abm7 → Bbm7 → B°7 | C7alt',
          baseBars: [[{ rel: 0, type: 'm7b5', beats: 4 }], [{ rel: 7, type: '7alt', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: 'm7b5', beats: 1, tag: 'Iø', motion: '5ª Asc (ø)', tech: 'bIIIm7 → IVm7 → #IV°7', exp: 'Movimiento a 5ª justa ascendente aplicado sobre acorde semidisminuido (escala Locria).', vl: 'Bajo: F → Ab → Bb → B → C.' },
              { rel: 3, type: 'm7', beats: 1, tag: 'bIIIm7', motion: '3m Asc', tech: 'Abm7 (3er grado Locrio)', exp: 'Tercer grado menor del modo Locrio.', vl: 'Sube a Bbm7.' },
              { rel: 5, type: 'm7', beats: 1, tag: 'IVm7', motion: '2M Asc', tech: 'Bbm7 (4º grado Locrio)', exp: 'Prepara el disminuido cromático.', vl: 'Sube a B°7.' },
              { rel: 6, type: 'dim7', beats: 1, tag: '#IV°7', motion: 'Semitono Asc', tech: 'B°7', exp: 'Sensible disminuida hacia C7alt.', vl: 'Sube 1 traste a C.' }
            ],
            [
              { rel: 7, type: '7alt', beats: 4, tag: 'V7(alt)', motion: 'Resolución', tech: 'Llegada V7alt', exp: 'Conduce directamente al dominante alterado.', vl: 'Resolución.' }
            ]
          ]
        }
      ]
    },
    walk_4_desc5: {
      title: '5. Enlace a 5ª Justa Descendente — 4 Tiempos (Todos los Tipos)',
      rhythmBadge: 'Ritmo: 4 Tiempos (Negras)',
      motionBadge: '↓ 5ª Justa',
      baseBars: [
        [{ rel: 7, type: '7', beats: 4 }],
        [{ rel: 0, type: 'maj7', beats: 4 }]
      ],
      variants: [
        {
          name: 'Principal (Ej. 5): C7 → C7/Bb → Am7 → C7/G | FMaj7',
          bars: [
            [
              { rel: 7, type: '7', beats: 1, tag: 'V7', motion: '5ª Justa Desc', tech: 'Descenso V7 (Fund → 2ª Inv)', exp: 'Sigue exactamente la tabla descendente: Fundamental → 3ª Inversión → Relativo → 2ª Inversión → Resolución.', vl: 'Bajo escalar: C → Bb → A → G → F.' },
              { rel: 7, type: '7/b7', beats: 1, tag: 'V7/b7', motion: '2M Desc', tech: '3ª Inversión (C7/Bb)', exp: 'Séptima menor en el bajo.', vl: 'Semitono a A.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'IIIm7 (Rel)', motion: 'Semitono Desc', tech: 'Am7', exp: 'Relativo menor del V7.', vl: 'Baja a G.' },
              { rel: 7, type: '7/5', beats: 1, tag: 'V7/5', motion: '2M Desc', tech: '2ª Inversión (C7/G)', exp: 'Resuelve por tono a la tónica.', vl: 'Baja a F.' }
            ],
            [
              { rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Resolución 5ª Desc', tech: 'Llegada a FMaj7', exp: 'Cadencia V → I con conducción de bajo impecable.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Var. A (Disminuidos): C7 → Bb°7 → Am7 → G°7 | FMaj7',
          bars: [
            [
              { rel: 7, type: '7', beats: 1, tag: 'V7', motion: '5ª Desc (Var. A)', tech: 'Inversiones sustituidas por °7', exp: 'Reemplaza C7/Bb y C7/G por disminuidos simétricos (Bb°7 y G°7) para dar tensión b9.', vl: 'Bajo: C → Bb → A → G → F.' },
              { rel: 5, type: 'dim7', beats: 1, tag: 'Bb°7', motion: '2M Desc', tech: 'Disminuido en b7', exp: 'Equivale a C7(b9)/Bb.', vl: 'Semitono a A.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'Am7', motion: 'Semitono Desc', tech: 'Am7', exp: 'Paso diatónico.', vl: 'Baja a G°7.' },
              { rel: 2, type: 'dim7', beats: 1, tag: 'G°7', motion: '2M Desc', tech: 'Disminuido en 5ª', exp: 'Equivale a C7(b9)/G.', vl: 'Resuelve en FMaj7.' }
            ],
            [
              { rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Resolución', tech: 'Llegada a FMaj7', exp: 'Sonoridad bebop / chord melody.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Var. B (con Sub7): C7 → C7/Bb → Gm7 → Gb7(b5) | FMaj7',
          bars: [
            [
              { rel: 7, type: '7', beats: 1, tag: 'V7', motion: '5ª Desc (Var. B)', tech: 'Inversión + IIm7 + Sub7', exp: 'Inserta Gm7 y el sustituto tritonal Gb7(b5) en el último tiempo para resolver por semitono.', vl: 'Bajo: C → Bb → G → Gb → F.' },
              { rel: 7, type: '7/b7', beats: 1, tag: 'V7/b7', motion: '2M Desc', tech: 'C7/Bb', exp: '3ª inversión.', vl: 'Salta a Gm7.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: '3m Desc', tech: 'Gm7', exp: 'Retoma el IIm7 antes del Sub7.', vl: 'Semitono a Gb.' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7 (6ª)', motion: 'Semitono Desc', tech: 'Gb7(b5) en 6ª', exp: 'Resolución cromática directa a FMaj7.', vl: 'Baja 1 traste.' }
            ],
            [
              { rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Resolución Cromática', tech: 'Llegada a FMaj7', exp: 'Máxima fuerza cadencial.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Var. C (con FMaj7/A): C7 → C7/Bb → FMaj7/A → C7/G | FMaj7',
          bars: [
            [
              { rel: 7, type: '7', beats: 1, tag: 'V7', motion: '5ª Desc (Var. C)', tech: 'Anticipación de Tónica en 1ª Inv', exp: 'Reemplaza el relativo Am7 por FMaj7/A (mismo bajo en A, mayor claridad tonal).', vl: 'Bajo: C → Bb → A → G → F.' },
              { rel: 7, type: '7/b7', beats: 1, tag: 'V7/b7', motion: '2M Desc', tech: 'C7/Bb', exp: '3ª inversión.', vl: 'Semitono a A.' },
              { rel: 0, type: 'maj7/3', beats: 1, tag: 'IMaj7/3', motion: 'Semitono Desc', tech: 'FMaj7/A', exp: 'Tónica en 1ª inversión como acorde de paso.', vl: 'Baja a G.' },
              { rel: 7, type: '7/5', beats: 1, tag: 'V7/5', motion: '2M Desc', tech: 'C7/G', exp: '2ª inversión del dominante.', vl: 'Resuelve en FMaj7.' }
            ],
            [
              { rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Resolución', tech: 'Llegada a FMaj7', exp: 'Sonoridad muy cálida en baladas y bossa.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Cadencia Menor (V7alt → Im7): C7alt → Bb°7 → Abaug → Gb7(b5) | Fm7',
          baseBars: [[{ rel: 7, type: '7alt', beats: 4 }], [{ rel: 0, type: 'm7', beats: 4 }]],
          bars: [
            [
              { rel: 7, type: '7alt', beats: 1, tag: 'V7alt', motion: '5ª Desc (Menor)', tech: 'Mixolidio b2 b6 + Sub7 hacia Im7', exp: 'Usa el descenso del dominante Mixolidio b2 b6 rematado por el Sub7 hacia la tónica menor.', vl: 'Bajo: C → Bb → Ab → Gb → F.' },
              { rel: 5, type: 'dim7', beats: 1, tag: 'Bb°7', motion: '2M Desc', tech: 'Bb°7', exp: '3ª inversión disminuida.', vl: 'Baja a Ab.' },
              { rel: 3, type: 'aug', beats: 1, tag: 'Abaug', motion: '2M Desc', tech: 'Abaug', exp: 'Relativo aumentado del Mixolidio b2 b6.', vl: 'Baja a Gb.' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7 (6ª)', motion: '2M Desc', tech: 'Gb7(b5)', exp: 'Resuelve por semitono al Im7.', vl: 'Baja 1 traste a Fm7.' }
            ],
            [
              { rel: 0, type: 'm7', beats: 4, tag: 'Im7', motion: 'Resolución Menor', tech: 'Llegada a Fm7', exp: 'Enlace avanzado para Jazz Menor.', vl: 'Reposo menor.' }
            ]
          ]
        },
        {
          name: 'Acorde Mayor a 5ª Desc (VMaj7 → IMaj7): CMaj7 → CMaj7/B → Am7 → CMaj7/G | FMaj7',
          baseBars: [[{ rel: 7, type: 'maj7', beats: 4 }], [{ rel: 0, type: 'maj7', beats: 4 }]],
          bars: [
            [
              { rel: 7, type: 'maj7', beats: 1, tag: 'VMaj7', motion: '5ª Desc (Mayor)', tech: 'Descenso Jónico hacia 5ª Desc.', exp: 'Aplica el desarrollo descendente (Fund → 3ª Inv → Relativo → 2ª Inv) a un acorde Maj7 que resuelve por 5ª descendente.', vl: 'Bajo escalar: C → B → A → G → F.' },
              { rel: 7, type: 'maj7/7', beats: 1, tag: '3ª Inv (7)', motion: 'Semitono Desc', tech: 'CMaj7/B', exp: 'Séptima mayor en el bajo.', vl: 'Baja a A.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'Relativo', motion: '2M Desc', tech: 'Am7', exp: 'Relativo menor del acorde mayor.', vl: 'Baja a G.' },
              { rel: 7, type: 'maj7/5', beats: 1, tag: '2ª Inv (5)', motion: '2M Desc', tech: 'CMaj7/G', exp: 'Resuelve por tono en FMaj7.', vl: 'Baja a F.' }
            ],
            [
              { rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Resolución', tech: 'Llegada a FMaj7', exp: 'Enlace lírico y melódico entre acordes mayores.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Acorde Menor Dórico a 5ª Desc (Vm7 → Im7): Cm7 → Cm7/Bb → Am7(b5) → Cm7/G | Fm7',
          baseBars: [[{ rel: 7, type: 'm7', beats: 4 }], [{ rel: 0, type: 'm7', beats: 4 }]],
          bars: [
            [
              { rel: 7, type: 'm7', beats: 1, tag: 'Vm7', motion: '5ª Desc (Menor)', tech: 'Descenso Dórico hacia 5ª Desc.', exp: 'Aplica el desarrollo descendente Dórico (Fund → 3ª Inv → VIø → 2ª Inv) para enlazar acordes menores a 5ª descendente.', vl: 'Bajo: C → Bb → A → G → F.' },
              { rel: 7, type: 'm7/b7', beats: 1, tag: '3ª Inv (b7)', motion: '2M Desc', tech: 'Cm7/Bb', exp: 'Séptima menor en el bajo.', vl: 'Semitono a A.' },
              { rel: 4, type: 'm7b5', beats: 1, tag: 'Relativo (6ø)', motion: 'Semitono Desc', tech: 'Am7(b5)', exp: 'Relativo dórico característico.', vl: 'Baja a G.' },
              { rel: 7, type: 'm7/5', beats: 1, tag: '2ª Inv (5)', motion: '2M Desc', tech: 'Cm7/G', exp: 'Resuelve por tono en Fm7.', vl: 'Baja a F.' }
            ],
            [
              { rel: 0, type: 'm7', beats: 4, tag: 'Im7', motion: 'Resolución Menor', tech: 'Llegada a Fm7', exp: 'Conducción modal fluida para menores a 5ª desc.', vl: 'Reposo menor.' }
            ]
          ]
        },
        {
          name: 'Semidisminuido a 5ª Desc (Vø → Im7): Cm7(b5) → Cm7(b5)/Bb → Ab7 → Cm7(b5)/Gb | Fm7',
          baseBars: [[{ rel: 7, type: 'm7b5', beats: 4 }], [{ rel: 0, type: 'm7', beats: 4 }]],
          bars: [
            [
              { rel: 7, type: 'm7b5', beats: 1, tag: 'Vø', motion: '5ª Desc (ø)', tech: 'Descenso Locrio hacia 5ª Desc.', exp: 'Aplica la tabla descendente Locria (Fund → 3ª Inv → bVI7 → 2ª Inv b5) resolviendo por semitono al acorde de llegada.', vl: 'Bajo: C → Bb → Ab → Gb → F.' },
              { rel: 7, type: 'm7b5/b7', beats: 1, tag: '3ª Inv ø', motion: '2M Desc', tech: 'Cm7(b5)/Bb', exp: 'Séptima menor en el bajo.', vl: 'Baja a Ab.' },
              { rel: 3, type: '7', beats: 1, tag: 'Relativo (b6 7)', motion: '2M Desc', tech: 'Ab7', exp: 'Relativo dominante del modo Locrio.', vl: 'Baja a Gb.' },
              { rel: 7, type: 'm7b5/b5', beats: 1, tag: '2ª Inv (b5)', motion: '2M Desc', tech: 'Cm7(b5)/Gb', exp: 'La b5 (Gb) resuelve por semitono en Fm7.', vl: 'Baja 1 traste a F.' }
            ],
            [
              { rel: 0, type: 'm7', beats: 4, tag: 'Im7', motion: 'Resolución', tech: 'Llegada a Fm7', exp: 'Resolución cromática impecable desde un semidisminuido.', vl: 'Reposo menor.' }
            ]
          ]
        }
      ]
    },
    walk_2bars_scale: {
      title: '6. Escalas Armonizadas — 2 o Más Compases (Todos los Modos)',
      rhythmBadge: 'Ritmo: 2 Compases (8 Tiempos)',
      motionBadge: 'Escala Armonizada',
      baseBars: [
        [{ rel: 0, type: 'maj7', beats: 4 }],
        [{ rel: 0, type: 'maj7', beats: 4 }]
      ],
      variants: [
        {
          name: 'Escala Jónica Armonizada (IMaj7 → VIIm7b5 → IMaj7)',
          bars: [
            [
              { rel: 0, type: 'maj7', beats: 1, tag: 'IMaj7', motion: 'Escala Jónica (1-4)', tech: 'Walking 2 Compases (PDF Pág. 2)', exp: 'Para crear walking en 2 o más compases estáticos, se recorre la escala armonizada completa del modo.', vl: 'Bajo ascendente: 1 → 2 → 3 → 4.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: '2M Asc', tech: 'Grado II', exp: 'Acorde diatónico.', vl: 'Sube a III.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'IIIm7', motion: '2M Asc', tech: 'Grado III', exp: 'Acorde diatónico.', vl: 'Semitono a IV.' },
              { rel: 5, type: 'maj7', beats: 1, tag: 'IVMaj7', motion: 'Semitono Asc', tech: 'Grado IV', exp: 'Mitad de la escala.', vl: 'Sube a V.' }
            ],
            [
              { rel: 7, type: '7', beats: 1, tag: 'V7', motion: 'Escala Jónica (5-8)', tech: 'Grado V', exp: 'Segunda mitad de la escala armonizada.', vl: 'Bajo: 5 → 6 → 7 → 8.' },
              { rel: 9, type: 'm7', beats: 1, tag: 'VIm7', motion: '2M Asc', tech: 'Grado VI', exp: 'Relativo menor.', vl: 'Sube a VII.' },
              { rel: 11, type: 'm7b5', beats: 1, tag: 'VIIø', motion: '2M Asc', tech: 'Grado VII', exp: 'Sensible semidisminuida.', vl: 'Semitono a octava.' },
              { rel: 0, type: 'maj7', beats: 1, tag: 'IMaj7 (8ª)', motion: 'Semitono Asc', tech: 'Octava Completada', exp: 'Cierra los 2 compases en tónica.', vl: 'Resolución.' }
            ]
          ]
        },
        {
          name: 'Escala Mixolidia Armonizada (I7 → bVIIMaj7 → I7)',
          baseBars: [[{ rel: 0, type: '7', beats: 4 }], [{ rel: 0, type: '7', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: '7', beats: 1, tag: 'I7', motion: 'Mixolidio (1-4)', tech: 'Escala Mixolidia 2 Compases', exp: 'Armonización de 2 compases sobre un acorde dominante estático.', vl: 'Bajo: 1 → 2 → 3 → 4.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: '2M Asc', tech: 'II menor', exp: 'Grado II.', vl: 'Sube a IIIø.' },
              { rel: 4, type: 'm7b5', beats: 1, tag: 'IIIø', motion: '2M Asc', tech: 'III semidisminuido', exp: 'Contiene la b7 del modo.', vl: 'Semitono a IV.' },
              { rel: 5, type: 'maj7', beats: 1, tag: 'IVMaj7', motion: 'Semitono Asc', tech: 'IVMaj7', exp: 'Mitad de la octava.', vl: 'Sube a Vm7.' }
            ],
            [
              { rel: 7, type: 'm7', beats: 1, tag: 'Vm7', motion: 'Mixolidio (5-8)', tech: 'V menor', exp: 'El 5º grado mixolidio es menor 7.', vl: 'Bajo: 5 → 6 → b7 → 8.' },
              { rel: 9, type: 'm7', beats: 1, tag: 'VIm7', motion: '2M Asc', tech: 'VI menor', exp: 'Grado VI.', vl: 'Semitono a bVII.' },
              { rel: 10, type: 'maj7', beats: 1, tag: 'bVIIMaj7', motion: 'Semitono Asc', tech: 'bVIIMaj7', exp: 'Cadencia modal mixolidia.', vl: 'Sube 1 tono.' },
              { rel: 0, type: '7', beats: 1, tag: 'I7 (8ª)', motion: '2M Asc', tech: 'Octava I7', exp: 'Cierra los 2 compases dominantes.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Escala Dórica Armonizada (Im7 → bVIIMaj7 → Im7)',
          baseBars: [[{ rel: 0, type: 'm7', beats: 4 }], [{ rel: 0, type: 'm7', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: 'm7', beats: 1, tag: 'Im7', motion: 'Dórico (1-4)', tech: 'Escala Dórica 2 Compases', exp: 'Ideal para vamps modales (ej. So What / Impressions).', vl: 'Bajo: 1 → 2 → b3 → 4.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: '2M Asc', tech: 'IIm7', exp: 'Dos menores consecutivos.', vl: 'Semitono a bIII.' },
              { rel: 3, type: 'maj7', beats: 1, tag: 'bIIIMaj7', motion: 'Semitono Asc', tech: 'bIIIMaj7', exp: 'Relativo mayor.', vl: 'Sube a IV7.' },
              { rel: 5, type: '7', beats: 1, tag: 'IV7', motion: '2M Asc', tech: 'IV7 Dórico', exp: 'Sexta mayor característica.', vl: 'Sube a Vm7.' }
            ],
            [
              { rel: 7, type: 'm7', beats: 1, tag: 'Vm7', motion: 'Dórico (5-8)', tech: 'Vm7', exp: '5º grado menor.', vl: 'Bajo: 5 → 6 → b7 → 8.' },
              { rel: 9, type: 'm7b5', beats: 1, tag: 'VIø', motion: '2M Asc', tech: 'VI semidisminuido', exp: 'Color dórico puro.', vl: 'Semitono a bVII.' },
              { rel: 10, type: 'maj7', beats: 1, tag: 'bVIIMaj7', motion: 'Semitono Asc', tech: 'bVIIMaj7', exp: 'Prepara el retorno a Im7.', vl: 'Sube 1 tono.' },
              { rel: 0, type: 'm7', beats: 1, tag: 'Im7 (8ª)', motion: '2M Asc', tech: 'Octava Im7', exp: 'Cierre modal.', vl: 'Reposo.' }
            ]
          ]
        },
        {
          name: 'Escala Eólica Armonizada (Im7 → bVII7 → Im7)',
          baseBars: [[{ rel: 0, type: 'm7', beats: 4 }], [{ rel: 0, type: 'm7', beats: 4 }]],
          bars: [
            [
              { rel: 0, type: 'm7', beats: 1, tag: 'Im7', motion: 'Eólico (1-4)', tech: 'Escala Eólica 2 Compases', exp: 'Recorre toda la escala menor natural armonizada.', vl: 'Bajo: 1 → 2 → b3 → 4.' },
              { rel: 2, type: 'm7b5', beats: 1, tag: 'IIø', motion: '2M Asc', tech: 'II semidisminuido', exp: '2º grado eólico.', vl: 'Semitono a bIII.' },
              { rel: 3, type: 'maj7', beats: 1, tag: 'bIIIMaj7', motion: 'Semitono Asc', tech: 'bIIIMaj7', exp: 'Relativo mayor.', vl: 'Sube a IVm7.' },
              { rel: 5, type: 'm7', beats: 1, tag: 'IVm7', motion: '2M Asc', tech: 'IVm7', exp: 'Subdominante menor.', vl: 'Sube a Vm7.' }
            ],
            [
              { rel: 7, type: 'm7', beats: 1, tag: 'Vm7', motion: 'Eólico (5-8)', tech: 'Vm7', exp: '5º grado menor natural.', vl: 'Bajo: 5 → b6 → b7 → 8.' },
              { rel: 8, type: 'maj7', beats: 1, tag: 'bVIMaj7', motion: 'Semitono Asc', tech: 'bVIMaj7', exp: '6ª menor característica.', vl: 'Sube a bVII7.' },
              { rel: 10, type: '7', beats: 1, tag: 'bVII7', motion: '2M Asc', tech: 'bVII7', exp: 'Backdoor dominant hacia Im7.', vl: 'Sube 1 tono.' },
              { rel: 0, type: 'm7', beats: 1, tag: 'Im7 (8ª)', motion: '2M Asc', tech: 'Octava Im7', exp: 'Cierre eólico.', vl: 'Reposo.' }
            ]
          ]
        }
      ]
    }
  };

  LAB_MOVEMENTS.iivi_lab_major = {
      title: 'II - V - I Mayor — Círculo de 4ªs (12 Tonalidades · 48 Compases)',
      rhythmBadge: '48 Compases · 12 Tonos en Círculo de 4ªs',
      motionBadge: 'II - V - I Mayor (Todos los Tonos)',
      circleOf4ths12: true,
      isMinorCircle: false,
      baseBars: [
        [{ rel: 2, type: 'm7', beats: 4, tag: 'IIm7' }],
        [{ rel: 7, type: '7', beats: 4, tag: 'V7' }],
        [{ rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7' }],
        [{ rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7' }]
      ],
      variants: [
        {
          name: '0. Base II-V-I (48 Compases · Círculo de 4ªs)',
          bars: [
            [{ rel: 2, type: 'm7', beats: 4, tag: 'IIm7', motion: '4ª Asc', tech: 'IIm7 → V7', exp: 'Acorde subdominante II en posición fundamental hacia el V7.', vl: 'Movimiento de fundamentales por 4ª justa ascendente.' }],
            [{ rel: 7, type: '7', beats: 4, tag: 'V7', motion: '4ª Asc', tech: 'V7 → IMaj7', exp: 'Dominante principal que resuelve en la tónica IMaj7.', vl: 'La 7ª baja a la 3ª y la 3ª sube a la fundamental.' }],
            [{ rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Reposo (1/2)', tech: 'Tónica IMaj7 (Compás 1 de 2)', exp: 'Primer compás de resolución en la tónica mayor.', vl: 'Estabilidad tonal.' }],
            [{ rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Enlace 4ª', tech: 'Tónica IMaj7 (Compás 2 de 2)', exp: 'Prepara la modulación por círculo de 4ªs hacia la siguiente tonalidad.', vl: 'Conecta hacia el nuevo IIm7 una 4ª arriba.' }]
          ]
        },
        {
          name: '1. Inversiones y Notas Guía',
          bars: [
            [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: '4ª Asc', tech: 'IIm7 → IIm7/b3', exp: 'Conduce el bajo hacia el V7 usando la 1ª inversión del II.', vl: '2 → 4 → 5.' }, { rel: 2, type: 'm7/b3', beats: 2, tag: 'IIm7/b3', motion: '2M Asc', tech: '1ª Inversión II', exp: 'Sube por tono a la fundamental del V7.', vl: 'Notas guía suaves.' }],
            [{ rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7 → V7/b7', exp: 'Desciende por la 3ª inversión hacia la 1ª inversión de la tónica.', vl: '5 → 4 → 3.' }, { rel: 7, type: '7/b7', beats: 2, tag: 'V7/b7', motion: 'Semitono Desc', tech: '3ª Inversión V7', exp: 'La b7 resuelve por semitono en la 3ª de IMaj7.', vl: '4 → 3.' }],
            [{ rel: 0, type: 'maj7/3', beats: 2, tag: 'IMaj7/3', motion: 'Resolución', tech: 'IMaj7/3 → IMaj7', exp: 'Recibe la resolución del V7/b7 y asienta en fundamental.', vl: '3 → 1.' }, { rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Reposo', tech: 'Tónica', exp: 'Estabilidad tonal.', vl: 'Reposo.' }],
            [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Turnaround', tech: 'IMaj7 → VI7', exp: 'Introduce la dominante secundaria para volver al IIm7.', vl: '1 → 6 → 2.' }, { rel: 9, type: '7', beats: 2, tag: 'VI7', motion: '4ª Asc', tech: 'VI7 (V/II)', exp: 'Enlaza de nuevo al compás 1.', vl: 'Ciclo de 4ªs.' }]
          ]
        },
        {
          name: '2. Dórico a 4ª (°7 Sensible) + Descenso Mixolidio + Jónico',
          bars: [
            [
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: 'Dórico a 4ª', tech: 'Desarrollo Dórico hacia V7', exp: 'Sube diatónicamente y coloca el °7 en la sensible del V7.', vl: '2 → 3 → 4 → #4 → 5.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'II de II', motion: '2M Asc', tech: 'Tonal en 2ª', exp: 'Paso diatónico.', vl: 'Sube a 1ª inv.' },
              { rel: 2, type: 'm7/b3', beats: 1, tag: '1ª Inv II', motion: 'Semitono Asc', tech: 'IIm7/b3', exp: 'Prepara el disminuido.', vl: 'Sube a #4°7.' },
              { rel: 6, type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', preferSharp: true, tech: '°7 en Sensible de V', exp: 'Resuelve 1 traste arriba en V7.', vl: '#4 → 5.' }
            ],
            [
              { rel: 7, type: '7', beats: 1, tag: 'V7', motion: 'Mixolidio Desc', tech: 'Descenso Mixolidio (Fund→2ª)', exp: 'V7 → V7/b7 → IIIm7 → V7/5 → IMaj7.', vl: '5 → 4 → 3 → 2 → 1.' },
              { rel: 7, type: '7/b7', beats: 1, tag: '3ª Inv V7', motion: '2M Desc', tech: 'V7/b7', exp: '3ª inversión.', vl: 'Baja a 3.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'Relativo', motion: 'Semitono Desc', tech: 'IIIm7', exp: 'Relativo del V7.', vl: 'Baja a 2.' },
              { rel: 7, type: '7/5', beats: 1, tag: '2ª Inv V7', motion: '2M Desc', tech: 'V7/5', exp: 'Resuelve por tono en IMaj7.', vl: '2 → 1.' }
            ],
            CHORD_TYPE_CATALOG.maj7_ionian.ascBars[0],
            CHORD_TYPE_CATALOG.maj7_ionian.descBars[0]
          ]
        },
        {
          name: '3. Enlaces con Sub7 (6ª X7b5 / 5ª X7(9))',
          bars: [
            [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'Sub7→V', tech: 'IIm7(9) → bVI7(b5)', exp: 'Anticipa el V7 con su sustituto tritonal en 6ª cuerda.', vl: '2 → b6 → 5.' }, { rel: 8, type: '7b5', beats: 2, tag: 'Sub7→V (6ª)', motion: 'Semitono Desc', tech: 'Sub7 en 6ª', exp: 'Baja 1 traste a V7.', vl: 'b6 → 5.' }],
            [{ rel: 7, type: '13', beats: 2, tag: 'V13', motion: 'Sub7→I', tech: 'V13 → bII7(9)', exp: 'Sustitución tritonal del V7 en 5ª cuerda.', vl: '5 → b2 → 1.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I (5ª)', motion: 'Semitono Desc', tech: 'Sub7 en 5ª', exp: 'Baja 1 traste a IMaj9.', vl: 'b2 → 1.' }],
            [{ rel: 0, type: 'maj9', beats: 4, tag: 'IMaj9', motion: 'Reposo', tech: 'Poliacorde IMaj9', exp: 'Resolución cromática con 9ª.', vl: 'Estabilidad.' }],
            [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Sub7→II', tech: 'IMaj7 → bIII7(9)', exp: 'Anticipa el IIm7 del compás 1 por semitono.', vl: 'b3 → 2.' }, { rel: 3, type: '9', beats: 2, tag: 'Sub7→II (5ª)', motion: 'Semitono Desc', tech: 'Sub7 del II', exp: 'Vuelve al compás 1.', vl: 'b3 → 2.' }]
          ]
        },
        {
          name: '4. Con Disminuidos de Paso (°7) en II, V y I',
          bars: [
            [
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: 'Ascenso °7', tech: 'Dórico + Sensible °7', exp: 'Camino cromático ascendente hacia V7.', vl: '2 → 3 → 4 → #4 → 5.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'IIIm7', motion: '2M Asc', tech: 'Paso tonal', exp: 'Sube a 4.', vl: '3 → 4.' },
              { rel: 2, type: 'm7/b3', beats: 1, tag: 'IIm7/b3', motion: 'Semitono Asc', tech: '1ª Inv', exp: 'Sube a #4°7.', vl: '4 → #4.' },
              { rel: 6, type: 'dim7', beats: 1, tag: '#IV°7', motion: 'Semitono Asc', preferSharp: true, tech: 'Disminuido Sensible', exp: 'Resuelve en V7.', vl: '#4 → 5.' }
            ],
            [
              { rel: 7, type: '7', beats: 1, tag: 'V7', motion: 'Descenso °7', tech: 'V7 con Inversiones °7', exp: 'Sustituye V7/b7 y V7/5 por disminuidos simétricos.', vl: '5 → 4 → 3 → 2 → 1.' },
              { rel: 5, type: 'dim7', beats: 1, tag: 'IV°7', motion: '2M Desc', tech: '°7 en b7 de V', exp: 'Equivale a V7(b9)/b7.', vl: '4 → 3.' },
              { rel: 4, type: 'm7', beats: 1, tag: 'IIIm7', motion: 'Semitono Desc', tech: 'Relativo', exp: 'Baja a 2.', vl: '3 → 2.' },
              { rel: 2, type: 'dim7', beats: 1, tag: 'II°7', motion: '2M Desc', tech: '°7 en 5ª de V', exp: 'Equivale a V7(b9)/5.', vl: '2 → 1.' }
            ],
            CHORD_TYPE_CATALOG.maj7_ionian.descBars[0],
            [
              { rel: 0, type: 'maj7/3', beats: 1, tag: 'I/3', motion: 'Turnaround °7', tech: 'Cromático hacia II', exp: 'Baja cromáticamente desde la 3ª hacia el IIm7.', vl: '3 → b3 → 2 → b3 → 2.' },
              { rel: 3, type: 'dim7', beats: 1, tag: 'bIII°7', motion: 'Semitono Desc', tech: 'Disminuido de paso', exp: 'Baja a IIm7.', vl: 'b3 → 2.' },
              { rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: 'Semitono Desc', tech: 'Anticipación II', exp: 'Prepara Sub7.', vl: 'Hacia bIII7.' },
              { rel: 3, type: '9', beats: 1, tag: 'Sub7→II', motion: 'Semitono Asc', tech: 'Sub7 del II', exp: 'Resuelve al compás 1.', vl: 'b3 → 2.' }
            ]
          ]
        },
        {
          name: '5. Mixolidio #4 en V7 + Escala Lidia en IMaj7',
          bars: [
            CHORD_TYPE_CATALOG.min7_dorian.ascBars[0].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_overtone.descBars[1].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.maj7_lydian.descBars[0],
            CHORD_TYPE_CATALOG.maj7_lydian.descBars[1]
          ]
        },
        {
          name: '6. Mixolidio b2 b6 en V7alt + Poliacordes (m9 · 13 · Maj9)',
          bars: [
            [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'Poliacorde 9ª', tech: 'IIm7(9) → #IV°7', exp: 'Sonoridad moderna con 9ª y enlace disminuido al V7alt.', vl: '2 → #4 → 5.' }, { rel: 6, type: 'dim7', beats: 2, tag: 'Sensible °7', motion: 'Semitono Asc', preferSharp: true, tech: '°7 Sensible', exp: 'Empuja hacia V7alt.', vl: '#4 → 5.' }],
            CHORD_TYPE_CATALOG.dom7_phrygian.descBars[0].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            [{ rel: 0, type: 'maj9', beats: 2, tag: 'IMaj9', motion: 'Poliacorde 9ª', tech: 'IMaj9 → IMaj7/7', exp: 'Resolución rica con 9ª en soprano.', vl: '1 → 7.' }, { rel: 0, type: 'maj7/7', beats: 2, tag: '3ª Inv I', motion: 'Semitono Desc', tech: 'IMaj7/7', exp: 'Conduce al VI7alt.', vl: '7 → 6.' }],
            [{ rel: 9, type: '7alt', beats: 2, tag: 'VI7alt', motion: 'Mixolidio b2 b6', tech: 'VI7alt → Sub7', exp: 'Dominante alterado hacia el IIm7.', vl: '6 → b3 → 2.' }, { rel: 3, type: '7b5', beats: 2, tag: 'Sub7→II', motion: 'Semitono Desc', tech: 'Sub7 en 6ª', exp: 'Resuelve en IIm7.', vl: 'b3 → 2.' }]
          ]
        },
        {
          name: '7. 2 Compases en I: Escala Jónica Armonizada Completa',
          bars: [
            [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'II-SubV', tech: 'IIm9 → Sub7', exp: 'Enlace rápido al V7.', vl: '2 → b6 → 5.' }, { rel: 8, type: '7b5', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Sub7 en 6ª', exp: 'Baja a V7.', vl: 'b6 → 5.' }],
            [{ rel: 7, type: '13', beats: 2, tag: 'V13', motion: 'V-SubV', tech: 'V13 → Sub7', exp: 'Prepara los 2 compases de IMaj7.', vl: '5 → b2 → 1.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Sub7 en 5ª', exp: 'Resuelve en IMaj7.', vl: 'b2 → 1.' }],
            LAB_MOVEMENTS.walk_2bars_scale.variants[0].bars[0],
            LAB_MOVEMENTS.walk_2bars_scale.variants[0].bars[1]
          ]
        },
        {
          name: '8. Conducción desde 1ª Inversión (1ª → 2ª Inv)',
          bars: [
            CHORD_TYPE_CATALOG.min7_dorian.ascBars[1].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_mixo.ascBars[1].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.maj7_ionian.ascBars[1],
            CHORD_TYPE_CATALOG.maj7_ionian.ascBars[2]
          ]
        },
        {
          name: '9. Conducción desde 2ª Inversión (2ª → 3ª / 4º→1º)',
          bars: [
            CHORD_TYPE_CATALOG.min7_dorian.ascBars[2].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_mixo.ascBars[2].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.maj7_ionian.descBars[1],
            CHORD_TYPE_CATALOG.maj7_ionian.descBars[0]
          ]
        },
        {
          name: '10. Conducción desde 3ª Inversión (3ª Inv → Fundamental)',
          bars: [
            CHORD_TYPE_CATALOG.min7_dorian.ascBars[3].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_mixo.ascBars[3].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.maj7_ionian.ascBars[3],
            CHORD_TYPE_CATALOG.maj7_ionian.ascBars[0]
          ]
        }
      ]
    };

  LAB_MOVEMENTS.iivi_lab_minor = {
      title: 'II - V - I Menor — Círculo de 4ªs (12 Tonalidades · 48 Compases)',
      rhythmBadge: '48 Compases · 12 Tonos en Círculo de 4ªs',
      motionBadge: 'II - V - I Menor (Todos los Tonos)',
      circleOf4ths12: true,
      isMinorCircle: true,
      baseBars: [
        [{ rel: 2, type: 'm7b5', beats: 4, tag: 'IIø' }],
        [{ rel: 7, type: '7alt', beats: 4, tag: 'V7alt' }],
        [{ rel: 0, type: 'm7', beats: 4, tag: 'Im7' }],
        [{ rel: 0, type: 'm7', beats: 4, tag: 'Im7' }]
      ],
      variants: [
        {
          name: '0. Base II-V-I Menor (48 Compases · Círculo de 4ªs)',
          bars: [
            [{ rel: 2, type: 'm7b5', beats: 4, tag: 'IIø', motion: '4ª Asc', tech: 'IIø → V7alt', exp: 'Acorde semidisminuido IIø hacia el dominante alterado V7alt.', vl: 'Movimiento de fundamentales por 4ª justa ascendente.' }],
            [{ rel: 7, type: '7alt', beats: 4, tag: 'V7alt', motion: '4ª Asc', tech: 'V7alt → Im7', exp: 'Dominante alterado (Mixolidio b2 b6) resolviendo en Im7.', vl: 'Resolución tensa hacia la tónica menor.' }],
            [{ rel: 0, type: 'm7', beats: 4, tag: 'Im7', motion: 'Reposo (1/2)', tech: 'Tónica Im7 (Compás 1 de 2)', exp: 'Primer compás de resolución en la tónica menor.', vl: 'Estabilidad menor.' }],
            [{ rel: 0, type: 'm7', beats: 4, tag: 'Im7', motion: 'Enlace 4ª', tech: 'Tónica Im7 (Compás 2 de 2)', exp: 'Prepara la modulación por círculo de 4ªs hacia la siguiente tonalidad menor.', vl: 'Conecta hacia el siguiente IIø.' }]
          ]
        },
        {
          name: '1. Inversiones y Notas Guía Menor',
          bars: [
            [{ rel: 2, type: 'm7b5', beats: 2, tag: 'IIø', motion: '4ª Asc', tech: 'IIø → IIø/b3', exp: 'Sube por la 1ª inversión del semidisminuido hacia V7alt.', vl: '2 → 4 → 5.' }, { rel: 2, type: 'm7b5/b3', beats: 2, tag: 'IIø/b3', motion: '2M Asc', tech: '1ª Inv ø', exp: 'Enlaza a V7alt.', vl: '4 → 5.' }],
            [{ rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: '5ª Desc', tech: 'V7alt → Sensible °7', exp: 'Sustituye por el disminuido en la 3ª mayor del dominante.', vl: '5 → 7 → 1.' }, { rel: 11, type: 'dim7', beats: 2, tag: 'Sensible °7', motion: 'Semitono Asc', tech: '°7 = V7(b9)', exp: 'Resuelve por semitono en Im.', vl: '7 → 1.' }],
            [{ rel: 0, type: 'mMaj7', beats: 2, tag: 'ImMaj7', motion: 'Cliché Menor', tech: 'ImMaj7 → Im7', exp: 'Línea cromática interior 7M → b7.', vl: '7 → b7.' }, { rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'Reposo', tech: 'Im7', exp: 'Estabilidad menor.', vl: 'Reposo.' }],
            [{ rel: 0, type: 'm7/b7', beats: 2, tag: 'Im7/b7', motion: 'Vuelta', tech: 'Im7/b7 → VIø', exp: 'Prepara el retorno al IIø.', vl: 'b7 → 6 → 2.' }, { rel: 9, type: 'm7b5', beats: 2, tag: 'VIø', motion: '4ª Asc', tech: 'VIø Dórico', exp: 'Vuelve al compás 1.', vl: '6 → 2.' }]
          ]
        },
        {
          name: '2. Locrio a 4ª + Mixolidio b2 b6 en V7alt + Eólico Descendente',
          bars: [
            [
              { rel: 2, type: 'm7b5', beats: 1, tag: 'IIø', motion: 'Locrio a 4ª', tech: 'Desarrollo Locrio hacia V7alt', exp: 'IIø → bIIMaj7 → IIø/b3 → °7 sensible de V.', vl: '2 → b3 → 4 → #4 → 5.' },
              { rel: 3, type: 'maj7', beats: 1, tag: 'bII de II', motion: 'Semitono Asc', tech: 'Tonal 2ª Locria', exp: 'Grado b2 del modo locrio.', vl: 'Sube a 4.' },
              { rel: 2, type: 'm7b5/b3', beats: 1, tag: '1ª Inv ø', motion: '2M Asc', tech: 'IIø/b3', exp: 'Prepara el disminuido.', vl: 'Sube a #4.' },
              { rel: 6, type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', preferSharp: true, tech: '°7 Sensible de V', exp: 'Resuelve 1 traste arriba en V7alt.', vl: '#4 → 5.' }
            ],
            [
              { rel: 7, type: '7alt', beats: 1, tag: 'V7alt', motion: 'Mixolidio b2 b6', tech: 'Descenso Mixolidio b2 b6 + Sub7', exp: 'V7alt → b7°7 → b6aug → Sub7(b5) → Im7.', vl: '5 → 4 → b3 → b2 → 1.' },
              { rel: 5, type: 'dim7', beats: 1, tag: 'b7 °7', motion: '2M Desc', tech: '°7 en b7', exp: 'Tabla Mixolidio b2 b6.', vl: '4 → b3.' },
              { rel: 3, type: 'aug', beats: 1, tag: 'b6 aug', motion: '2M Desc', tech: 'Relativo Aumentado', exp: 'Color característico b6.', vl: 'b3 → b2.' },
              { rel: 1, type: '7b5', beats: 1, tag: 'Sub7→I', motion: '2M Desc', tech: 'Sub7 en 6ª', exp: 'Resuelve 1 traste abajo en Im7.', vl: 'b2 → 1.' }
            ],
            CHORD_TYPE_CATALOG.min7_aeolian.descBars[0],
            CHORD_TYPE_CATALOG.min7_aeolian.descBars[1]
          ]
        },
        {
          name: '3. Enlaces Menor con Sub7 (6ª X7b5 / 5ª X7(9))',
          bars: [
            [{ rel: 2, type: 'm7b5', beats: 2, tag: 'IIø', motion: 'Sub7→V', tech: 'IIø → bVI7(b5)', exp: 'Anticipa V7alt por semitono superior.', vl: '2 → b6 → 5.' }, { rel: 8, type: '7b5', beats: 2, tag: 'Sub7→V (6ª)', motion: 'Semitono Desc', tech: 'Sub7 en 6ª', exp: 'Baja 1 traste a V7alt.', vl: 'b6 → 5.' }],
            [{ rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: 'Sub7→I', tech: 'V7alt → bII7(9)', exp: 'Sustitución tritonal hacia la tónica menor.', vl: '5 → b2 → 1.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I (5ª)', motion: 'Semitono Desc', tech: 'Sub7 en 5ª', exp: 'Resuelve en Im9.', vl: 'b2 → 1.' }],
            [{ rel: 0, type: 'm9', beats: 4, tag: 'Im9', motion: 'Reposo', tech: 'Poliacorde Im7(9)', exp: 'Resolución menor moderna.', vl: 'Estabilidad.' }],
            [{ rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'Sub7→IIø', tech: 'Im7 → bIII7(9)', exp: 'Anticipa el IIø del compás 1.', vl: 'b3 → 2.' }, { rel: 3, type: '9', beats: 2, tag: 'Sub7→IIø', motion: 'Semitono Desc', tech: 'Sub7 del IIø', exp: 'Baja 1 traste al compás 1.', vl: 'b3 → 2.' }]
          ]
        },
        {
          name: '4. Menor Melódico en Im (ImMaj7 → VIIaug → VIø → Im7/5)',
          bars: [
            CHORD_TYPE_CATALOG.m7b5_locrian.ascBars[0].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_phrygian.descBars[0].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.min7_melodic.descBars[0],
            CHORD_TYPE_CATALOG.min7_melodic.descBars[1]
          ]
        },
        {
          name: '5. Menor Armónico en Im (ImMaj7 → VIIaug → bVIMaj7 → Im7/5)',
          bars: [
            CHORD_TYPE_CATALOG.m7b5_locrian.descBars[0].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_phrygian.descBars[1].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.min7_harmonic.descBars[0],
            CHORD_TYPE_CATALOG.min7_harmonic.descBars[1]
          ]
        },
        {
          name: '6. 2 Compases en Im: Escala Dórica Armonizada Completa',
          bars: [
            [{ rel: 2, type: 'm7b5', beats: 2, tag: 'IIø', motion: 'IIø-SubV', tech: 'IIø → Sub7', exp: 'Enlace al V7alt.', vl: '2 → b6 → 5.' }, { rel: 8, type: '7b5', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Sub7 en 6ª', exp: 'Baja a V7alt.', vl: 'b6 → 5.' }],
            [{ rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: 'V-SubV', tech: 'V7alt → Sub7', exp: 'Prepara los 2 compases dóricos.', vl: '5 → b2 → 1.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Sub7 en 5ª', exp: 'Resuelve en Im7.', vl: 'b2 → 1.' }],
            LAB_MOVEMENTS.walk_2bars_scale.variants[2].bars[0],
            LAB_MOVEMENTS.walk_2bars_scale.variants[2].bars[1]
          ]
        },
        {
          name: '7. 2 Compases en Im: Escala Eólica Armonizada Completa',
          bars: [
            [{ rel: 2, type: 'm7b5', beats: 2, tag: 'IIø', motion: 'IIø-SubV', tech: 'IIø → Sub7', exp: 'Enlace al V7alt.', vl: '2 → b6 → 5.' }, { rel: 8, type: '7b5', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Sub7 en 6ª', exp: 'Baja a V7alt.', vl: 'b6 → 5.' }],
            [{ rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: 'V-SubV', tech: 'V7alt → Sub7', exp: 'Prepara los 2 compases eólicos.', vl: '5 → b2 → 1.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Sub7 en 5ª', exp: 'Resuelve en Im7.', vl: 'b2 → 1.' }],
            LAB_MOVEMENTS.walk_2bars_scale.variants[3].bars[0],
            LAB_MOVEMENTS.walk_2bars_scale.variants[3].bars[1]
          ]
        },
        {
          name: '8. Conducción Menor desde 1ª Inversión (1ª → 2ª Inv)',
          bars: [
            CHORD_TYPE_CATALOG.m7b5_locrian.ascBars[1].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_phrygian.ascBars[1].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.min7_dorian.ascBars[1],
            CHORD_TYPE_CATALOG.min7_dorian.ascBars[2]
          ]
        },
        {
          name: '9. Conducción Menor desde 2ª Inversión (2ª → 3ª / 4º→1º)',
          bars: [
            CHORD_TYPE_CATALOG.m7b5_locrian.ascBars[2].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_phrygian.ascBars[2].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.min7_aeolian.descBars[1],
            CHORD_TYPE_CATALOG.min7_aeolian.descBars[0]
          ]
        },
        {
          name: '10. Conducción Menor desde 3ª Inversión (3ª Inv → Fundamental)',
          bars: [
            CHORD_TYPE_CATALOG.m7b5_locrian.ascBars[3].map(s => ({ ...s, rel: mod12(s.rel + 2) })),
            CHORD_TYPE_CATALOG.dom7_phrygian.ascBars[3].map(s => ({ ...s, rel: mod12(s.rel + 7) })),
            CHORD_TYPE_CATALOG.min7_dorian.ascBars[3],
            CHORD_TYPE_CATALOG.min7_dorian.ascBars[0]
          ]
        }
      ]
    };

  /* =====================================================================
     4. ESTÁNDARES DE JAZZ AGRUPADOS POR ESTILOS (4 NIVELES CADA UNO)
  ===================================================================== */
  function simpleBar(rel, type, tag, motion = 'Estático', tech = 'Nivel 0: Básico', exp = 'Acorde en posición fundamental sin desarrollo armónico.', vl = 'Posición fundamental.') {
    return [{ rel, type, beats: 4, tag, motion, tech, exp, vl }];
  }

  const PROGRESSIONS = {
    blues: {
      name: 'Blues de 12 Compases (Old Blues / Now\'s the Time)',
      styleGroup: 'Swing & Blues',
      defaultKey: 5,
      defaultStyle: 'swing',
      defaultBpm: 112,
      levels: {
        0: [
          simpleBar(0, '7', 'I7', '4ª Asc'),
          simpleBar(5, '7', 'IV7', '4ª Desc'),
          simpleBar(0, '7', 'I7', 'Reposo'),
          simpleBar(0, '7', 'I7', '4ª Asc'),
          simpleBar(5, '7', 'IV7', 'Reposo'),
          simpleBar(5, '7', 'IV7', '4ª Desc'),
          simpleBar(0, '7', 'I7', 'Reposo'),
          simpleBar(0, '7', 'I7', '5ª Asc'),
          simpleBar(2, 'm7', 'IIm7', '4ª Asc'),
          simpleBar(7, '7', 'V7', '5ª Desc'),
          simpleBar(0, '7', 'I7', '5ª Asc'),
          simpleBar(7, '7', 'V7', '5ª Desc')
        ],
        1: [
          [{ rel: 0, type: '7', beats: 2, tag: 'I7', motion: 'Inversión', tech: 'Nivel 1: Fund → 1ª Inv', exp: 'Conduce hacia el IV7 usando la 3ª mayor en el bajo.', vl: '1 → 3 → 4.' }, { rel: 0, type: '7/3', beats: 2, tag: 'I7/3', motion: 'Semitono Asc', tech: '1ª Inversión', exp: 'Sensible al IV grado.', vl: 'Sube 1 traste.' }],
          [{ rel: 5, type: '7', beats: 2, tag: 'IV7', motion: 'Inversión', tech: 'Fund → 3ª Inv', exp: 'Baja por la b7 en el bajo.', vl: '4 → b3.' }, { rel: 5, type: '7/b7', beats: 2, tag: 'IV7/b7', motion: 'Descenso', tech: '3ª Inversión', exp: 'Conduce hacia la tónica.', vl: 'Movimiento fluido.' }],
          [{ rel: 0, type: '7', beats: 2, tag: 'I7', motion: 'Notas Guía', tech: 'I7 → I7/5', exp: 'Alterna fundamental y 2ª inversión.', vl: '1 → 5.' }, { rel: 0, type: '7/5', beats: 2, tag: 'I7/5', motion: 'Estable', tech: '2ª Inversión', exp: 'Mantiene notas guía.', vl: 'Conducción cerrada.' }],
          [{ rel: 0, type: '7', beats: 2, tag: 'I7', motion: '4ª Asc', tech: 'I7 → I7/3', exp: 'Prepara el compás 5.', vl: '1 → 3 → 4.' }, { rel: 0, type: '7/3', beats: 2, tag: 'I7/3', motion: 'Semitono Asc', tech: '1ª Inversión', exp: 'Sube a IV7.', vl: '1 traste arriba.' }],
          [{ rel: 5, type: '7', beats: 2, tag: 'IV7', motion: 'Inversión', tech: 'IV7 → IV7/3', exp: 'Asciende hacia la 3ª de IV7.', vl: '4 → 6.' }, { rel: 5, type: '7/3', beats: 2, tag: 'IV7/3', motion: 'Ascenso', tech: '1ª Inversión', exp: 'Mantiene color blues.', vl: 'CAGED G.' }],
          [{ rel: 5, type: '7', beats: 2, tag: 'IV7', motion: 'Cromático', tech: 'IV7 → #IV°7', exp: 'Enlace clásico de blues hacia I7/5.', vl: '4 → #4 → 5.' }, { rel: 6, type: 'dim7', beats: 2, tag: '#IV°7', motion: 'Semitono Asc', tech: 'Disminuido de paso', exp: 'Empuja hacia la 2ª inversión de tónica.', vl: '1 traste arriba.' }],
          [{ rel: 0, type: '7/5', beats: 2, tag: 'I7/5', motion: 'Inversión', tech: 'Tónica en 2ª Inv', exp: 'Recibe el #IV°7 por semitono.', vl: '5 → 1.' }, { rel: 0, type: '7', beats: 2, tag: 'I7', motion: 'Reposo', tech: 'Fundamental', exp: 'Regresa a fundamental.', vl: 'Estabilidad.' }],
          [{ rel: 0, type: '7', beats: 2, tag: 'I7', motion: 'VI7 Sec', tech: 'I7 → VI7/3', exp: 'Introduce la dominante secundaria hacia el IIm7.', vl: 'Prepara II.' }, { rel: 9, type: '7', beats: 2, tag: 'VI7', motion: '4ª Asc', tech: 'Dominante de II', exp: 'Resuelve al IIm7.', vl: 'Ciclo de 4ªs.' }],
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: 'Inversión', tech: 'IIm7 → IIm7/b3', exp: 'Enlaza hacia el V7.', vl: '2 → 4.' }, { rel: 2, type: 'm7/b3', beats: 2, tag: 'IIm7/b3', motion: 'Ascenso', tech: '1ª Inversión', exp: 'Conduce al V7.', vl: 'Notas guía comunes.' }],
          [{ rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7 → V7/b7', exp: 'Desciende por la 3ª inversión.', vl: '5 → 4.' }, { rel: 7, type: '7/b7', beats: 2, tag: 'V7/b7', motion: 'Descenso', tech: '3ª Inversión', exp: 'Prepara tónica.', vl: 'Hacia I7.' }],
          [{ rel: 0, type: '7', beats: 2, tag: 'I7', motion: 'Turnaround', tech: 'I7 → VI7', exp: 'Turnaround estándar de 2 tiempos.', vl: 'I - VI.' }, { rel: 9, type: '7', beats: 2, tag: 'VI7', motion: '4ª Asc', tech: 'VI7', exp: 'Hacia IIm7.', vl: 'VI → II.' }],
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: 'Turnaround', tech: 'IIm7 → V7', exp: 'Cierra la forma de 12 compases.', vl: 'II - V.' }, { rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7', exp: 'Vuelve al compás 1.', vl: 'V → I.' }]
        ],
        2: [
          LAB_MOVEMENTS.walk_4_asc4.variants[0].bars[0],
          LAB_MOVEMENTS.walk_4_desc4.variants[0].bars[0],
          [{ rel: 0, type: '7', beats: 4, tag: 'I7', motion: 'Reposo', tech: 'Tónica estable', exp: 'Respira tras 2 compases de walking denso.', vl: 'Forma E.' }],
          [{ rel: 7, type: 'm9', beats: 2, tag: 'Vm7(9)', motion: 'II-V al IV', tech: 'II-V Secundario al IV', exp: 'Convierte el compás 4 en un II-V hacia el compás 5.', vl: 'Cm7(9) → F7 → Bb7.' }, { rel: 0, type: '7', beats: 2, tag: 'I7', motion: '4ª Asc', tech: 'V7 del IV', exp: 'Resuelve en IV7.', vl: 'Ciclo de 4ªs.' }],
          [{ rel: 5, type: '7', beats: 4, tag: 'IV7', motion: 'Subdominante', tech: 'IV7 en compás 5', exp: 'Estabilidad en el IV grado.', vl: 'Forma A/E.' }],
          [{ rel: 6, type: 'dim7', beats: 4, tag: '#IV°7', motion: 'Semitono Asc', tech: 'Disminuido de paso', exp: 'Sustituye el 2º compás de IV7 para crear línea cromática.', vl: 'Bb → B → C.' }],
          [{ rel: 0, type: '7', beats: 2, tag: 'I7', motion: 'SubV al VI', tech: 'I7 → bIII7(SubV)', exp: 'Anticipa el VI7 con su sustituto tritonal.', vl: 'F → Ab → G/D.' }, { rel: 3, type: '7b5', beats: 2, tag: 'bIII7(b5)', motion: 'Semitono Desc', tech: 'SubV de VI7', exp: 'Resuelve en D7 (o G).', vl: '6ª cuerda X7b5.' }],
          [{ rel: 9, type: '7', beats: 2, tag: 'VI7', motion: 'SubV al II', tech: 'VI7 → bVI7(SubV)', exp: 'Enlaza al IIm7 por sustitución tritonal.', vl: 'D → Ab → G.' }, { rel: 3, type: '7b5', beats: 2, tag: 'Sub7→II', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: 'Resuelve 1 traste abajo al IIm7.', vl: '6ª cuerda.' }],
          [{ rel: 2, type: 'm7', beats: 4, tag: 'IIm7', motion: 'Cadencia II-V', tech: 'IIm7', exp: 'Prepara el SubV7 del I.', vl: 'Gm7.' }],
          [{ rel: 1, type: '7b5', beats: 4, tag: 'Sub7 (bII7)', motion: 'Semitono Desc', tech: 'Sustitución Tritonal de V7', exp: 'Reemplaza C7 por Gb7(b5) en 6ª cuerda.', vl: 'G → Gb → F.' }],
          LAB_MOVEMENTS.walk_2_sub7.variants[0].bars[0],
          LAB_MOVEMENTS.walk_2_sub7.variants[0].bars[1]
        ],
        3: [
          LAB_MOVEMENTS.walk_4_asc4.variants[1].bars[0],
          LAB_MOVEMENTS.walk_4_desc4.variants[0].bars[0],
          [{ rel: 0, type: '13', beats: 2, tag: 'I13', motion: 'Poliacorde 13ª', tech: 'Nivel 3: Poliacorde 13ª', exp: 'Añade la 13ª en soprano sobre la tónica.', vl: 'Tensión melódica.' }, { rel: 0, type: '7/3', beats: 2, tag: 'I7/3', motion: 'Ascenso', tech: '1ª Inversión', exp: 'Prepara el II-SubV hacia IV7.', vl: 'Bajo en 3ª.' }],
          [{ rel: 7, type: 'm9', beats: 2, tag: 'IIm7 del IV', motion: 'II-SubV al IV', tech: 'Cm7(9) → B7(9)', exp: 'Cadencia cromática hacia el compás 5.', vl: 'C → B → Bb.' }, { rel: 6, type: '9', beats: 2, tag: 'Sub7→IV', motion: 'Semitono Desc', tech: 'B7(9) en 5ª', exp: 'Sustituto tritonal.', vl: '1 traste abajo.' }],
          [{ rel: 5, type: '13', beats: 2, tag: 'IV13', motion: 'Poliacorde 13ª', tech: 'Poliacorde sobre IV', exp: 'Sonoridad rica con 13ª.', vl: 'Conduce a #IV°7.' }, { rel: 5, type: '9', beats: 2, tag: 'IV7(9)', motion: 'Extensión 9ª', tech: 'Poliacorde 9ª', exp: 'Baja la soprano 13 → 9.', vl: 'Voz aguda melódica.' }],
          [{ rel: 6, type: 'dim7', beats: 2, tag: '#IV°7', motion: 'Simétrico', tech: 'Disminuido Simétrico', exp: 'Sube por 3ªs menores simétricas.', vl: 'B°7 → D°7.' }, { rel: 9, type: 'dim7', beats: 2, tag: 'VI°7', motion: '3m Asc', tech: 'Inversión Simétrica', exp: 'Mismo acorde 3 trastes arriba.', vl: 'Aumenta tensión.' }],
          [{ rel: 0, type: '13', beats: 2, tag: 'I13', motion: 'Poliacorde', tech: 'I13 → #I°7', exp: 'Enlace disminuido hacia el II/VI.', vl: 'F → F# → G.' }, { rel: 1, type: 'dim7', beats: 2, tag: '#I°7', motion: 'Semitono Asc', preferSharp: true, tech: 'F#°7 = D7b9', exp: 'Dominante secundaria disminuida.', vl: 'Hacia D7alt.' }],
          [{ rel: 9, type: '7alt', beats: 2, tag: 'VI7alt', motion: 'Alterado', tech: 'VI7(alt) → Sub7', exp: 'Dominante alterado hacia IIm7.', vl: 'Color alterado.' }, { rel: 3, type: '7b5', beats: 2, tag: 'Sub7→II', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: 'Sustituto tritonal en 6ª.', vl: 'Ab → G.' }],
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'Poliacorde 9ª', tech: 'Gm7(9) → Gm7/F', exp: 'Extensión de 9ª + descenso de bajo.', vl: 'G → F.' }, { rel: 2, type: 'm7/b7', beats: 2, tag: 'IIm7/b7', motion: 'Descenso', tech: '3ª Inversión', exp: 'Prepara el V7 alterado.', vl: 'Hacia C7alt.' }],
          LAB_MOVEMENTS.walk_4_desc5.variants[1].bars[0],
          LAB_MOVEMENTS.walk_2_sub7.variants[0].bars[0],
          LAB_MOVEMENTS.walk_2_sub7.variants[0].bars[1]
        ]
      }
    },
    autumn: {
      name: 'Autumn Leaves — Sección A (Swing)',
      styleGroup: 'Swing & Blues',
      defaultKey: 10, // Bb Major / G minor
      defaultStyle: 'swing',
      defaultBpm: 120,
      levels: {
        0: [
          simpleBar(2, 'm7', 'IIm7', '4ª Asc'),
          simpleBar(7, '7', 'V7', '4ª Asc'),
          simpleBar(0, 'maj7', 'IMaj7', '4ª Asc'),
          simpleBar(5, 'maj7', 'IVMaj7', '4ª Asc'),
          simpleBar(11, 'm7b5', 'VIIø', '4ª Asc'),
          simpleBar(4, '7alt', 'III7alt', '4ª Asc'),
          simpleBar(9, 'm7', 'VIm7', 'Reposo'),
          simpleBar(9, 'm7', 'VIm7', 'Ciclo')
        ],
        1: [
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: '4ª Asc', tech: 'Nivel 1: Notas Guía', exp: 'Cm7 → Cm7/Eb hacia F7.', vl: 'C → Eb → F.' }, { rel: 2, type: 'm7/b3', beats: 2, tag: 'IIm7/b3', motion: 'Ascenso', tech: '1ª Inversión', exp: 'Acorta el salto al V7.', vl: 'Conducción cercana.' }],
          [{ rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'F7 → F7/Eb', exp: 'Baja por la 3ª inversión hacia BbMaj7/D.', vl: 'F → Eb → D.' }, { rel: 7, type: '7/b7', beats: 2, tag: 'V7/b7', motion: 'Descenso', tech: '3ª Inversión', exp: 'Resuelve en 1ª inv de I.', vl: 'Semitono en bajo.' }],
          [{ rel: 0, type: 'maj7/3', beats: 2, tag: 'IMaj7/3', motion: 'Inversión', tech: 'BbMaj7/D → BbMaj7', exp: 'Recibe la b7 de V7 por semitono.', vl: 'Eb → D.' }, { rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Estable', tech: 'Fundamental', exp: 'Prepara el IVMaj7.', vl: 'Tónica.' }],
          [{ rel: 5, type: 'maj7', beats: 2, tag: 'IVMaj7', motion: 'Descenso', tech: 'EbMaj7 → EbMaj7/D', exp: 'Línea de bajo hacia Aø.', vl: 'Eb → D.' }, { rel: 5, type: 'maj7/7', beats: 2, tag: 'IVMaj7/7', motion: 'Semitono Desc', tech: '3ª Inversión', exp: 'Suave transición modal.', vl: 'Voz común.' }],
          [{ rel: 11, type: 'm7b5', beats: 2, tag: 'VIIø', motion: '4ª Asc', tech: 'Aø → Aø/C', exp: 'Prepara el dominante menor D7alt.', vl: 'A → C → D.' }, { rel: 11, type: 'm7b5/b3', beats: 2, tag: 'VIIø/b3', motion: 'Ascenso', tech: '1ª Inversión ø', exp: 'Enlaza a D7.', vl: 'Grado conjunto.' }],
          [{ rel: 4, type: '7alt', beats: 2, tag: 'III7alt', motion: '4ª Asc', tech: 'D7alt → F#°7', exp: 'Sustituye por disminuido sobre su 3ª mayor.', vl: 'D → F# → G.' }, { rel: 8, type: 'dim7', beats: 2, tag: '3ª °7', motion: 'Semitono Asc', tech: 'F#°7 (Sensible)', exp: 'Resuelve por semitono a Gm7.', vl: 'F# → G.' }],
          [{ rel: 9, type: 'm7', beats: 2, tag: 'VIm7', motion: 'Descenso', tech: 'Gm7 → Gm7/F', exp: 'Línea descendente clásica en tónica menor.', vl: 'G → F.' }, { rel: 9, type: 'm7/b7', beats: 2, tag: 'VIm7/b7', motion: 'Descenso', tech: '3ª Inversión', exp: 'Crea movimiento interno.', vl: 'Hacia Eø.' }],
          [{ rel: 9, type: 'm7/5', beats: 2, tag: 'VIm7/5', motion: 'Reposo', tech: 'Gm7/D → G7', exp: 'Prepara la vuelta al Cm7.', vl: 'G7 → Cm7.' }, { rel: 9, type: '7', beats: 2, tag: 'VI7', motion: '4ª Asc', tech: 'Dominante de II', exp: 'Reintroduce el ciclo.', vl: 'G → C.' }]
        ],
        2: [
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: '4ª Asc', tech: 'Cm7(9) → Gb7(b5)', exp: 'Enlaza hacia F7 con aproximación cromática.', vl: 'C → Gb → F.' }, { rel: 8, type: '7b5', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Sub7 de V7', exp: 'Baja 1 traste a F7.', vl: '6ª cuerda.' }],
          [{ rel: 7, type: '7', beats: 2, tag: 'V7', motion: 'SubV7', tech: 'F7 → B7(9)', exp: 'Sustitución tritonal hacia BbMaj7.', vl: 'F → B → Bb.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'B7(9) en 5ª', exp: 'Resuelve en BbMaj7.', vl: '5ª cuerda.' }],
          [{ rel: 0, type: 'maj9', beats: 2, tag: 'IMaj9', motion: 'Sub7→IV', tech: 'BbMaj9 → E7(b5)', exp: 'Anticipa EbMaj7 por semitono superior.', vl: 'Bb → E → Eb.' }, { rel: 6, type: '7b5', beats: 2, tag: 'Sub7→IV', motion: 'Semitono Desc', tech: 'E7(b5)', exp: 'Baja 1 traste a EbMaj7.', vl: '6ª cuerda.' }],
          [{ rel: 5, type: 'maj7', beats: 4, tag: 'IVMaj7', motion: 'Reposo', tech: 'EbMaj7 (IV)', exp: 'Prepara el II-V menor.', vl: 'Estabilidad.' }],
          [{ rel: 11, type: 'm7b5', beats: 2, tag: 'VIIø', motion: 'Sub7→III', tech: 'Aø → Eb7(9)', exp: 'Enlaza hacia D7alt con Sub7.', vl: 'A → Eb → D.' }, { rel: 5, type: '9', beats: 2, tag: 'Sub7→III', motion: 'Semitono Desc', tech: 'Eb7(9)', exp: 'Baja 1 traste a D7alt.', vl: '5ª cuerda.' }],
          [{ rel: 4, type: '7alt', beats: 2, tag: 'III7alt', motion: 'Sub7→VI', tech: 'D7alt → Ab7(b5)', exp: 'Resuelve en Gm7 por sustituto tritonal.', vl: 'D → Ab → G.' }, { rel: 10, type: '7b5', beats: 2, tag: 'Sub7→VI', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: 'Baja 1 traste a Gm7.', vl: '6ª cuerda.' }],
          [{ rel: 9, type: 'm7', beats: 1, tag: 'VIm7', motion: 'Descenso Eólico', tech: 'Descenso Eólico Completo', exp: 'Gm7 → Gm7/F → EbMaj7 → Gm7/D.', vl: 'G → F → Eb → D.' }, { rel: 9, type: 'm7/b7', beats: 1, tag: '3ª Inv', motion: '2M Desc', tech: 'Gm7/F', exp: 'Paso descendente.', vl: 'F → Eb.' }, { rel: 5, type: 'maj7', beats: 1, tag: 'bVI', motion: '2M Desc', tech: 'EbMaj7', exp: 'Relativo eólico.', vl: 'Eb → D.' }, { rel: 9, type: 'm7/5', beats: 1, tag: '2ª Inv', motion: 'Semitono Desc', tech: 'Gm7/D', exp: '2ª inversión.', vl: 'Prepara vuelta.' }],
          [{ rel: 9, type: 'm7', beats: 2, tag: 'VIm7', motion: 'Vuelta', tech: 'Gm7 → Db7(9)', exp: 'Sub7 hacia el Cm7 del compás 1.', vl: 'Db → C.' }, { rel: 3, type: '9', beats: 2, tag: 'Sub7→II', motion: 'Semitono Desc', tech: 'Db7(9)', exp: 'Resuelve en Cm7.', vl: '5ª cuerda.' }]
        ],
        3: [
          [{ rel: 2, type: 'm9', beats: 1, tag: 'IIm9', motion: 'Menor a 4ª', tech: 'Desarrollo Menor Dórico a 4ª', exp: 'Cm7(9) → Dm7 → Cm7/Eb → E°7 → F7.', vl: 'C → D → Eb → E → F.' }, { rel: 4, type: 'm7', beats: 1, tag: 'Tonal 2ª', motion: '2M Asc', tech: 'Dm7', exp: 'Paso diatónico.', vl: 'Sube a Eb.' }, { rel: 2, type: 'm7/b3', beats: 1, tag: '1ª Inv', motion: 'Semitono Asc', tech: 'Cm7/Eb', exp: '1ª inversión.', vl: 'Sube a E°7.' }, { rel: 6, type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'E°7', exp: 'Resuelve a F7.', vl: 'E → F.' }],
          [{ rel: 7, type: '13', beats: 1, tag: 'V13', motion: 'Descenso V7', tech: 'Poliacorde + Disminuidos', exp: 'F13 → Eb°7 → Dm7 → B7(9) → BbMaj9.', vl: 'F → Eb → D → B → Bb.' }, { rel: 5, type: 'dim7', beats: 1, tag: 'b7 °7', motion: '2M Desc', tech: 'Eb°7', exp: 'Sustituto de F7/Eb.', vl: 'Eb → D.' }, { rel: 4, type: 'm7', beats: 1, tag: 'Rel', motion: 'Semitono Desc', tech: 'Dm7', exp: 'Relativo.', vl: 'Hacia Sub7.' }, { rel: 1, type: '9', beats: 1, tag: 'Sub7→I', motion: 'Cromático', tech: 'B7(9)', exp: 'Resuelve a BbMaj9.', vl: 'B → Bb.' }],
          [{ rel: 0, type: 'maj9', beats: 1, tag: 'IMaj9', motion: 'Ascenso a IV', tech: 'Desarrollo Mayor a 4ª', exp: 'BbMaj9 → Cm7 → C#°7 → BbMaj7/D → EbMaj9.', vl: 'Bb → C → C# → D → Eb.' }, { rel: 2, type: 'm7', beats: 1, tag: 'II', motion: '2M Asc', tech: 'Cm7', exp: 'Tonal 2ª.', vl: 'Sube a C#°7.' }, { rel: 3, type: 'dim7', beats: 1, tag: '#II°7', motion: 'Semitono Asc', preferSharp: true, tech: 'C#°7', exp: 'Paso disminuido.', vl: 'Sube a D.' }, { rel: 0, type: 'maj7/3', beats: 1, tag: '1ª Inv', motion: 'Semitono Asc', tech: 'BbMaj7/D', exp: 'Sensible de Eb.', vl: 'D → Eb.' }],
          [{ rel: 5, type: 'maj9', beats: 2, tag: 'IVMaj9', motion: 'Poliacorde', tech: 'EbMaj9 → EbMaj7/D', exp: 'Extensión de 9ª en soprano.', vl: 'Eb → D.' }, { rel: 5, type: 'maj7/7', beats: 2, tag: '3ª Inv', motion: 'Semitono Desc', tech: 'EbMaj7/D', exp: 'Conduce a Aø.', vl: 'Cromatismo interior.' }],
          [{ rel: 11, type: 'm7b5', beats: 2, tag: 'VIIø', motion: 'Locrio', tech: 'Aø → C#°7', exp: 'Enlace disminuido hacia D7alt.', vl: 'A → C# → D.' }, { rel: 3, type: 'dim7', beats: 2, tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'C#°7', exp: 'Sensible de D.', vl: 'C# → D.' }],
          [{ rel: 4, type: '7alt', beats: 1, tag: 'III7alt', motion: 'Mixolidio b2 b6', tech: 'Descenso Mixolidio b2 b6', exp: 'D7alt → C°7 → Bbaug → Ab7(b5) → Gm7.', vl: 'D → C → Bb → Ab → G.' }, { rel: 2, type: 'dim7', beats: 1, tag: 'b7 °7', motion: '2M Desc', tech: 'C°7', exp: 'Tabla Mixolidio b2 b6.', vl: 'C → Bb.' }, { rel: 0, type: 'aug', beats: 1, tag: 'b6 aug', motion: '2M Desc', tech: 'Bbaug', exp: 'Relativo aumentado.', vl: 'Bb → Ab.' }, { rel: 10, type: '7b5', beats: 1, tag: 'Sub7→VI', motion: '2M Desc', tech: 'Ab7(b5)', exp: 'Resuelve en Gm7.', vl: 'Ab → G.' }],
          [{ rel: 9, type: 'mMaj7', beats: 2, tag: 'VImMaj7', motion: 'Melódico', tech: 'GmMaj7 → F#aug', exp: 'Descenso menor melódico.', vl: 'G → F# → F.' }, { rel: 8, type: 'aug', beats: 2, tag: '7M aug', motion: 'Semitono Desc', tech: 'F#aug = GmMaj7/F#', exp: 'Color moderno.', vl: 'Hacia Eø.' }],
          [{ rel: 9, type: 'm7', beats: 2, tag: 'VIm7', motion: 'Vuelta', tech: 'Gm7 → G7alt/B', exp: 'Empuja por semitono hacia Cm7.', vl: 'B → C.' }, { rel: 1, type: 'dim7', beats: 2, tag: 'B°7', motion: 'Semitono Asc', tech: 'B°7 = G7b9', exp: 'Resuelve en Cm7.', vl: 'B → C.' }]
        ]
      }
    },
    rhythm: {
      name: 'Rhythm Changes — Sección A (Bebop)',
      styleGroup: 'Bebop',
      defaultKey: 10, // Bb
      defaultStyle: 'bebop',
      defaultBpm: 168,
      levels: {
        0: [
          [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: '2 Tiempos', tech: 'Nivel 0', exp: 'Turnaround clásico.', vl: 'I - VI.' }, { rel: 9, type: 'm7', beats: 2, tag: 'VIm7', motion: '4ª Asc', tech: 'VIm7', exp: 'Relativo menor.', vl: 'VI → II.' }],
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: '4ª Asc', tech: 'IIm7', exp: 'Cadencia.', vl: 'II - V.' }, { rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7', exp: 'Dominante.', vl: 'V → I.' }],
          [{ rel: 4, type: 'm7', beats: 2, tag: 'IIIm7', motion: '4ª Asc', tech: 'IIIm7', exp: 'Sustituto de I.', vl: 'III - VI.' }, { rel: 9, type: '7', beats: 2, tag: 'VI7', motion: '4ª Asc', tech: 'VI7', exp: 'Dominante de II.', vl: 'VI → II.' }],
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: '4ª Asc', tech: 'IIm7', exp: 'Cadencia.', vl: 'II - V.' }, { rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7', exp: 'Resuelve a I.', vl: 'V → I.' }],
          [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Hacia IV', tech: 'IMaj7', exp: 'Compás 5.', vl: 'I → I7.' }, { rel: 0, type: '7', beats: 2, tag: 'I7', motion: '4ª Asc', tech: 'V7 del IV', exp: 'Prepara IVMaj7.', vl: 'I7 → IV.' }],
          [{ rel: 5, type: 'maj7', beats: 2, tag: 'IVMaj7', motion: 'Cromático', tech: 'IVMaj7', exp: 'Subdominante.', vl: 'IV → #IV°7.' }, { rel: 6, type: 'dim7', beats: 2, tag: '#IV°7', motion: 'Semitono Asc', tech: '#IV°7', exp: 'Hacia I/5.', vl: '#4 → 5.' }],
          [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Cierre', tech: 'IMaj7', exp: 'Tónica.', vl: 'I - V.' }, { rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7', exp: 'Dominante.', vl: 'V → I.' }],
          simpleBar(0, 'maj7', 'IMaj7', 'Final A')
        ],
        1: [
          [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Notas Guía', tech: 'I → VI', exp: 'Voces guía en 4-3-2.', vl: 'Cercano.' }, { rel: 9, type: 'm7', beats: 2, tag: 'VIm7', motion: '4ª Asc', tech: 'VIm7', exp: 'Comparte 3 notas.', vl: 'Mínimo movimiento.' }],
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: '4ª Asc', tech: 'IIm7', exp: '7ª baja a 3ª de V7.', vl: 'Guías suaves.' }, { rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7', exp: 'Prepara III.', vl: 'Hacia IIIm7.' }],
          [{ rel: 4, type: 'm7', beats: 2, tag: 'IIIm7', motion: 'Inversión', tech: 'IIIm7 → VI7/3', exp: 'Mueve el bajo cromáticamente.', vl: 'D → C# → C.' }, { rel: 9, type: '7/3', beats: 2, tag: 'VI7/3', motion: 'Semitono Desc', tech: '1ª Inv VI7', exp: 'Baja a IIm7.', vl: 'Línea cromática.' }],
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: '4ª Asc', tech: 'IIm7 → V7/b7', exp: 'Baja a 1ª inv de I.', vl: 'C → Bb/D.' }, { rel: 7, type: '7/b7', beats: 2, tag: 'V7/b7', motion: 'Descenso', tech: '3ª Inv V7', exp: 'Resuelve en IMaj7/3.', vl: 'Semitono.' }],
          [{ rel: 0, type: 'maj7/3', beats: 2, tag: 'IMaj7/3', motion: 'Inversión', tech: 'IMaj7/3 → I7/3', exp: 'Mantiene el bajo en la 3ª mayor.', vl: 'D → Eb.' }, { rel: 0, type: '7/3', beats: 2, tag: 'I7/3', motion: 'Semitono Asc', tech: '1ª Inv I7', exp: 'Sensible al IV.', vl: '1 traste arriba.' }],
          [{ rel: 5, type: 'maj7', beats: 2, tag: 'IVMaj7', motion: 'Cromático', tech: 'IV → #IV°7', exp: 'Clásico ascenso bebop.', vl: 'Eb → E → F.' }, { rel: 6, type: 'dim7', beats: 2, tag: '#IV°7', motion: 'Semitono Asc', tech: '#IV°7', exp: 'Hacia IMaj7/5.', vl: '1 traste arriba.' }],
          [{ rel: 0, type: 'maj7/5', beats: 2, tag: 'IMaj7/5', motion: 'Cadencia', tech: 'IMaj7/5 → V7', exp: 'Bajo pedal en el 5º grado.', vl: 'F → F → Bb.' }, { rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7', exp: 'Resuelve en I.', vl: 'Cadencia perfecta.' }],
          [{ rel: 0, type: 'maj7', beats: 4, tag: 'IMaj7', motion: 'Final A', tech: 'Resolución', exp: 'Cierre de la sección A.', vl: 'Reposo.' }]
        ],
        2: [
          LAB_MOVEMENTS.walk_2_sub7.variants[0].bars[0],
          LAB_MOVEMENTS.walk_2_sub7.variants[0].bars[1],
          [{ rel: 4, type: 'm7', beats: 2, tag: 'IIIm7', motion: 'SubV Bebop', tech: 'III → bIII7(b5)', exp: 'Descenso cromático bebop.', vl: 'D → Db → C.' }, { rel: 3, type: '7b5', beats: 2, tag: 'bIII7(b5)', motion: 'Semitono Desc', tech: 'SubV de II', exp: 'Sustituye a VI7.', vl: '6ª cuerda.' }],
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: 'SubV', tech: 'II → bII7(9)', exp: 'Sustituto tritonal de V7.', vl: 'C → B → Bb.' }, { rel: 1, type: '9', beats: 2, tag: 'bII7(9)', motion: 'Semitono Desc', tech: 'SubV de I', exp: '5ª cuerda X7(9).', vl: '1 traste abajo.' }],
          [{ rel: 5, type: 'm9', beats: 2, tag: 'Vm7(9)', motion: 'II-V al IV', tech: 'Fm7(9) → Bb7', exp: 'Convierte compás 5 en II-V hacia IV.', vl: 'F → Bb → Eb.' }, { rel: 0, type: '7', beats: 2, tag: 'I7', motion: '4ª Asc', tech: 'V7 del IV', exp: 'Resuelve en IV.', vl: 'Ciclo de 4ªs.' }],
          [{ rel: 5, type: 'maj7', beats: 2, tag: 'IVMaj7', motion: 'Backdoor', tech: 'IVMaj7 → IVm7/bVII7', exp: 'Intercambio modal menor (bVII7).', vl: 'Eb → Ab → Bb.' }, { rel: 10, type: '9', beats: 2, tag: 'bVII7(9)', motion: '2M Asc', tech: 'Backdoor Dominant', exp: 'Resuelve a IMaj7.', vl: 'Sube 1 tono.' }],
          [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'SubV', tech: 'I → bII7(b5)', exp: 'Cierre cromático.', vl: 'Bb → B → Bb.' }, { rel: 1, type: '7b5', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'B7(b5)', exp: 'Resuelve en I.', vl: '6ª cuerda.' }],
          [{ rel: 0, type: 'maj9', beats: 4, tag: 'IMaj9', motion: 'Final A', tech: 'Poliacorde Maj9', exp: 'Cierre con 9ª en soprano.', vl: 'Reposo.' }]
        ],
        3: [
          LAB_MOVEMENTS.walk_2_sub7.variants[0].bars[0],
          LAB_MOVEMENTS.walk_2_sub7.variants[0].bars[1],
          [{ rel: 4, type: 'm7', beats: 1, tag: 'III', motion: 'Cromático Bebop', tech: 'Cadena de Sub7', exp: 'D → Db7 → C → B7 → Bb.', vl: 'Bajo 100% cromático.' }, { rel: 3, type: '7b5', beats: 1, tag: 'bIII7', motion: 'Semitono Desc', tech: 'Sub7', exp: '6ª cuerda.', vl: 'Baja ½.' }, { rel: 2, type: 'm9', beats: 1, tag: 'II9', motion: 'Semitono Desc', tech: 'IIm7(9)', exp: '5ª cuerda.', vl: 'Baja ½.' }, { rel: 1, type: '9', beats: 1, tag: 'bII9', motion: 'Semitono Desc', tech: 'Sub7', exp: '5ª cuerda.', vl: 'Baja ½.' }],
          [{ rel: 0, type: 'maj9', beats: 2, tag: 'IMaj9', motion: 'Poliacorde', tech: 'BbMaj9 → E7(b5)', exp: 'Enlaza hacia Fm7.', vl: 'Poliacorde 9ª.' }, { rel: 6, type: '7b5', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'E7(b5)', exp: 'Hacia Fm7.', vl: '6ª cuerda.' }],
          [{ rel: 5, type: 'm9', beats: 2, tag: 'Vm9', motion: 'II-SubV al IV', tech: 'Fm7(9) → E7(9)', exp: 'SubV del IV7.', vl: 'F → E → Eb.' }, { rel: 6, type: '9', beats: 2, tag: 'Sub7→IV', motion: 'Semitono Desc', tech: 'E7(9)', exp: 'Resuelve en IVMaj9.', vl: '5ª cuerda.' }],
          [{ rel: 5, type: 'maj9', beats: 2, tag: 'IVMaj9', motion: 'Backdoor', tech: 'EbMaj9 → Ab13', exp: 'Poliacorde 13ª en bVII.', vl: 'Color moderno.' }, { rel: 10, type: '13', beats: 2, tag: 'bVII13', motion: '2M Asc', tech: 'Ab13', exp: 'Resuelve en IMaj9.', vl: 'Sube 1 tono.' }],
          [{ rel: 0, type: 'maj9', beats: 1, tag: 'I9', motion: 'Turnaround', tech: 'Turnaround con Disminuido', exp: 'BbMaj9 → B°7 → Cm9 → F13.', vl: 'Bb → B → C → F.' }, { rel: 1, type: 'dim7', beats: 1, tag: '#I°7', motion: 'Semitono Asc', tech: 'B°7', exp: 'Paso cromático.', vl: 'Sube ½.' }, { rel: 2, type: 'm9', beats: 1, tag: 'II9', motion: 'Semitono Asc', tech: 'Cm7(9)', exp: 'Poliacorde 9ª.', vl: 'Hacia V13.' }, { rel: 7, type: '13', beats: 1, tag: 'V13', motion: '4ª Asc', tech: 'F13', exp: 'Poliacorde 13ª.', vl: 'Resuelve a I.' }],
          [{ rel: 0, type: 'maj9', beats: 4, tag: 'IMaj9', motion: 'Final A', tech: 'Resolución Maj9', exp: 'Cierre brillante.', vl: 'Reposo.' }]
        ]
      }
    },
    iivi_major: {
      name: 'II - V - I Mayor (Ciclo Bebop)',
      styleGroup: 'Bebop',
      defaultKey: 0,
      defaultStyle: 'bebop',
      defaultBpm: 144,
      levels: {
        0: [simpleBar(2, 'm7', 'IIm7', '4ª Asc'), simpleBar(7, '7', 'V7', '5ª Desc'), simpleBar(0, 'maj7', 'IMaj7', 'Reposo'), simpleBar(0, 'maj7', 'IMaj7', 'Vuelta')],
        1: [
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: '4ª Asc', tech: 'IIm7 → IIm7/b3', exp: 'Enlaza hacia V7.', vl: 'D → F → G.' }, { rel: 2, type: 'm7/b3', beats: 2, tag: 'IIm7/b3', motion: 'Ascenso', tech: '1ª Inv', exp: 'Sube a G7.', vl: '2M arriba.' }],
          [{ rel: 7, type: '7', beats: 2, tag: 'V7', motion: '5ª Desc', tech: 'V7 → V7/b7', exp: 'Baja a CMaj7/E.', vl: 'G → F → E.' }, { rel: 7, type: '7/b7', beats: 2, tag: 'V7/b7', motion: 'Semitono Desc', tech: '3ª Inv', exp: 'Resuelve en 1ª inv de I.', vl: 'F → E.' }],
          [{ rel: 0, type: 'maj7/3', beats: 2, tag: 'IMaj7/3', motion: 'Inversión', tech: 'CMaj7/E → CMaj7', exp: 'Recibe la b7 del V7.', vl: 'E → C.' }, { rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Reposo', tech: 'Fundamental', exp: 'Tónica estable.', vl: 'Reposo.' }],
          [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Vuelta', tech: 'CMaj7 → A7', exp: 'VI7 para volver a Dm7.', vl: 'C → A → D.' }, { rel: 9, type: '7', beats: 2, tag: 'VI7', motion: '4ª Asc', tech: 'Dominante de II', exp: 'Conduce a Dm7.', vl: 'Ciclo de 4ªs.' }]
        ],
        2: [
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: '4ª Asc', tech: 'Dm7(9) → Ab7(b5)', exp: 'Anticipa G7 por Sub7.', vl: 'D → Ab → G.' }, { rel: 8, type: '7b5', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: '6ª cuerda.', vl: 'Ab → G.' }],
          [{ rel: 7, type: '13', beats: 2, tag: 'V13', motion: 'SubV', tech: 'G13 → Db7(9)', exp: 'Sustitución tritonal clásica.', vl: 'G → Db → C.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Db7(9)', exp: '5ª cuerda.', vl: 'Db → C.' }],
          [{ rel: 0, type: 'maj9', beats: 4, tag: 'IMaj9', motion: 'Reposo', tech: 'Poliacorde Maj9', exp: 'Resolución rica.', vl: 'Estabilidad.' }],
          [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Turnaround', tech: 'CMaj7 → Eb7(9)', exp: 'Sub7 de II (Dm7).', vl: 'Eb → D.' }, { rel: 3, type: '9', beats: 2, tag: 'Sub7→II', motion: 'Semitono Desc', tech: 'Eb7(9)', exp: '5ª cuerda.', vl: '1 traste abajo.' }]
        ],
        3: [
          [{ rel: 2, type: 'm7', beats: 1, tag: 'IIm7', motion: 'Dórico Asc', tech: 'Desarrollo Dórico a 4ª', exp: 'Dm7 → Em7 → Dm7/F → F#°7 → G7.', vl: 'D → E → F → F# → G.' }, { rel: 4, type: 'm7', beats: 1, tag: 'II de II', motion: '2M Asc', tech: 'Em7', exp: 'Paso tonal.', vl: 'Sube a F.' }, { rel: 2, type: 'm7/b3', beats: 1, tag: '1ª Inv', motion: 'Semitono Asc', tech: 'Dm7/F', exp: '1ª inv.', vl: 'Sube a F#°7.' }, { rel: 6, type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', preferSharp: true, tech: 'F#°7', exp: 'Sensible de G.', vl: 'F# → G.' }],
          [{ rel: 7, type: '13', beats: 1, tag: 'V13', motion: 'Descenso V7', tech: 'G13 → F°7 → Em7 → Db7(b5)', exp: 'Descenso con disminuido y cierre tritonal.', vl: 'G → F → E → Db → C.' }, { rel: 5, type: 'dim7', beats: 1, tag: 'b7 °7', motion: '2M Desc', tech: 'F°7', exp: 'Disminuido.', vl: 'F → E.' }, { rel: 4, type: 'm7', beats: 1, tag: 'Rel', motion: 'Semitono Desc', tech: 'Em7', exp: 'Relativo.', vl: 'Hacia Db.' }, { rel: 1, type: '7b5', beats: 1, tag: 'Sub7', motion: 'Cromático', tech: 'Db7(b5)', exp: '6ª cuerda.', vl: 'Db → C.' }],
          CHORD_TYPE_CATALOG.maj7_ionian.ascBars[0],
          [{ rel: 0, type: 'maj7/3', beats: 1, tag: 'I/3', motion: 'Vuelta', tech: 'CMaj7/E → Eb°7 → Dm7 → Eb7(9)', exp: 'Línea descendente bebop hacia el compás 1.', vl: 'E → Eb → D → Eb → D.' }, { rel: 3, type: 'dim7', beats: 1, tag: 'bIII°7', motion: 'Semitono Desc', tech: 'Eb°7', exp: 'Disminuido de paso.', vl: 'Eb → D.' }, { rel: 2, type: 'm7', beats: 1, tag: 'II', motion: 'Semitono Desc', tech: 'Dm7', exp: 'Anticipa el II.', vl: 'Hacia Sub7.' }, { rel: 3, type: '9', beats: 1, tag: 'Sub7→II', motion: 'Semitono Asc', tech: 'Eb7(9)', exp: 'Resuelve al compás 1.', vl: 'Eb → D.' }]
        ]
      }
    },
    ipanema: {
      name: 'Garota de Ipanema — Sección A (Bossa Nova)',
      styleGroup: 'Bossa Nova',
      defaultKey: 5,
      defaultStyle: 'bossa',
      defaultBpm: 126,
      levels: {
        0: [
          simpleBar(0, 'maj7', 'IMaj7', 'Estático'),
          simpleBar(0, 'maj7', 'IMaj7', '2M Asc'),
          simpleBar(2, '7', 'II7', 'Estático'),
          simpleBar(2, '7', 'II7', 'Igual Raíz'),
          simpleBar(2, 'm7', 'IIm7', 'Semitono Desc'),
          simpleBar(1, '7b5', 'bII7(b5)', 'Semitono Desc'),
          simpleBar(0, 'maj7', 'IMaj7', 'Semitono Asc'),
          simpleBar(1, '7b5', 'bII7(b5)', 'Vuelta')
        ],
        1: [
          [{ rel: 0, type: 'maj9', beats: 4, tag: 'IMaj9', motion: 'Bossa', tech: 'FMaj9', exp: 'Color característico de Bossa Nova.', vl: 'Forma C/E.' }],
          [{ rel: 0, type: 'maj7', beats: 2, tag: 'IMaj7', motion: 'Inversión', tech: 'FMaj7 → FMaj7/A', exp: 'Sube el bajo hacia G7.', vl: 'F → A → G.' }, { rel: 0, type: 'maj7/3', beats: 2, tag: 'IMaj7/3', motion: '2M Desc', tech: '1ª Inv', exp: 'Baja a G7.', vl: 'A → G.' }],
          [{ rel: 2, type: '13', beats: 4, tag: 'II13', motion: 'Mixolidio #4', tech: 'G13 (Overtone)', exp: 'Dominante secundario II7 con 13ª.', vl: 'Sonoridad Jobim.' }],
          [{ rel: 2, type: '13', beats: 2, tag: 'II13', motion: 'Inversión', tech: 'G13 → G7/F', exp: 'Baja por la b7 antes de Gm7.', vl: 'G → F.' }, { rel: 2, type: '7/b7', beats: 2, tag: 'II7/b7', motion: 'Descenso', tech: '3ª Inv', exp: 'Prepara Gm7.', vl: 'Voz suave.' }],
          [{ rel: 2, type: 'm9', beats: 4, tag: 'IIm9', motion: 'Semitono Desc', tech: 'Gm7(9)', exp: 'Pasa de dominante a menor.', vl: 'B → Bb en voz interna.' }],
          [{ rel: 1, type: '7b5', beats: 4, tag: 'Sub7 (6ª)', motion: 'Semitono Desc', tech: 'Gb7(b5)', exp: 'Sustituto tritonal clásico de la Bossa.', vl: 'G → Gb → F.' }],
          [{ rel: 0, type: 'maj9', beats: 4, tag: 'IMaj9', motion: 'Reposo', tech: 'FMaj9', exp: 'Resolución suave.', vl: 'Reposo.' }],
          [{ rel: 1, type: '7b5', beats: 4, tag: 'bII7(b5)', motion: 'Vuelta', tech: 'Gb7(b5)', exp: 'Turnaround de 1 acorde hacia FMaj9.', vl: 'Gb → F.' }]
        ],
        2: [
          CHORD_TYPE_CATALOG.maj7_ionian.descBars[0],
          [{ rel: 0, type: 'maj7/5', beats: 2, tag: 'I/5', motion: 'Hacia II7', tech: 'FMaj7/C → Ab7(b5)', exp: 'Anticipa G7 por Sub7.', vl: 'Ab → G.' }, { rel: 3, type: '7b5', beats: 2, tag: 'Sub7→II', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: '6ª cuerda.', vl: '1 traste abajo.' }],
          [{ rel: 2, type: '13', beats: 4, tag: 'II13', motion: 'Estable', tech: 'G13', exp: 'Tensión brillante.', vl: 'Overtone.' }],
          [{ rel: 2, type: '9', beats: 2, tag: 'II7(9)', motion: 'Inversión', tech: 'G7(9) → G7/B', exp: 'Asciende a la 3ª.', vl: 'G → B.' }, { rel: 2, type: '7/3', beats: 2, tag: 'II7/3', motion: 'Enlace', tech: '1ª Inv', exp: 'Prepara Gm7.', vl: 'Voz guía.' }],
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'Descenso', tech: 'Gm7(9) → Gm7/F', exp: 'Baja la línea del bajo.', vl: 'G → F.' }, { rel: 2, type: 'm7/b7', beats: 2, tag: 'IIm7/b7', motion: 'Descenso', tech: '3ª Inv', exp: 'Enlaza a Gb7(b5).', vl: 'F → Gb.' }],
          [{ rel: 1, type: '7b5', beats: 2, tag: 'Gb7(b5)', motion: 'Sub7', tech: 'Gb7(b5) → Gb7(9)', exp: 'Alterna 6ª y 5ª cuerda.', vl: 'Regla Sub7.' }, { rel: 1, type: '9', beats: 2, tag: 'Gb7(9)', motion: 'Semitono Desc', tech: 'Sub7 en 5ª', exp: 'Resuelve en FMaj9.', vl: 'Gb → F.' }],
          [{ rel: 0, type: 'maj9', beats: 2, tag: 'IMaj9', motion: 'Turnaround', tech: 'FMaj9 → D7alt', exp: 'Prepara el cierre.', vl: 'F → D.' }, { rel: 9, type: '7alt', beats: 2, tag: 'VI7alt', motion: '4ª Asc', tech: 'D7alt', exp: 'Hacia Gm7/Gb7.', vl: 'Tensión.' }],
          [{ rel: 2, type: 'm7', beats: 2, tag: 'IIm7', motion: 'II-SubV', tech: 'Gm7 → Gb7(b5)', exp: 'Vuelta a la sección A.', vl: 'G → Gb → F.' }, { rel: 1, type: '7b5', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Gb7(b5)', exp: '6ª cuerda.', vl: 'Gb → F.' }]
        ],
        3: [
          CHORD_TYPE_CATALOG.maj7_ionian.ascBars[0],
          [{ rel: 0, type: 'maj7/3', beats: 2, tag: 'IMaj7/3', motion: 'Cromático', tech: 'FMaj7/A → Ab7(b5)', exp: 'Baja por semitono hacia G13.', vl: 'A → Ab → G.' }, { rel: 3, type: '7b5', beats: 2, tag: 'Sub7→II', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: 'Enlace cromático.', vl: 'Ab → G.' }],
          [{ rel: 2, type: '13', beats: 1, tag: 'G13', motion: 'Overtone Desc', tech: 'Descenso Overtone', exp: 'G13 → G7/F → Em7 → G7/D.', vl: 'G → F → E → D.' }, { rel: 2, type: '7/b7', beats: 1, tag: '3ª Inv', motion: '2M Desc', tech: 'G7/F', exp: '3ª inv.', vl: 'F → E.' }, { rel: 11, type: 'm7', beats: 1, tag: 'Rel', motion: 'Semitono Desc', tech: 'Em7', exp: 'Relativo.', vl: 'E → D.' }, { rel: 2, type: '7/5', beats: 1, tag: '2ª Inv', motion: '2M Desc', tech: 'G7/D', exp: '2ª inv.', vl: 'D → G.' }],
          [{ rel: 2, type: '7alt', beats: 4, tag: 'II7alt', motion: 'Color Alt', tech: 'G7(alt)', exp: 'Tensión máxima antes de Gm9.', vl: 'Alteración melódica.' }],
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'Poliacorde', tech: 'Gm7(9) → Gm7/F', exp: 'Poliacorde 9ª.', vl: 'G → F.' }, { rel: 2, type: 'm7/b7', beats: 2, tag: '3ª Inv', motion: 'Descenso', tech: 'Gm7/F', exp: 'Hacia Sub7.', vl: 'Cercano.' }],
          [{ rel: 1, type: '7b5', beats: 2, tag: 'Gb7(b5)', motion: 'Sub7', tech: 'Gb7(b5) → C7alt', exp: 'Combina SubV y V alterado.', vl: 'Gb → C → F.' }, { rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: '5ª Desc', tech: 'C7alt', exp: 'Resuelve en FMaj9.', vl: 'Tensión.' }],
          [{ rel: 0, type: 'maj9', beats: 2, tag: 'IMaj9', motion: 'Poliacorde', tech: 'FMaj9 → Ab7(b5)', exp: 'Turnaround cromático.', vl: 'F → Ab.' }, { rel: 3, type: '7b5', beats: 2, tag: 'bIII7', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: 'Baja a Gm9.', vl: 'Ab → G.' }],
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'II-SubV', tech: 'Gm7(9) → Gb7(b5)', exp: 'Resolución cromática final.', vl: 'G → Gb → F.' }, { rel: 1, type: '7b5', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Gb7(b5)', exp: 'Vuelve a F.', vl: 'Gb → F.' }]
        ]
      }
    },
    bossa_turn: {
      name: 'Turnaround Bossa (I - VI - II - V)',
      styleGroup: 'Bossa Nova',
      defaultKey: 5,
      defaultStyle: 'bossa',
      defaultBpm: 118,
      levels: {
        0: [simpleBar(0, 'maj7', 'IMaj7', '3m Desc'), simpleBar(9, '7', 'VI7', '4ª Asc'), simpleBar(2, 'm7', 'IIm7', '4ª Asc'), simpleBar(7, '7', 'V7', '5ª Desc')],
        1: [
          [{ rel: 0, type: 'maj9', beats: 2, tag: 'IMaj9', motion: 'Bossa', tech: 'FMaj9 → FMaj7/E', exp: 'Descenso suave del bajo.', vl: 'F → E → D.' }, { rel: 0, type: 'maj7/7', beats: 2, tag: 'IMaj7/7', motion: 'Semitono Desc', tech: '3ª Inv', exp: 'Baja a D7.', vl: 'E → D.' }],
          [{ rel: 9, type: '7alt', beats: 2, tag: 'VI7alt', motion: '4ª Asc', tech: 'D7alt → F#°7', exp: 'Sensible disminuida de Gm7.', vl: 'D → F# → G.' }, { rel: 1, type: 'dim7', beats: 2, tag: 'Sensible °7', motion: 'Semitono Asc', preferSharp: true, tech: 'F#°7', exp: 'Sube 1 traste a Gm7.', vl: 'F# → G.' }],
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: '4ª Asc', tech: 'Gm7(9) → Gm7/F', exp: 'Baja hacia C7/E.', vl: 'G → F → E.' }, { rel: 2, type: 'm7/b7', beats: 2, tag: 'IIm7/b7', motion: 'Descenso', tech: '3ª Inv', exp: 'Resuelve en C7/E.', vl: 'F → E.' }],
          [{ rel: 7, type: '7/3', beats: 2, tag: 'V7/3', motion: '5ª Desc', tech: 'C7/E → C7', exp: '1ª inversión del V7.', vl: 'E → C → F.' }, { rel: 7, type: '13', beats: 2, tag: 'V13', motion: 'Cadencia', tech: 'C13', exp: 'Resuelve a F.', vl: 'Poliacorde 13ª.' }]
        ],
        2: [
          [{ rel: 0, type: 'maj9', beats: 2, tag: 'IMaj9', motion: 'Sub7→VI', tech: 'FMaj9 → Eb7(9)', exp: 'Anticipa D7.', vl: 'Eb → D.' }, { rel: 10, type: '9', beats: 2, tag: 'Sub7→VI', motion: 'Semitono Desc', tech: 'Eb7(9)', exp: '5ª cuerda.', vl: 'Baja ½.' }],
          [{ rel: 9, type: '7alt', beats: 2, tag: 'VI7alt', motion: 'Sub7→II', tech: 'D7alt → Ab7(b5)', exp: 'Anticipa Gm7.', vl: 'Ab → G.' }, { rel: 3, type: '7b5', beats: 2, tag: 'Sub7→II', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: '6ª cuerda.', vl: 'Baja ½.' }],
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'Sub7→V', tech: 'Gm7(9) → Db7(9)', exp: 'Anticipa C7.', vl: 'Db → C.' }, { rel: 8, type: '9', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Db7(9)', exp: '5ª cuerda.', vl: 'Baja ½.' }],
          [{ rel: 7, type: '13', beats: 2, tag: 'V13', motion: 'Sub7→I', tech: 'C13 → Gb7(b5)', exp: 'Anticipa FMaj9.', vl: 'Gb → F.' }, { rel: 1, type: '7b5', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Gb7(b5)', exp: '6ª cuerda.', vl: 'Baja ½.' }]
        ],
        3: [
          CHORD_TYPE_CATALOG.maj7_ionian.descBars[0],
          [{ rel: 9, type: '7alt', beats: 1, tag: 'VI7alt', motion: 'Frigio Desc', tech: 'Descenso Frigio hacia II', exp: 'D7alt → C°7 → Bbaug → Ab7(b5) → Gm9.', vl: 'D → C → Bb → Ab → G.' }, { rel: 7, type: 'dim7', beats: 1, tag: 'b7 °7', motion: '2M Desc', tech: 'C°7', exp: 'Tabla Frigio.', vl: 'C → Bb.' }, { rel: 5, type: 'aug', beats: 1, tag: 'b6 aug', motion: '2M Desc', tech: 'Bbaug', exp: 'Aumentado.', vl: 'Bb → Ab.' }, { rel: 3, type: '7b5', beats: 1, tag: 'Sub7→II', motion: '2M Desc', tech: 'Ab7(b5)', exp: 'Resuelve en Gm.', vl: 'Ab → G.' }],
          [{ rel: 2, type: 'm9', beats: 2, tag: 'IIm9', motion: 'Dórico', tech: 'Gm7(9) → Db7(9)', exp: 'Sub7 al V.', vl: 'G → Db → C.' }, { rel: 8, type: '9', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Db7(9)', exp: '5ª cuerda.', vl: 'Db → C.' }],
          LAB_MOVEMENTS.walk_4_desc5.variants[2].bars[0]
        ]
      }
    },
    iivi_minor: {
      name: 'II - V - I Menor (Ballad / Chord Melody)',
      styleGroup: 'Ballad & Menor',
      defaultKey: 0,
      defaultStyle: 'ballad',
      defaultBpm: 76,
      levels: {
        0: [simpleBar(2, 'm7b5', 'IIø', '4ª Asc'), simpleBar(7, '7alt', 'V7alt', '5ª Desc'), simpleBar(0, 'm7', 'Im7', 'Reposo'), simpleBar(0, 'm7', 'Im7', 'Vuelta')],
        1: [
          [{ rel: 2, type: 'm7b5', beats: 2, tag: 'IIø', motion: '4ª Asc', tech: 'Dø → Dø/F', exp: 'Conduce suavemente hacia G7alt.', vl: 'D → F → G.' }, { rel: 2, type: 'm7b5/b3', beats: 2, tag: 'IIø/b3', motion: 'Ascenso', tech: '1ª Inv ø', exp: 'Sube a G7alt.', vl: 'F → G.' }],
          [{ rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: '5ª Desc', tech: 'G7alt → B°7', exp: 'Usa el disminuido en la 3ª mayor.', vl: 'G → B → C.' }, { rel: 11, type: 'dim7', beats: 2, tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'B°7 = G7b9', exp: 'Resuelve por semitono en Cm.', vl: 'B → C.' }],
          [{ rel: 0, type: 'mMaj7', beats: 2, tag: 'ImMaj7', motion: 'Cliché Menor', tech: 'CmMaj7 → Cm7', exp: 'Línea cromática descendente 7M → b7.', vl: 'B → Bb.' }, { rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'Descenso', tech: 'Cm7', exp: 'Continúa el movimiento interior menor.', vl: 'Resuelve en Cm7.' }],
          [{ rel: 0, type: 'm7/b7', beats: 2, tag: 'Im7/b7', motion: 'Vuelta', tech: 'Cm7/Bb → Aø', exp: 'Baja el bajo preparando la vuelta al IIø.', vl: 'Bb → A → D.' }, { rel: 9, type: 'm7b5', beats: 2, tag: 'VIø', motion: '4ª Asc', tech: 'VIø (Dórico)', exp: 'Enlaza de nuevo hacia el IIø.', vl: 'A → D.' }]
        ],
        2: [
          [{ rel: 2, type: 'm7b5', beats: 2, tag: 'IIø', motion: 'Sub7→V', tech: 'Dø → Ab7(b5)', exp: 'Anticipa G7alt con su sustituto tritonal.', vl: 'D → Ab → G.' }, { rel: 8, type: '7b5', beats: 2, tag: 'Sub7→V', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: '6ª cuerda X7(b5).', vl: 'Ab → G.' }],
          [{ rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: 'Sub7→I', tech: 'G7alt → Db7(9)', exp: 'Resuelve cromáticamente al Im7.', vl: 'G → Db → C.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Db7(9)', exp: '5ª cuerda X7(9).', vl: 'Db → C.' }],
          [{ rel: 0, type: 'm9', beats: 4, tag: 'Im9', motion: 'Reposo', tech: 'Poliacorde m7(9)', exp: 'Resolución menor moderna.', vl: 'Estabilidad.' }],
          [{ rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'Vuelta', tech: 'Cm7 → Eb7(9)', exp: 'Sub7 hacia el IIø del compás 1.', vl: 'Eb → D.' }, { rel: 3, type: '9', beats: 2, tag: 'Sub7→IIø', motion: 'Semitono Desc', tech: 'Eb7(9)', exp: '5ª cuerda.', vl: 'Baja 1 traste.' }]
        ],
        3: [
          [{ rel: 2, type: 'm7b5', beats: 1, tag: 'IIø', motion: 'Locrio Asc', tech: 'Desarrollo Locrio hacia V7alt', exp: 'Dø → EbMaj7 → Dø/F → F#°7 → G7alt.', vl: 'D → Eb → F → F# → G.' }, { rel: 3, type: 'maj7', beats: 1, tag: 'bIIMaj7', motion: 'Semitono Asc', tech: 'EbMaj7', exp: '2º grado locrio.', vl: 'Sube a F.' }, { rel: 2, type: 'm7b5/b3', beats: 1, tag: '1ª Inv ø', motion: '2M Asc', tech: 'Dø/F', exp: '1ª inversión.', vl: 'Sube a F#.' }, { rel: 6, type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', preferSharp: true, tech: 'F#°7', exp: 'Sensible de G.', vl: 'F# → G.' }],
          [{ rel: 7, type: '7alt', beats: 1, tag: 'V7alt', motion: 'Frigio Desc', tech: 'Descenso Mixolidio b2 b6 + Sub7', exp: 'G7alt → F°7 → Ebaug → Db7(b5) → CmMaj7.', vl: 'G → F → Eb → Db → C.' }, { rel: 5, type: 'dim7', beats: 1, tag: 'b7 °7', motion: '2M Desc', tech: 'F°7', exp: 'Tabla Mixolidio b2 b6.', vl: 'F → Eb.' }, { rel: 3, type: 'aug', beats: 1, tag: 'b6 aug', motion: '2M Desc', tech: 'Ebaug', exp: 'Relativo aumentado.', vl: 'Eb → Db.' }, { rel: 1, type: '7b5', beats: 1, tag: 'Sub7→I', motion: '2M Desc', tech: 'Db7(b5)', exp: 'Resuelve en Cm.', vl: 'Db → C.' }],
          CHORD_TYPE_CATALOG.min7_melodic.descBars[0],
          [{ rel: 0, type: 'm9', beats: 2, tag: 'Im9', motion: 'Vuelta', tech: 'Cm7(9) → Eb7(9)', exp: 'Enlaza hacia Dø.', vl: 'C → Eb → D.' }, { rel: 3, type: '9', beats: 2, tag: 'Sub7→IIø', motion: 'Semitono Desc', tech: 'Eb7(9)', exp: 'Baja 1 traste.', vl: 'Eb → D.' }]
        ]
      }
    },
    minor_blues: {
      name: 'Blues Menor — Mr. P.C. (12 Compases)',
      styleGroup: 'Ballad & Menor',
      defaultKey: 0,
      defaultStyle: 'swing',
      defaultBpm: 132,
      levels: {
        0: [
          simpleBar(0, 'm7', 'Im7', 'Estático'),
          simpleBar(0, 'm7', 'Im7', 'Estático'),
          simpleBar(0, 'm7', 'Im7', 'Estático'),
          simpleBar(0, 'm7', 'Im7', '4ª Asc'),
          simpleBar(5, 'm7', 'IVm7', 'Estático'),
          simpleBar(5, 'm7', 'IVm7', '4ª Desc'),
          simpleBar(0, 'm7', 'Im7', 'Estático'),
          simpleBar(0, 'm7', 'Im7', 'bVI7'),
          simpleBar(8, '7', 'bVI7', 'Semitono Desc'),
          simpleBar(7, '7alt', 'V7alt', '5ª Desc'),
          simpleBar(0, 'm7', 'Im7', 'IIø-V7'),
          simpleBar(7, '7alt', 'V7alt', 'Vuelta')
        ],
        1: [
          [{ rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'Inversión', tech: 'Cm7 → Cm7/Eb', exp: 'Movimiento interno en tónica menor.', vl: 'C → Eb.' }, { rel: 0, type: 'm7/b3', beats: 2, tag: 'Im7/b3', motion: 'Ascenso', tech: '1ª Inv', exp: 'Sube hacia la 5ª.', vl: 'Eb → G.' }],
          [{ rel: 0, type: 'm7/5', beats: 2, tag: 'Im7/5', motion: 'Descenso', tech: 'Cm7/G → Cm7/Bb', exp: 'Recorre las inversiones de Cm7.', vl: 'G → Bb.' }, { rel: 0, type: 'm7/b7', beats: 2, tag: 'Im7/b7', motion: 'Inversión', tech: '3ª Inv', exp: 'Regresa a fundamental.', vl: 'Bb → C.' }],
          [{ rel: 0, type: 'm7', beats: 4, tag: 'Im7', motion: 'Reposo', tech: 'Tónica Menor', exp: 'Prepara el enlace a IVm7.', vl: 'Estabilidad.' }],
          [{ rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: '4ª Asc', tech: 'Cm7 → E°7', exp: 'Usa la sensible disminuida de Fm7.', vl: 'C → E → F.' }, { rel: 4, type: 'dim7', beats: 2, tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'E°7 = C7b9', exp: 'Empuja hacia IVm7.', vl: 'E → F.' }],
          [{ rel: 5, type: 'm7', beats: 2, tag: 'IVm7', motion: 'Inversión', tech: 'Fm7 → Fm7/Ab', exp: 'Desarrollo en IVm7.', vl: 'F → Ab.' }, { rel: 5, type: 'm7/b3', beats: 2, tag: 'IVm7/b3', motion: 'Ascenso', tech: '1ª Inv', exp: 'Mantiene pulso walking.', vl: 'Ab → F.' }],
          [{ rel: 5, type: 'm7', beats: 2, tag: 'IVm7', motion: '4ª Desc', tech: 'Fm7 → Fm7/Eb', exp: 'Desciende hacia tónica.', vl: 'F → Eb → C.' }, { rel: 5, type: 'm7/b7', beats: 2, tag: 'IVm7/b7', motion: 'Descenso', tech: '3ª Inv', exp: 'Enlaza a Cm7.', vl: 'Suave.' }],
          [{ rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'Descenso', tech: 'Cm7 → Cm7/Bb', exp: 'Clásico walking menor.', vl: 'C → Bb.' }, { rel: 0, type: 'm7/b7', beats: 2, tag: 'Im7/b7', motion: 'Descenso', tech: '3ª Inv', exp: 'Baja hacia Ab7.', vl: 'Bb → Ab.' }],
          [{ rel: 0, type: 'm7/5', beats: 2, tag: 'Im7/5', motion: 'Enlace', tech: 'Cm7/G → Aø', exp: 'Prepara el bVI7.', vl: 'G → A → Ab.' }, { rel: 9, type: 'm7b5', beats: 2, tag: 'VIø', motion: 'Semitono Desc', tech: 'Aø', exp: 'Baja a Ab7.', vl: 'A → Ab.' }],
          [{ rel: 8, type: '7', beats: 2, tag: 'bVI7', motion: 'Overtone', tech: 'Ab7 → Ab13', exp: 'Dominante bVI característico del blues menor.', vl: 'Ab → G.' }, { rel: 8, type: '13', beats: 2, tag: 'bVI13', motion: 'Semitono Desc', tech: 'Ab13', exp: 'Resuelve 1 traste abajo a G7alt.', vl: 'Ab → G.' }],
          [{ rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: '5ª Desc', tech: 'G7alt → B°7', exp: 'Sensible disminuida hacia Cm7.', vl: 'G → B → C.' }, { rel: 11, type: 'dim7', beats: 2, tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'B°7', exp: 'Resuelve en Cm7.', vl: 'B → C.' }],
          [{ rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'Turnaround', tech: 'Cm7 → Ab7', exp: 'Turnaround menor I - bVI.', vl: 'C → Ab.' }, { rel: 8, type: '7', beats: 2, tag: 'bVI7', motion: 'Semitono Desc', tech: 'bVI7', exp: 'Hacia IIø / V7.', vl: 'Ab → G.' }],
          [{ rel: 2, type: 'm7b5', beats: 2, tag: 'IIø', motion: 'IIø - V7', tech: 'Dø → G7alt', exp: 'Cierre de 12 compases.', vl: 'D → G → C.' }, { rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: '5ª Desc', tech: 'V7alt', exp: 'Vuelve al compás 1.', vl: 'G → C.' }]
        ],
        2: [
          CHORD_TYPE_CATALOG.min7_dorian.descBars[0],
          [{ rel: 0, type: 'm9', beats: 4, tag: 'Im9', motion: 'Reposo', tech: 'Cm7(9)', exp: 'Respira tras el descenso dórico.', vl: '5ª cuerda.' }],
          [{ rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'II-V al IV', tech: 'Cm7 → Gb7(b5)', exp: 'Prepara el II-V hacia Fm7.', vl: 'C → Gb → F.' }, { rel: 7, type: 'm7b5', beats: 2, tag: 'IIø del IV', motion: '4ª Asc', tech: 'Gø (IIø de Fm)', exp: 'Subdominante del IVm7.', vl: 'Hacia C7alt.' }],
          [{ rel: 0, type: '7alt', beats: 2, tag: 'I7alt', motion: 'V7 del IV', tech: 'C7alt → Gb7(b5)', exp: 'Convierte la tónica en dominante del IVm7.', vl: 'C → Gb → F.' }, { rel: 6, type: '7b5', beats: 2, tag: 'Sub7→IV', motion: 'Semitono Desc', tech: 'Gb7(b5)', exp: '6ª cuerda X7(b5).', vl: 'Gb → F.' }],
          [{ rel: 5, type: 'm9', beats: 4, tag: 'IVm9', motion: 'Subdominante', tech: 'Fm7(9)', exp: 'Estabilidad en IVm7.', vl: 'Color dórico.' }],
          LAB_MOVEMENTS.walk_4_desc4.variants[2].bars[0],
          [{ rel: 0, type: 'm9', beats: 4, tag: 'Im9', motion: 'Reposo', tech: 'Cm7(9)', exp: 'Retorno limpio a tónica.', vl: '5ª cuerda.' }],
          [{ rel: 0, type: 'm7', beats: 2, tag: 'Im7', motion: 'Sub7→bVI', tech: 'Cm7 → A7(9)', exp: 'Anticipa Ab7 por semitono superior.', vl: 'A → Ab.' }, { rel: 9, type: '9', beats: 2, tag: 'Sub7→bVI', motion: 'Semitono Desc', tech: 'A7(9)', exp: '5ª cuerda.', vl: 'A → Ab.' }],
          [{ rel: 8, type: '13', beats: 4, tag: 'bVI13', motion: 'Semitono Desc', tech: 'Ab13 (Sub7 de V)', exp: 'Baja 1 traste a G7alt.', vl: 'Ab → G.' }],
          [{ rel: 7, type: '7alt', beats: 2, tag: 'V7alt', motion: 'Sub7→I', tech: 'G7alt → Db7(9)', exp: 'Sustituto tritonal al I.', vl: 'G → Db → C.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Db7(9)', exp: '5ª cuerda.', vl: 'Db → C.' }],
          [{ rel: 0, type: 'm9', beats: 2, tag: 'Im9', motion: 'Turnaround', tech: 'Cm7(9) → Eb7(9)', exp: 'Sub7 del IIø.', vl: 'Eb → D.' }, { rel: 3, type: '9', beats: 2, tag: 'Sub7→IIø', motion: 'Semitono Desc', tech: 'Eb7(9)', exp: '5ª cuerda.', vl: 'Eb → D.' }],
          [{ rel: 2, type: 'm7b5', beats: 2, tag: 'IIø', motion: 'IIø-SubV', tech: 'Dø → Db7(9)', exp: 'Cierre cromático menor.', vl: 'D → Db → C.' }, { rel: 1, type: '9', beats: 2, tag: 'Sub7→I', motion: 'Semitono Desc', tech: 'Db7(9)', exp: 'Resuelve en Cm7.', vl: 'Db → C.' }]
        ],
        3: [
          CHORD_TYPE_CATALOG.min7_melodic.descBars[0],
          CHORD_TYPE_CATALOG.min7_dorian.descBars[1],
          [{ rel: 0, type: 'm9', beats: 2, tag: 'Im9', motion: 'Poliacorde', tech: 'Cm7(9) → Gø', exp: 'Prepara el enlace cromático al IVm7.', vl: 'C → G.' }, { rel: 7, type: 'm7b5', beats: 2, tag: 'IIø del IV', motion: '4ª Asc', tech: 'Gø', exp: 'IIø de Fm.', vl: 'Hacia C7alt.' }],
          LAB_MOVEMENTS.walk_4_asc4.variants[5].bars[0],
          [{ rel: 5, type: 'm9', beats: 2, tag: 'IVm9', motion: 'Dórico', tech: 'Fm7(9) → FmMaj7', exp: 'Color melódico sobre IVm.', vl: 'F → E → Eb.' }, { rel: 5, type: 'mMaj7', beats: 2, tag: 'IVmMaj7', motion: 'Cromático', tech: 'FmMaj7', exp: 'Prepara descenso.', vl: 'Voz interior.' }],
          LAB_MOVEMENTS.walk_4_desc4.variants[2].bars[0],
          [{ rel: 0, type: 'mMaj7', beats: 2, tag: 'ImMaj7', motion: 'Melódico', tech: 'CmMaj7 → Baug', exp: 'Descenso menor melódico.', vl: 'C → B → Bb.' }, { rel: 11, type: 'aug', beats: 2, tag: '7M aug', motion: 'Semitono Desc', tech: 'Baug', exp: 'Color moderno.', vl: 'B → Bb.' }],
          [{ rel: 0, type: 'm7/b7', beats: 2, tag: 'Im7/b7', motion: 'Descenso', tech: 'Cm7/Bb → A7(b5)', exp: 'Línea de bajo descendente hacia Ab13.', vl: 'Bb → A → Ab.' }, { rel: 9, type: '7b5', beats: 2, tag: 'Sub7→bVI', motion: 'Semitono Desc', tech: 'A7(b5)', exp: '6ª cuerda.', vl: 'A → Ab.' }],
          [{ rel: 8, type: '13', beats: 2, tag: 'bVI13', motion: 'Overtone', tech: 'Ab13 → Ab7(b5)', exp: 'Tensión alterada antes del V7alt.', vl: 'Ab → G.' }, { rel: 8, type: '7b5', beats: 2, tag: 'bVI7b5', motion: 'Semitono Desc', tech: 'Ab7(b5)', exp: 'Baja 1 traste a G7alt.', vl: 'Ab → G.' }],
          LAB_MOVEMENTS.walk_4_desc5.variants[4].bars[0],
          LAB_MOVEMENTS.walk_2_sub7.variants[1].bars[0],
          LAB_MOVEMENTS.walk_2_sub7.variants[1].bars[1]
        ]
      }
    }
  };

  /* =====================================================================
     4B. CATÁLOGO EXPANDIDO: 80 ESTÁNDARES (20 POR ESTILO, TONO Y BPM REAL)
  ===================================================================== */
  const STYLE_GROUP_ORDER = [
    { key: 'Swing & Blues',  label: '── SWING & BLUES TRADICIONAL ──' },
    { key: 'Bebop',          label: '── BEBOP ──' },
    { key: 'Bossa Nova',     label: '── BOSSA NOVA ──' },
    { key: 'Ballad & Menor', label: '── BALLAD & JAZZ MENOR ──' }
  ];

  function invertForLevel1(type) {
    if (type === 'maj7' || type === 'maj9') return 'maj7/3';
    if (type === '7' || type === '13' || type === '9') return '7/3';
    if (type === '7alt' || type === '7b5') return '7/b7';
    if (type === 'm7' || type === 'm9' || type === 'mMaj7') return 'm7/b3';
    if (type === 'm7b5') return 'm7b5/b3';
    return type;
  }

  function invertDescForLevel1(type) {
    if (type === 'maj7' || type === 'maj9') return 'maj7/7';
    if (type === '7' || type === '13' || type === '9' || type === '7alt' || type === '7b5') return '7/b7';
    if (type === 'm7' || type === 'm9' || type === 'mMaj7') return 'm7/b7';
    if (type === 'm7b5') return 'm7b5/b7';
    return type;
  }

  function polyForLevel3(type) {
    if (type === 'maj7') return 'maj9';
    if (type === '7') return '13';
    if (type === 'm7') return 'm9';
    return type;
  }

  function catalogForChord(c) {
    const type = c.type || '7';
    const rel = mod12(c.rel || 0);
    if (type === 'maj7' || type === 'maj9') {
      return rel === 5 ? CHORD_TYPE_CATALOG.maj7_lydian : CHORD_TYPE_CATALOG.maj7_ionian;
    }
    if (type === '7alt') return CHORD_TYPE_CATALOG.dom7_phrygian;
    if (type === '7b5' || (type === '7' && (rel === 2 || rel === 10))) return CHORD_TYPE_CATALOG.dom7_overtone;
    if (type === '7' || type === '13' || type === '9') return CHORD_TYPE_CATALOG.dom7_mixo;
    if (type === 'm7b5') return CHORD_TYPE_CATALOG.m7b5_locrian;
    if (type === 'mMaj7') return CHORD_TYPE_CATALOG.min7_melodic;
    if (rel === 9) return CHORD_TYPE_CATALOG.min7_aeolian;
    return CHORD_TYPE_CATALOG.min7_dorian;
  }

  function scaleVariantForChord(c) {
    const type = c.type || '7';
    const rel = mod12(c.rel || 0);
    if (type === 'maj7' || type === 'maj9') {
      if (rel === 5) {
        return {
          name: 'Escala Lidia',
          bars: [
            [
              { rel: 0, type: 'maj7', beats: 1, tag: 'IMaj7' },
              { rel: 2, type: '7', beats: 1, tag: 'II7 Lidio' },
              { rel: 4, type: 'm7', beats: 1, tag: 'IIIm7' },
              { rel: 6, type: 'm7b5', beats: 1, tag: '#IVø', preferSharp: true }
            ],
            [
              { rel: 7, type: 'maj7', beats: 1, tag: 'VMaj7' },
              { rel: 9, type: 'm7', beats: 1, tag: 'VIm7' },
              { rel: 11, type: 'm7', beats: 1, tag: 'VIIm7' },
              { rel: 0, type: 'maj7', beats: 1, tag: 'IMaj7 (8ª)' }
            ]
          ]
        };
      }
      return { name: 'Escala Jónica', bars: LAB_MOVEMENTS.walk_2bars_scale.variants[0].bars };
    }
    if (type === '7alt') {
      return {
        name: 'Escala Mixolidio b2 b6',
        bars: [
          CHORD_TYPE_CATALOG.dom7_phrygian.descBars[0],
          CHORD_TYPE_CATALOG.dom7_phrygian.descBars[1]
        ]
      };
    }
    if (type === '7b5' || (type === '7' && (rel === 2 || rel === 10))) {
      return {
        name: 'Escala Mixolidio #4',
        bars: [
          [
            { rel: 0, type: '7', beats: 1, tag: 'I7' },
            { rel: 2, type: '7', beats: 1, tag: 'II7' },
            { rel: 4, type: 'm7b5', beats: 1, tag: 'IIIø' },
            { rel: 6, type: 'm7b5', beats: 1, tag: '#IVø', preferSharp: true }
          ],
          [
            { rel: 7, type: 'mMaj7', beats: 1, tag: 'VmMaj7' },
            { rel: 9, type: 'm7', beats: 1, tag: 'VIm7' },
            { rel: 10, type: 'aug', beats: 1, tag: 'bVIIaug' },
            { rel: 0, type: '7', beats: 1, tag: 'I7 (8ª)' }
          ]
        ]
      };
    }
    if (type === '7' || type === '13' || type === '9') {
      return { name: 'Escala Mixolidia', bars: LAB_MOVEMENTS.walk_2bars_scale.variants[1].bars };
    }
    if (type === 'm7b5') {
      return {
        name: 'Escala Locria',
        bars: [
          CHORD_TYPE_CATALOG.m7b5_locrian.descBars[0],
          CHORD_TYPE_CATALOG.m7b5_locrian.descBars[1]
        ]
      };
    }
    if (rel === 9) {
      return { name: 'Escala Eólica', bars: LAB_MOVEMENTS.walk_2bars_scale.variants[3].bars };
    }
    return { name: 'Escala Dórica', bars: LAB_MOVEMENTS.walk_2bars_scale.variants[2].bars };
  }

  function pickPatternByPosition(cat, positionMode, diff) {
    if (positionMode === 'root_asc') return cat.ascBars[0];
    if (positionMode === 'root_desc') return cat.descBars[0];
    if (positionMode === 'inv1') return cat.ascBars[1];
    if (positionMode === 'inv2_asc') return cat.ascBars[2];
    if (positionMode === 'inv2_desc') return cat.descBars[1];
    if (positionMode === 'inv3') return cat.ascBars[3];
    return (diff === 5) ? cat.ascBars[0] : cat.descBars[0];
  }

  function barMatchesFocusScope(scope, barIdx, bar, runLen, nextC) {
    if (!scope || scope === 'all' || scope === 'cumul_m12_17') return true;
    if (scope === 'none') return false;
    const c = bar[0];
    const diff = nextC ? mod12(nextC.rel - c.rel) : 0;
    const isDom = (c.type === '7' || c.type === '13' || c.type === '9' || c.type === '7b5' || c.type === '7alt');
    const isMaj = (c.type === 'maj7' || c.type === 'maj9');
    const isMin = (c.type === 'm7' || c.type === 'm9' || c.type === 'mMaj7');
    const isHalfDim = (c.type === 'm7b5');

    const isSub7_2t = bar.length >= 2;
    const isAsc4Dom = bar.length === 1 && runLen === 1 && isDom && diff === 5;
    const isAsc4All = bar.length === 1 && runLen === 1 && diff === 5;
    const isDesc4   = bar.length === 1 && runLen === 1 && diff === 7;
    const isAsc5    = bar.length === 1 && runLen === 1 && diff === 7;
    const isDesc5   = bar.length === 1 && runLen === 1 && isDom && diff === 5;
    const isScales8 = runLen >= 2;
    const isInvMajDom = bar.length === 1 && (isMaj || isDom);
    const isInvMinLoc = bar.length === 1 && (isMin || isHalfDim);
    const isIIVIMaj = (isMin && nextC && (nextC.type === '7' || nextC.type === '13' || nextC.type === '9') && diff === 5) ||
                      (isDom && nextC && (nextC.type === 'maj7' || nextC.type === 'maj9') && diff === 5);
    const isIIVIMin = (isHalfDim && nextC && (nextC.type === '7alt' || nextC.type === '7') && diff === 5) ||
                      (isDom && nextC && (nextC.type === 'm7' || nextC.type === 'm9') && diff === 5);

    switch (scope) {
      case 'sub7_2t':     return isSub7_2t;
      case 'asc4_dom':    return isAsc4Dom;
      case 'asc4_all':    return isAsc4All;
      case 'desc4':       return isDesc4;
      case 'asc5':        return isAsc5;
      case 'desc5':       return isDesc5;
      case 'scales_8t':   return isScales8;
      case 'inv_maj_dom': return isInvMajDom;
      case 'inv_min_loc': return isInvMinLoc;
      case 'iivi_maj':    return isIIVIMaj;
      case 'iivi_min':    return isIIVIMin;
      case 'cumul_m3':    return isSub7_2t || isAsc4Dom;
      case 'cumul_m4':    return isSub7_2t || isAsc4All;
      case 'cumul_m5':    return isSub7_2t || isAsc4All || isDesc4;
      case 'cumul_m6':    return isSub7_2t || isAsc4All || isDesc4 || isAsc5;
      case 'cumul_m7':    return isSub7_2t || isAsc4All || isDesc4 || isAsc5 || isDesc5;
      case 'cumul_m8':
      case 'cumul_m9_10': return isSub7_2t || isAsc4All || isDesc4 || isAsc5 || isDesc5 || isScales8;
      case 'cumul_m11':   return isSub7_2t || isAsc4All || isDesc4 || isAsc5 || isDesc5 || isScales8 || isInvMajDom;
      default:            return true;
    }
  }

  function developStandardBars(level0Bars, level, positionMode = 'auto', barOverrides = {}, focusScope = null) {
    const totalBars = level0Bars.length;
    const result = new Array(totalBars);

    const getNextBarChord = (barIdx) => {
      const nextBar = level0Bars[(barIdx + 1) % totalBars] || level0Bars[0];
      return nextBar[0];
    };

    const applyBarOverride = (c, nextC, barIdx, cIdx, override, runPos = 0, runLen = 1) => {
      const diff = mod12(nextC.rel - c.rel);
      const subRoot = mod12(nextC.rel + 1);
      const subType = ((barIdx + cIdx) % 2 === 0) ? '7b5' : '9';
      const cat = catalogForChord(c);
      const scaleInfo = scaleVariantForChord(c);

      if (override === 'off') {
        return [{ ...c, devOff: true }];
      }
      if (override === 'subv7') {
        const triRel = mod12(c.rel + 6);
        const triType = (barIdx % 2 === 0) ? '7b5' : '9';
        return [
          { ...c, rel: triRel, type: triType, beats: c.beats, tag: 'SubV7 (Tritono)', motion: 'Rearmonización SubV7', tech: 'Sustitución Tritonal (bII7)', exp: 'Reemplaza el acorde por su sustituto tritonal (misma 3ª y 7ª intercambiadas) para crear bajo cromático descendente.', vl: '3ª ↔ b7 en común; bajo baja por semitono.' }
        ];
      }
      if (override === 'backdoor') {
        const ivMinRel = mod12(nextC.rel + 5);
        const bViiRel = mod12(nextC.rel + 10);
        const halfB = Math.max(1, c.beats / 2);
        return [
          { rel: ivMinRel, type: 'm7', beats: halfB, tag: 'IVm7 (Backdoor)', motion: 'Rearm. Backdoor', tech: 'Cadencia Backdoor (IVm7 – bVII7)', exp: 'Sustituye el compás por la progresión Backdoor (IVm7 → bVII7) que resuelve por tono ascendente al acorde de llegada.', vl: 'Resolución suave desde bVII7 hacia el destino.' },
          { rel: bViiRel, type: '9', beats: halfB, tag: 'bVII7(9)', motion: '2M Asc', tech: 'Dominante Backdoor (bVII9)', exp: 'Dominante prestado del modo menor que resuelve en el siguiente acorde.', vl: 'Voces cercanas en 3ª y 7ª.' }
        ];
      }
      if (override === 'modal') {
        const isMin = c.type.startsWith('m');
        const modRel = isMin ? mod12(c.rel + 5) : mod12(c.rel + 8);
        const modType = isMin ? '7' : 'maj7';
        const halfB = Math.max(1, c.beats / 2);
        return [
          { ...c, beats: halfB, tag: c.tag || 'Base', motion: 'Intercambio Modal', tech: 'Acorde Base + Intercambio Modal', exp: 'Introduce color del modo paralelo (bVIMaj7 en modo mayor o IV7 dórico en modo menor).', vl: 'Color armónico moderno.' },
          { rel: modRel, type: modType, beats: halfB, tag: isMin ? 'IV7 (Dórico)' : 'bVIMaj7 (Modal)', motion: 'Préstamo Modal', tech: isMin ? 'Préstamo Dórico (IV7)' : 'Préstamo Eólico (bVIMaj7)', exp: 'Acorde prestado del modo paralelo para enriquecer la progresión.', vl: 'Enlace cromático de color.' }
        ];
      }
      if (c.beats <= 2) {
        if (override === 'dim7') {
          return [
            { ...c, type: polyForLevel3(c.type), beats: 1, motion: '2t · °7', tech: '2 Tiempos + Sensible °7', exp: 'Acorde de 2 tiempos enlazado por disminuido sensible.', vl: 'Sube ½ tono.' },
            { rel: mod12(nextC.rel + 11), type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', tech: '°7 Sensible', exp: 'Empuja hacia el acorde de llegada.', vl: 'Sube 1 traste.' }
          ];
        }
        return [
          { ...c, beats: 1, motion: '2t · Sub7', tech: 'Walking a 2 Tiempos (Sub7)', exp: 'Anticipa el sustituto tritonal del acorde de llegada.', vl: '6ª X7(b5) · 5ª X7(9).' },
          { rel: subRoot, type: subType, beats: 1, tag: 'Sub7→', motion: 'Semitono Desc', tech: subType === '7b5' ? 'Sub7 en 6ª (b5)' : 'Sub7 en 5ª (9)', exp: 'Baja 1 traste al destino.', vl: 'Semitono descendente.' }
        ];
      }
      if (override === 'guides') {
        return [{ ...c, motion: '2t · Notas Guía', tech: 'Enlace de Notas Guía (3ª / 7ª)', exp: 'Enlaza las notas guía por grado conjunto.', vl: 'Voces comunes.' }];
      }
      if (override === 'desc2') {
        return cat.descBars[1].map(s => ({ ...s, rel: mod12(c.rel + s.rel), beats: 1 }));
      }
      if (override === 'lvl1') {
        const invAsc = [c.type, invertForLevel1(c.type), (c.type === 'maj7' ? 'maj7/5' : c.type === '7' ? '7/5' : c.type === 'm7' ? 'm7/5' : invertDescForLevel1(c.type)), invertDescForLevel1(c.type)];
        const t1 = invAsc[(runPos * 2) % invAsc.length];
        const t2 = invAsc[(runPos * 2 + 1) % invAsc.length];
        return [
          { ...c, type: t1, beats: 2, motion: `${runLen * 4}t · Inversiones`, tech: `Inversiones Suaves (${runPos + 1}/${runLen})`, exp: 'Recorre inversiones progresivamente sin repetir compás.', vl: 'Bajo fluido.' },
          { rel: c.rel, type: t2, beats: 2, tag: `${c.tag || ''} (Inv)`, motion: 'Enlace', tech: 'Inversión de Enlace', exp: 'Conecta hacia el siguiente compás.', vl: 'Voces cercanas.' }
        ];
      }
      if (override === 'scale') {
        const sBar = scaleInfo.bars[runPos % scaleInfo.bars.length];
        return sBar.map((s, sIdx) => (
          (runPos === runLen - 1 && sIdx === 3 && diff !== 0)
            ? { rel: subRoot, type: subType, beats: 1, tag: 'Sub7→', motion: `${scaleInfo.name} + Sub7`, tech: `${scaleInfo.name} (${runLen * 4}t) + Sub7`, exp: 'Cierra la escala armonizada resolviendo por semitono hacia el acorde de llegada.', vl: subType === '7b5' ? '6ª X7(b5).' : '5ª X7(9).' }
            : { ...s, rel: mod12(c.rel + s.rel), beats: 1, motion: `${scaleInfo.name}`, tech: `${scaleInfo.name} (${runLen * 4}t)` }
        ));
      }
      if (override === 'sub7') {
        return [
          { ...c, type: polyForLevel3(c.type), beats: 2, motion: '4t · Sub7', tech: 'Acorde + Sub7 Tritonal', exp: 'Prepara el acorde de llegada con su sustituto tritonal.', vl: subType === '7b5' ? '6ª X7(b5).' : '5ª X7(9).' },
          { rel: subRoot, type: subType, beats: 2, tag: 'Sub7→', motion: 'Semitono Desc', tech: subType === '7b5' ? 'Sub7 en 6ª' : 'Sub7 en 5ª', exp: 'Baja 1 traste al destino.', vl: 'Resolución cromática.' }
        ];
      }
      if (override === 'dim7') {
        return cat.ascBars[runPos % cat.ascBars.length].map((s, sIdx) => (
          sIdx === 3
            ? { rel: mod12(nextC.rel + 11), type: 'dim7', beats: 1, tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'Cierre °7 Sensible', exp: 'Resuelve 1 traste arriba en el acorde de llegada.', vl: 'Sube ½ tono.' }
            : { ...s, rel: mod12(c.rel + s.rel), beats: 1 }
        ));
      }
      if (override === 'asc') {
        return cat.ascBars[runPos % cat.ascBars.length].map(s => ({ ...s, rel: mod12(c.rel + s.rel), beats: 1 }));
      }
      if (override === 'desc') {
        return cat.descBars[runPos % cat.descBars.length].map(s => ({ ...s, rel: mod12(c.rel + s.rel), beats: 1 }));
      }
      if (override === 'inv1') return cat.ascBars[1].map(s => ({ ...s, rel: mod12(c.rel + s.rel), beats: 1 }));
      if (override === 'inv2') return cat.ascBars[2].map(s => ({ ...s, rel: mod12(c.rel + s.rel), beats: 1 }));
      if (override === 'inv3') return cat.ascBars[3].map(s => ({ ...s, rel: mod12(c.rel + s.rel), beats: 1 }));
      return null;
    };

    let bIdx = 0;
    let multiBarBlockCount = 0;
    while (bIdx < totalBars) {
      const bar = level0Bars[bIdx];

      // ── CASE A: Multi-bar static chord (8 beats = 2 bars, 12 beats = 3 bars, 16 beats = 4 bars) ──
      if (bar.length === 1 && bar[0].beats >= 4) {
        const c = bar[0];
        let runLen = 1;
        while (
          bIdx + runLen < totalBars &&
          level0Bars[bIdx + runLen].length === 1 &&
          level0Bars[bIdx + runLen][0].beats >= 4 &&
          level0Bars[bIdx + runLen][0].rel === c.rel &&
          level0Bars[bIdx + runLen][0].type === c.type
        ) {
          runLen++;
        }

        if (runLen >= 2) {
          const targetChord = getNextBarChord(bIdx + runLen - 1);
          const diffToTarget = mod12(targetChord.rel - c.rel);
          const subRootTarget = mod12(targetChord.rel + 1);
          const subTypeTarget = ((bIdx + runLen) % 2 === 0) ? '7b5' : '9';
          const cat = catalogForChord(c);
          const scaleInfo = scaleVariantForChord(c);
          const isDescPref = (positionMode === 'root_desc' || positionMode === 'inv2_desc');
          const startOffset = positionMode === 'inv1' ? 1 : (positionMode === 'inv2_asc' ? 2 : (positionMode === 'inv3' ? 3 : 0));

          // Level 4 picks ONE cohesive multi-bar strategy for the ENTIRE 8t/16t run (never mixing bar 1 & bar 2!)
          const lvl4Mode = multiBarBlockCount % 3; // 0: Full Scale, 1: Full Asc Inversions, 2: Full Descent
          multiBarBlockCount++;

          for (let r = 0; r < runLen; r++) {
            const curBarIdx = bIdx + r;
            const isLastOfRun = (r === runLen - 1);
            const rhLabel = `${runLen * 4}t (${r + 1}/${runLen})`;
            const meta = { rhythmTag: rhLabel, runStart: bIdx, runLen };
            const ov = barOverrides[curBarIdx];

            if (ov && ov !== 'auto') {
              const customBar = applyBarOverride(c, isLastOfRun ? targetChord : c, curBarIdx, 0, ov, r, runLen);
              result[curBarIdx] = customBar.map(x => ({ ...x, ...meta }));
              continue;
            }
            if (level === 0) {
              result[curBarIdx] = bar.map(x => ({ ...x, ...meta }));
              continue;
            }
            // Lesson-coherent repertoire filter: leave multi-bar runs in Original if outside this lesson's practiced scope!
            if (focusScope && !barMatchesFocusScope(focusScope, bIdx, bar, runLen, targetChord)) {
              result[curBarIdx] = bar.map(x => ({ ...x, ...meta, motion: 'Original', tech: 'Original (fuera del concepto de esta lección)', exp: 'Este pasaje se mantiene en su forma original para enfocarte exclusivamente en el recurso practicado en la lección.', vl: 'Forma original.' }));
              continue;
            }
            // Organic breathing: on multi-bar tonic resolutions (rel === 0, not bar 0), let bar 1 breathe cleanly as Original and develop bar 2!
            if (totalBars >= 4 && r === 0 && bIdx > 0 && c.rel === 0 && (c.type === 'maj7' || c.type === 'm7' || c.type === 'maj9' || c.type === 'm9')) {
              result[curBarIdx] = [{ ...c, ...meta, motion: 'Respiro (Reposo)', tech: 'Respiro armónico orgánico (1/2)', exp: 'Deja respirar la resolución en la tónica antes de retomar el movimiento en el siguiente compás.', vl: 'Reposo limpio en tónica.' }];
              continue;
            }
            if (level === 1) {
              const invAsc = [c.type, invertForLevel1(c.type), (c.type === 'maj7' ? 'maj7/5' : c.type === '7' ? '7/5' : c.type === 'm7' ? 'm7/5' : invertDescForLevel1(c.type)), invertDescForLevel1(c.type)];
              const invDesc = [c.type, invertDescForLevel1(c.type), (c.type === 'maj7' ? 'maj7/5' : c.type === '7' ? '7/5' : c.type === 'm7' ? 'm7/5' : invertForLevel1(c.type)), invertForLevel1(c.type)];
              const seq = isDescPref ? invDesc : invAsc;
              const t1 = seq[(r * 2) % seq.length];
              const t2 = seq[(r * 2 + 1) % seq.length];
              result[curBarIdx] = [
                { ...c, type: t1, beats: 2, ...meta, motion: `${rhLabel} · ${isDescPref ? 'Desc.' : 'Asc.'}`, tech: `Inversiones en ${runLen} Compases (${r + 1}/${runLen})`, exp: `Acorde de ${runLen * 4} tiempos: despliega las inversiones progresivamente a lo largo de los ${runLen} compases.`, vl: 'Bajo lineal sin repetir el mismo compás.' },
                { rel: c.rel, type: t2, beats: 2, ...meta, tag: `${c.tag || ''} (Inv)`, motion: isLastOfRun ? 'Enlace al destino' : 'Continuidad', tech: 'Inversión de Enlace', exp: isLastOfRun ? 'Conecta suavemente con el acorde de llegada.' : 'Continúa el recorrido hacia el siguiente compás del mismo acorde.', vl: 'Voces cercanas.' }
              ];
            } else if (level === 2 || (level === 4 && lvl4Mode === 0)) {
              if (isDescPref) {
                const descIdx = (r + (positionMode === 'inv2_desc' ? 1 : 0)) % cat.descBars.length;
                result[curBarIdx] = cat.descBars[descIdx].map((step, sIdx) => {
                  if (isLastOfRun && sIdx === 3 && diffToTarget !== 0) {
                    return { rel: subRootTarget, type: subTypeTarget, beats: 1, ...meta, tag: 'Sub7→', motion: `${rhLabel} · Sub7`, tech: `Descenso ${runLen * 4}t + Sub7`, exp: `Cierra los ${runLen} compases descendentes resolviendo por semitono hacia el acorde de llegada.`, vl: subTypeTarget === '7b5' ? '6ª X7(b5) baja ½ tono.' : '5ª X7(9) baja ½ tono.' };
                  }
                  return { ...step, rel: mod12(c.rel + step.rel), beats: 1, ...meta, motion: `${rhLabel} · Desc.` };
                });
              } else {
                const rawScaleBar = scaleInfo.bars[r % scaleInfo.bars.length];
                result[curBarIdx] = rawScaleBar.map((step, sIdx) => {
                  if (isLastOfRun && sIdx === 3 && diffToTarget !== 0) {
                    return {
                      rel: subRootTarget, type: subTypeTarget, beats: 1, ...meta, tag: 'Sub7→',
                      motion: `${rhLabel} · Enlace`, tech: `${scaleInfo.name} (${runLen * 4}t) + Sub7`,
                      exp: `Acorde de ${runLen * 4} tiempos: recorre la ${scaleInfo.name} completa en ${runLen} compases y enlaza con Sub7 al acorde de llegada.`,
                      vl: subTypeTarget === '7b5' ? '6ª cuerda X7(b5) baja ½ tono.' : '5ª cuerda X7(9) baja ½ tono.'
                    };
                  }
                  return {
                    ...step,
                    rel: mod12(c.rel + step.rel),
                    beats: 1,
                    ...meta,
                    motion: `${scaleInfo.name} (${r + 1}/${runLen})`,
                    tech: `${scaleInfo.name} (${runLen * 4} tiempos)`
                  };
                });
              }
            } else {
              // Level 3 OR Level 4 (lvl4Mode 1 = Full Asc Inversions across ALL bars, lvl4Mode 2 = Full Descent across ALL bars)
              const useDesc = isDescPref || (level === 4 && lvl4Mode === 2);
              const srcBar = useDesc
                ? cat.descBars[(r + (positionMode === 'inv2_desc' ? 1 : 0)) % cat.descBars.length]
                : cat.ascBars[(r + startOffset) % cat.ascBars.length];

              result[curBarIdx] = srcBar.map((step, sIdx) => {
                if (isLastOfRun && sIdx === 3 && diffToTarget !== 0) {
                  if (diffToTarget === 5 && (c.type === 'm7' || c.type === 'm7b5')) {
                    return { rel: mod12(targetChord.rel + 11), type: 'dim7', beats: 1, ...meta, tag: 'Sensible °7', motion: 'Semitono Asc', tech: `Desarrollo ${runLen * 4}t + °7 Sensible`, exp: 'Al estar el acorde de llegada a 4ª ascendente, remata el último tiempo con °7 en su sensible.', vl: 'Sube 1 traste al destino.' };
                  }
                  return { rel: subRootTarget, type: subTypeTarget, beats: 1, ...meta, tag: 'Sub7→', motion: 'Semitono Desc', tech: `Desarrollo ${runLen * 4}t + Sub7`, exp: `Encadena ${runLen} compases coherentes (${useDesc ? 'descendentes' : 'ascendentes'}) y remata con Sub7 hacia el acorde de llegada.`, vl: 'Baja 1 traste al destino.' };
                }
                return { ...step, rel: mod12(c.rel + step.rel), beats: 1, ...meta };
              });
            }
          }
          bIdx += runLen;
          continue;
        }
      }

      // ── CASE B & C: Single 4-beat bar OR 2-beat chords within a bar ──
      const ov = barOverrides[bIdx];
      if (ov === 'off' || (level === 0 && (!ov || ov === 'auto'))) {
        result[bIdx] = bar.map(c => ({ ...c, rhythmTag: c.beats <= 2 ? '2t' : '4t', devOff: ov === 'off' }));
        bIdx++;
        continue;
      }

      // Lesson-coherent repertoire filter: if this bar's progression wasn't practiced in the current lesson, leave it Original!
      const isAutoBar = (!ov || ov === 'auto');
      if (isAutoBar && focusScope && !barMatchesFocusScope(focusScope, bIdx, bar, 1, getNextBarChord(bIdx))) {
        result[bIdx] = bar.map(c => ({
          ...c,
          rhythmTag: c.beats <= 2 ? '2t' : '4t',
          motion: 'Original',
          tech: 'Original (fuera del concepto de la lección)',
          exp: 'Se mantiene en su forma original porque esta progresión no corresponde al recurso practicado en esta lección.',
          vl: 'Forma original.'
        }));
        bIdx++;
        continue;
      }

      // Organic musical breathing (only when auto / no per-bar override and totalBars >= 4):
      // Leave cadential tonic resolutions & selected rest bars in Original so the music breathes naturally!
      const prevBarResult = bIdx > 0 ? result[bIdx - 1] : null;
      const prevWasDense = Boolean(prevBarResult && prevBarResult.length >= 3);
      if (isAutoBar && totalBars >= 4 && level >= 1) {
        const firstC = bar[0];
        const isTonicArrival = bar.length === 1 && firstC.rel === 0 && (firstC.type === 'maj7' || firstC.type === 'm7' || firstC.type === 'maj9' || firstC.type === 'm9');
        const isPhraseResolution = (bIdx % 4 === 3 || bIdx === totalBars - 1) && isTonicArrival;
        const isMidPhraseBreath = prevWasDense && bar.length === 1 && (isTonicArrival || (bIdx % 4 === 0 && bIdx > 0));
        if (isPhraseResolution || isMidPhraseBreath) {
          result[bIdx] = bar.map(c => ({
            ...c,
            rhythmTag: c.beats <= 2 ? '2t' : '4t',
            motion: 'Respiro',
            tech: 'Respiro Armónico (Original)',
            exp: 'Se mantiene el acorde original para dar respiro orgánico a la frase musical (puedes activar desarrollo puntual desde el selector del compás).',
            vl: 'Reposo melódico y armónico.'
          }));
          bIdx++;
          continue;
        }
      }

      const effectiveLevel = (level === 4)
        ? ((bIdx % 4 === 0) ? 2 : (bIdx % 4 === 1) ? 3 : (bIdx % 4 === 2) ? 1 : 3)
        : level;

      const out = [];
      bar.forEach((c, cIdx) => {
        const nextC = (cIdx + 1 < bar.length) ? bar[cIdx + 1] : getNextBarChord(bIdx);
        const diff = mod12(nextC.rel - c.rel);
        const subRoot = mod12(nextC.rel + 1);
        const subType = ((bIdx + cIdx) % 2 === 0) ? '7b5' : '9';
        const cat = catalogForChord(c);
        const rhTag = c.beats <= 2 ? '2t' : '4t';

        if (ov && ov !== 'auto') {
          const customBar = applyBarOverride(c, nextC, bIdx, cIdx, ov, 0, 1);
          customBar.forEach(x => out.push({ ...x, rhythmTag: rhTag }));
          return;
        }

        // ── 2-BEAT CHORD (½ Compás) ──
        if (c.beats <= 2) {
          if (effectiveLevel === 1) {
            out.push({ ...c, rhythmTag: '2t', motion: '2 Tiempos · Guías', tech: 'Enlace de Notas Guía (3ª / 7ª)', exp: 'En acordes de 2 tiempos se priorizan voces comunes y movimiento por grado conjunto.', vl: 'Mínimo desplazamiento.' });
          } else if (effectiveLevel === 2) {
            out.push({ ...c, beats: 1, rhythmTag: '2t', motion: 'Recurso 1 (2t)', tech: 'Walking a 2 Tiempos: Acorde + Sub7', exp: 'Acorde de 2 tiempos: se toca 1 tiempo y se anticipa el sustituto tritonal (Sub7) del acorde de llegada.', vl: '6ª cuerda X7(b5) · 5ª cuerda X7(9).' });
            out.push({ rel: subRoot, type: subType, beats: 1, rhythmTag: '2t', tag: 'Sub7→', motion: 'Semitono Desc', tech: subType === '7b5' ? 'Sub7 en 6ª (X7b5)' : 'Sub7 en 5ª (X7(9))', exp: 'Anticipa un semitono arriba al acorde de llegada.', vl: 'Baja 1 traste al destino.' });
          } else {
            const leadDim = mod12(nextC.rel + 11);
            out.push({ ...c, type: polyForLevel3(c.type), beats: 1, rhythmTag: '2t', motion: '2t · Poliacorde', tech: 'Poliacorde + Sensible °7', exp: 'Enriquece con 9ª/13ª y enlaza mediante disminuido sensible hacia el acorde de llegada.', vl: 'Línea cromática ascendente.' });
            out.push({ rel: leadDim, type: 'dim7', beats: 1, rhythmTag: '2t', tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'Disminuido de Paso (°7)', exp: 'Empuja por semitono ascendente hacia el acorde de llegada.', vl: 'Sube 1 traste.' });
          }
          return;
        }

        // ── 1-BAR CHORD (4 Tiempos) ──
        if (effectiveLevel === 1) {
          const invType = (positionMode === 'inv1') ? invertForLevel1(c.type)
            : (positionMode === 'inv2_desc' || positionMode === 'root_desc' || diff !== 5) ? invertDescForLevel1(c.type)
            : invertForLevel1(c.type);
          out.push({ ...c, beats: 2, rhythmTag: '4t', motion: '4t · Inversión', tech: 'Fundamental → Inversión', exp: 'Conduce el bajo hacia el acorde de llegada empleando inversiones y notas guía.', vl: 'Movimiento fluido de bajo.' });
          out.push({ rel: c.rel, type: invType, beats: 2, rhythmTag: '4t', tag: `${c.tag || ''} (Inv)`, motion: diff === 5 ? 'Hacia 4ª Asc' : 'Enlace', tech: 'Inversión de Enlace', exp: 'Acorta el salto hacia la fundamental del acorde de llegada.', vl: 'Conducción vocal cerrada.' });
          return;
        }

        if (positionMode !== 'auto') {
          const pattern = pickPatternByPosition(cat, positionMode, diff);
          pattern.forEach((step, sIdx) => {
            if (effectiveLevel === 3 && sIdx === 3 && diff === 5 && (c.type === 'm7' || c.type === 'm7b5')) {
              out.push({ rel: mod12(nextC.rel + 11), type: 'dim7', beats: 1, rhythmTag: '4t', tag: 'Sensible °7', motion: 'Semitono Asc', tech: 'Disminuido en Sensible (4ª Asc)', exp: 'Al situarse el acorde de llegada a 4ª ascendente, se sustituye el 4º tiempo por el °7 en su sensible.', vl: 'Sube 1 traste al destino.' });
            } else if (effectiveLevel === 3 && sIdx === 3 && diff !== 0 && diff !== 5) {
              out.push({ rel: subRoot, type: subType, beats: 1, rhythmTag: '4t', tag: 'Sub7→', motion: 'Semitono Desc', tech: 'Cierre Sub7 al destino', exp: 'Enlaza el desarrollo desde la inversión seleccionada hacia el acorde de llegada.', vl: 'Baja 1 traste.' });
            } else {
              out.push({ ...step, rel: mod12(c.rel + step.rel), beats: 1, rhythmTag: '4t' });
            }
          });
          return;
        }

        // Automatic selection by arrival chord interval (4t)
        let chosenPattern = null;
        if (diff === 5) {
          if (c.type === '7' && (nextC.type === 'maj7' || nextC.type === 'maj9')) {
            chosenPattern = (effectiveLevel === 2 ? LAB_MOVEMENTS.walk_4_desc5.variants[0].bars[0] : LAB_MOVEMENTS.walk_4_desc5.variants[1].bars[0])
              .map(s => ({ ...s, rel: mod12(s.rel - 7) }));
          } else if (c.type === '7alt' && nextC.type === 'm7') {
            chosenPattern = LAB_MOVEMENTS.walk_4_desc5.variants[4].bars[0]
              .map(s => ({ ...s, rel: mod12(s.rel - 7) }));
          } else if (c.type === '7' || c.type === '13' || c.type === '9') {
            chosenPattern = effectiveLevel === 2 ? LAB_MOVEMENTS.walk_4_asc4.variants[0].bars[0] : LAB_MOVEMENTS.walk_4_asc4.variants[1].bars[0];
          } else if (c.type === 'maj7' || c.type === 'maj9') {
            chosenPattern = LAB_MOVEMENTS.walk_4_asc4.variants[4].bars[0];
          } else if (c.type === 'm7b5') {
            chosenPattern = LAB_MOVEMENTS.walk_4_asc4.variants[6].bars[0];
          } else {
            chosenPattern = LAB_MOVEMENTS.walk_4_asc4.variants[5].bars[0];
          }
        } else if (diff === 7) {
          if (c.type === 'maj7' || c.type === 'maj9') {
            chosenPattern = LAB_MOVEMENTS.walk_4_asc5.variants[0].bars[0];
          } else if (c.type === '7' || c.type === '13' || c.type === '9') {
            chosenPattern = LAB_MOVEMENTS.walk_4_desc4.variants[0].bars[0]
              .map(s => ({ ...s, rel: mod12(s.rel - 5) }));
          } else {
            chosenPattern = LAB_MOVEMENTS.walk_4_desc4.variants[2].bars[0]
              .map(s => ({ ...s, rel: mod12(s.rel - 5) }));
          }
        } else {
          chosenPattern = cat.descBars[0];
        }

        chosenPattern.forEach((step, sIdx) => {
          if (diff !== 5 && diff !== 7 && sIdx === 3 && diff !== 0) {
            out.push({ rel: subRoot, type: subType, beats: 1, rhythmTag: '4t', tag: 'Sub7→', motion: 'Semitono Desc', tech: 'Desarrollo + Sub7 al Destino', exp: 'Aplica el desarrollo descendente y enlaza por sustituto tritonal con el acorde de llegada.', vl: subType === '7b5' ? '6ª cuerda X7(b5).' : '5ª cuerda X7(9).' });
          } else {
            out.push({ ...step, rel: mod12(c.rel + step.rel), beats: 1, rhythmTag: '4t' });
          }
        });
      });

      result[bIdx] = out;
      bIdx++;
    }

    // Preserve Real-Book repeat barlines & Casilla 1./2. metadata on every developed bar
    for (let i = 0; i < result.length; i++) {
      const srcFirst = level0Bars[i] && level0Bars[i][0];
      const dstFirst = result[i] && result[i][0];
      if (srcFirst && dstFirst) {
        if (srcFirst.repeatStart) dstFirst.repeatStart = true;
        if (srcFirst.repeatEnd) dstFirst.repeatEnd = true;
        if (srcFirst.voltaNum) dstFirst.voltaNum = srcFirst.voltaNum;
        if (srcFirst.voltaStart) dstFirst.voltaStart = true;
        if (srcFirst.navTag && !dstFirst.navTag) dstFirst.navTag = srcFirst.navTag;
      }
    }

    return result;
  }

  function rawTuplesToBars(tuples, name, keyLabel) {
    return tuples.map(bar => bar.map(([rel, type, beats, tag]) => ({
      rel,
      type,
      beats,
      tag: tag || '',
      motion: 'Original',
      tech: 'Nivel 0: Armonía Original',
      exp: `Progresión original de ${name} en tono real (${keyLabel}).`,
      vl: 'Posición fundamental.'
    })));
  }

  const CUSTOM_BRIDGES = {
    autumn: [
      // B (8 bars)
      [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']], [[9,'m7',4,'VIm7']], [[9,'m7',4,'VIm7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[5,'maj7',4,'IVMaj7']],
      // C (8 bars)
      [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']], [[9,'m7',2,'VIm7'],[7,'7',2,'V7/IV']], [[5,'maj7',2,'IVMaj7'],[4,'7alt',2,'III7alt']],
      [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']], [[9,'m7',4,'VIm7']], [[9,'m7',4,'VIm7']]
    ],
    rhythm: [
      [[4,'7',4,'III7']], [[4,'7',4,'III7']], [[9,'7',4,'VI7']], [[9,'7',4,'VI7']],
      [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[7,'7',4,'V7']], [[7,'7',4,'V7']]
    ],
    anthropology: [
      [[4,'7',4,'III7']], [[4,'7',4,'III7']], [[9,'7',4,'VI7']], [[9,'7',4,'VI7']],
      [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[7,'7',4,'V7']], [[7,'7',4,'V7']]
    ],
    oleo: [
      [[4,'7',4,'III7']], [[4,'7',4,'III7']], [[9,'7',4,'VI7']], [[9,'7',4,'VI7']],
      [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[7,'7',4,'V7']], [[7,'7',4,'V7']]
    ],
    ipanema: [
      [[1,'maj7',4,'bIIMaj7']], [[1,'maj7',4,'bIIMaj7']], [[6,'7',4,'bV7']], [[6,'7',4,'bV7']],
      [[2,'m7',4,'IIm7']], [[2,'m7',4,'IIm7']], [[10,'7',4,'bVII7']], [[10,'7',4,'bVII7']],
      [[4,'m7',4,'IIIm7']], [[4,'m7',4,'IIIm7']], [[3,'7',4,'bIII7']], [[3,'7',4,'bIII7']],
      [[2,'m7',4,'IIm7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[7,'7',4,'V7']]
    ],
    take_a_train: [
      [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']],
      [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
    ],
    satin_doll: [
      [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']], [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']],
      [[9,'m7',4,'VIm7']], [[2,'7',4,'II7']], [[7,'7',4,'V7']], [[7,'7',4,'V7']]
    ],
    blue_bossa: [
      [[3,'m7',4,'bIIIm7']], [[8,'7',4,'bVI7']], [[1,'maj7',4,'bIIMaj7']], [[1,'maj7',4,'bIIMaj7']],
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]
    ],
    misty: [
      [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']], [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']],
      [[6,'m7b5',2,'#IVø'],[11,'7alt',2,'VII7alt']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ],
    body_and_soul: [
      [[1,'maj7',4,'bIIMaj7']], [[3,'m7',2,'bIIIm7'],[8,'7',2,'bVI7']], [[1,'maj7',4,'bIIMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[3,'m7',4,'bIIIm7']], [[8,'7',4,'bVI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ],
    softly_as_in_a_morning: [
      [[3,'maj7',4,'bIIIMaj7']], [[0,'7alt',4,'I7alt']], [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']],
      [[3,'maj7',4,'bIIIMaj7']], [[0,'7alt',4,'I7alt']], [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']]
    ],
    wave: [
      [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']], [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']],
      [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']], [[3,'maj7',4,'bIIIMaj7']], [[7,'7',4,'V7']]
    ],
    lady_bird: [
      [[8,'maj7',4,'bVIMaj7']], [[8,'maj7',4,'bVIMaj7']], [[9,'m7',4,'VIm7']], [[2,'7',4,'II7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',2,'IMaj7'],[3,'maj7',2,'bIIIMaj7']], [[8,'maj7',2,'bVIMaj7'],[1,'maj7',2,'bIIMaj7']]
    ],
    black_orpheus: [
      [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']], [[3,'maj7',4,'bIIIMaj7']], [[8,'maj7',4,'bVIMaj7']],
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]
    ]
  };

  // Authentic complete Real-Book forms for non-AABA (ABAC / Through-composed / 12-bar) standards
  const FULL_CUSTOM_FORMS = {
    solar: [
      [[0,'mMaj7',4,'ImMaj7']], [[0,'m7',4,'Im7']], [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']],
      [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']], [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']],
      [[3,'maj7',4,'bIIIMaj7']], [[3,'m7',2,'bIIIm7'],[8,'7',2,'bVI7']], [[1,'maj7',4,'bIIMaj7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]
    ],
    all_of_me: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[4,'7',4,'III7']], [[4,'7',4,'III7']],
      [[9,'7',4,'VI7']], [[9,'7',4,'VI7']], [[2,'m7',4,'IIm7']], [[2,'m7',4,'IIm7']],
      [[4,'7',4,'III7']], [[4,'7',4,'III7']], [[9,'m7',4,'VIm7']], [[9,'m7',4,'VIm7']],
      [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']],
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[4,'7',4,'III7']], [[4,'7',4,'III7']],
      [[9,'7',4,'VI7']], [[9,'7',4,'VI7']], [[2,'m7',4,'IIm7']], [[2,'m7',4,'IIm7']],
      [[5,'maj7',4,'IVMaj7']], [[5,'m7',4,'IVm7']], [[4,'m7',4,'IIIm7']], [[9,'7',4,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ],
    fly_me: [
      [[9,'m7',4,'VIm7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']],
      [[5,'maj7',4,'IVMaj7']], [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']], [[9,'m7',2,'VIm7'],[9,'7',2,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[11,'m7b5',2,'VIIø'],[4,'7alt',2,'III7alt']],
      [[9,'m7',4,'VIm7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']],
      [[5,'maj7',4,'IVMaj7']], [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']], [[9,'m7',2,'VIm7'],[9,'7',2,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[4,'m7',4,'IIIm7']], [[9,'7',4,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[11,'m7b5',2,'VIIø'],[4,'7alt',2,'III7alt']]
    ],
    there_will_never: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']],
      [[9,'m7',4,'VIm7']], [[9,'m7',4,'VIm7']], [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']],
      [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[0,'maj7',4,'IMaj7']], [[9,'m7',4,'VIm7']],
      [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']],
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']],
      [[9,'m7',4,'VIm7']], [[9,'m7',4,'VIm7']], [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']],
      [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[0,'maj7',2,'IMaj7'],[9,'m7',2,'VIm7']], [[2,'7',4,'II7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ],
    all_the_things: [
      [[9,'m7',4,'VIm7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']],
      [[5,'maj7',4,'IVMaj7']], [[11,'7',4,'VII7']], [[4,'maj7',4,'IIIMaj7']], [[4,'maj7',4,'IIIMaj7']],
      [[4,'m7',4,'IIIm7']], [[9,'m7',4,'VIm7']], [[2,'7',4,'II7']], [[7,'maj7',4,'VMaj7']],
      [[0,'maj7',4,'IMaj7']], [[6,'7',4,'#IV7']], [[11,'maj7',4,'VIIMaj7']], [[11,'maj7',4,'VIIMaj7']],
      [[1,'m7',4,'bIIm7']], [[6,'7',4,'#IV7']], [[11,'maj7',4,'VIIMaj7']], [[11,'maj7',4,'VIIMaj7']],
      [[10,'m7',4,'bVIIm7']], [[3,'7',4,'bIII7']], [[8,'maj7',4,'bVIMaj7']], [[4,'7alt',4,'III7alt']],
      [[9,'m7',4,'VIm7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']],
      [[5,'maj7',4,'IVMaj7']], [[5,'m7',4,'IVm7']], [[4,'m7',4,'IIIm7']], [[3,'dim7',4,'bIII°7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[7,'7alt',4,'V7alt']]
    ],
    stella: [
      [[6,'m7b5',4,'#IVø']], [[11,'7alt',4,'VII7alt']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']],
      [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']], [[5,'maj7',4,'IVMaj7']], [[10,'7',4,'bVII7']],
      [[0,'maj7',4,'IMaj7']], [[6,'m7b5',2,'#IVø'],[11,'7alt',2,'VII7alt']], [[4,'m7',4,'IIIm7']], [[0,'m7',2,'Im7'],[5,'7',2,'IV7']],
      [[7,'maj7',4,'VMaj7']], [[6,'m7b5',2,'#IVø'],[11,'7alt',2,'VII7alt']], [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']],
      [[9,'7alt',4,'VI7alt']], [[9,'7alt',4,'VI7alt']], [[2,'m7',4,'IIm7']], [[2,'m7',4,'IIm7']],
      [[10,'7',4,'bVII7']], [[10,'7',4,'bVII7']], [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']],
      [[6,'m7b5',4,'#IVø']], [[11,'7alt',4,'VII7alt']], [[4,'m7b5',4,'IIIø']], [[9,'7alt',4,'VI7alt']],
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]
    ],
    beautiful_love: [
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']],
      [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']], [[3,'maj7',4,'bIIIMaj7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']],
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']],
      [[8,'7',4,'bVI7']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']],
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[8,'7',4,'bVI7']],
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]
    ]
  };

  const SHORT_16_FORM = new Set(['blue_bossa', 'solar', 'lady_bird', 'black_orpheus', 'summertime', 'recorda_me', 'airegin', 'so_danco_samba']);

  // Authentic 1st & 2nd Endings (Casilla 1. turnaround vs Casilla 2. resolution/setup to Bridge)
  const CUSTOM_VOLTAS = {
    rhythm: {
      v1: [[[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]]
    },
    anthropology: {
      v1: [[[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]]
    },
    oleo: {
      v1: [[[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]]
    },
    take_a_train: {
      v1: [[[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']]]
    },
    satin_doll: {
      v1: [[[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]]
    },
    misty: {
      v1: [[[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]]
    },
    ipanema: {
      v1: [[[0,'maj7',4,'IMaj7']], [[1,'7',4,'bII7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]]
    },
    body_and_soul: {
      v1: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',2,'IMaj7'],[9,'7',2,'VI7']]],
      v2: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]]
    },
    softly_as_in_a_morning: {
      v1: [[[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]],
      v2: [[[0,'m7',4,'Im7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']]]
    },
    wave: {
      v1: [[[2,'7',4,'II7']], [[7,'7',4,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']]]
    },
    confirmation: {
      v1: [[[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]],
      v2: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]]
    },
    honeysuckle: {
      v1: [[[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']]]
    },
    yardbird: {
      v1: [[[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[6,'m7b5',2,'#IVø'],[11,'7alt',2,'VII7alt']]]
    },
    on_green_dolphin: {
      v1: [[[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]]
    },
    sweet_georgia: {
      v1: [[[0,'maj7',4,'IMaj7']], [[9,'7',4,'VI7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]]
    },
    bye_bye_blackbird: {
      v1: [[[2,'7',4,'II7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]]
    },
    it_could_happen: {
      v1: [[[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]],
      v2: [[[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]]
    },
    scrapple: {
      v1: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]],
      v2: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']]]
    },
    joy_spring: {
      v1: [[[3,'m7',2,'bIIIm7'],[8,'7',2,'bVI7']], [[1,'maj7',4,'bIIMaj7']]],
      v2: [[[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]]
    }
  };

  // Authentic ABAC Real-Book forms written compactly with |: A (8c) + 1. B (8c) :| 2. C (8c) = 24 visual bars (32 real bars!)
  const ABAC_VOLTA_FORMS = {
    all_of_me: {
      a: [
        [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[4,'7',4,'III7']], [[4,'7',4,'III7']],
        [[9,'7',4,'VI7']], [[9,'7',4,'VI7']], [[2,'m7',4,'IIm7']], [[2,'m7',4,'IIm7']]
      ],
      v1: [
        [[4,'7',4,'III7']], [[4,'7',4,'III7']], [[9,'m7',4,'VIm7']], [[9,'m7',4,'VIm7']],
        [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
      ],
      v2: [
        [[5,'maj7',4,'IVMaj7']], [[5,'m7',4,'IVm7']], [[4,'m7',4,'IIIm7']], [[9,'7',4,'VI7']],
        [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
      ]
    },
    fly_me: {
      a: [
        [[9,'m7',4,'VIm7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']],
        [[5,'maj7',4,'IVMaj7']], [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']], [[9,'m7',2,'VIm7'],[9,'7',2,'VI7']]
      ],
      v1: [
        [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']],
        [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[11,'m7b5',2,'VIIø'],[4,'7alt',2,'III7alt']]
      ],
      v2: [
        [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[4,'m7',4,'IIIm7']], [[9,'7',4,'VI7']],
        [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[11,'m7b5',2,'VIIø'],[4,'7alt',2,'III7alt']]
      ]
    },
    there_will_never: {
      a: [
        [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']],
        [[9,'m7',4,'VIm7']], [[9,'m7',4,'VIm7']], [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']]
      ],
      v1: [
        [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[0,'maj7',4,'IMaj7']], [[9,'m7',4,'VIm7']],
        [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
      ],
      v2: [
        [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[0,'maj7',2,'IMaj7'],[9,'m7',2,'VIm7']], [[2,'7',4,'II7']],
        [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
      ]
    }
  };

  function buildFullChorus(id, aBars, name, keyLabel) {
    if (ABAC_VOLTA_FORMS[id]) {
      const def = ABAC_VOLTA_FORMS[id];
      const partA = rawTuplesToBars(def.a, name, keyLabel);
      const partV1 = rawTuplesToBars(def.v1, name, keyLabel);
      const partV2 = rawTuplesToBars(def.v2, name, keyLabel);
      partA[0][0].repeatStart = true;
      partA[0][0].navTag = '|: Sección A';
      partV1.forEach((b, i) => { b[0].voltaNum = 1; if (i === 0) { b[0].voltaStart = true; b[0].navTag = '1. Sección B'; } });
      partV1[partV1.length - 1][0].repeatEnd = true;
      partV2.forEach((b, i) => { b[0].voltaNum = 2; if (i === 0) { b[0].voltaStart = true; b[0].navTag = '2. Final C'; } });
      return [...partA, ...partV1, ...partV2]; // 24 visual bars = 32 real bars!
    }
    if (FULL_CUSTOM_FORMS[id]) {
      return rawTuplesToBars(FULL_CUSTOM_FORMS[id], name, keyLabel);
    }
    if (aBars.length >= 12) return aBars; // 12-bar blues already complete
    const cloneBars = (arr) => arr.map(bar => bar.map(c => ({ ...c })));
    const isMinor = (keyLabel || '').includes('m') && !(keyLabel || '').includes('/');

    const defaultBridgeTuples = isMinor ? [
      [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']], [[3,'maj7',4,'bIIIMaj7']], [[3,'maj7',4,'bIIIMaj7']],
      [[8,'maj7',4,'bVIMaj7']], [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[7,'7alt',4,'V7alt']]
    ] : [
      [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']], [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[4,'m7',4,'IIIm7']], [[9,'7',4,'VI7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
    ];

    const bridgeBars = rawTuplesToBars(CUSTOM_BRIDGES[id] || defaultBridgeTuples, name, keyLabel);

    // Compact Real-Book form with REAL repeat barlines (|: A :|) AND authentic Casilla 1. / 2. when ending changes!
    const markSimpleRepeatA = (barsArr) => {
      const copy = cloneBars(barsArr);
      if (copy.length >= 2) {
        copy[0][0].repeatStart = true;
        copy[0][0].navTag = '|: A (×2)';
        copy[copy.length - 1][0].repeatEnd = true;
        copy[copy.length - 1][0].navTag = ':|';
      }
      return copy;
    };

    if (id === 'autumn') {
      const repA = markSimpleRepeatA(aBars);
      const bCopy = cloneBars(bridgeBars);
      if (bCopy[0] && bCopy[0][0]) bCopy[0][0].navTag = 'Sección B';
      if (bCopy[8] && bCopy[8][0]) bCopy[8][0].navTag = 'Sección C';
      return [...repA, ...bCopy]; // 24 visual bars (|: A x2 :| B C = 32 real bars!)
    }
    if (SHORT_16_FORM.has(id) || aBars.length === 4) {
      const aCopy = cloneBars(aBars);
      const bCopy = cloneBars(bridgeBars);
      if (aCopy[0] && aCopy[0][0]) aCopy[0][0].navTag = 'Sección A';
      if (bCopy[0] && bCopy[0][0]) bCopy[0][0].navTag = 'Sección B';
      return [...aCopy, ...bCopy]; // 16 bars
    }

    // Check if this AABA standard has different 1st & 2nd endings (explicit in CUSTOM_VOLTAS, or last bar of A is a turnaround)
    const explicitVolta = CUSTOM_VOLTAS[id];
    const lastBarA = aBars[aBars.length - 1] || [];
    const lastChordA = lastBarA[lastBarA.length - 1];
    const endsWithTurnaround = Boolean(lastChordA && (lastChordA.rel !== 0 || lastChordA.type === '7' || lastChordA.type === '7alt'));

    if (aBars.length === 8 && (explicitVolta || endsWithTurnaround)) {
      const bodyA = cloneBars(aBars.slice(0, 6));
      bodyA[0][0].repeatStart = true;
      bodyA[0][0].navTag = '|: Sección A';

      const v1Bars = explicitVolta
        ? rawTuplesToBars(explicitVolta.v1, name, keyLabel)
        : cloneBars(aBars.slice(6, 8));
      v1Bars.forEach((b, i) => {
        b[0].voltaNum = 1;
        if (i === 0) { b[0].voltaStart = true; b[0].navTag = '1.'; }
      });
      v1Bars[v1Bars.length - 1][0].repeatEnd = true;

      const v2Bars = explicitVolta
        ? rawTuplesToBars(explicitVolta.v2, name, keyLabel)
        : [
            ...cloneBars([aBars[6]]),
            ...rawTuplesToBars([[[0, isMinor ? 'm7' : 'maj7', 4, isMinor ? 'Im7' : 'IMaj7']]], name, keyLabel)
          ];
      v2Bars.forEach((b, i) => {
        b[0].voltaNum = 2;
        if (i === 0) { b[0].voltaStart = true; b[0].navTag = '2.'; }
      });

      const bCopy = cloneBars(bridgeBars);
      if (bCopy[0] && bCopy[0][0]) bCopy[0][0].navTag = 'Puente B';

      // Final A uses the clean resolution ending (or original turnaround if custom)
      const aLastBody = cloneBars(aBars.slice(0, 6));
      const aLastEnd = explicitVolta ? rawTuplesToBars(explicitVolta.v1, name, keyLabel) : cloneBars(aBars.slice(6, 8));
      const aLast = [...aLastBody, ...aLastEnd];
      if (aLast[0] && aLast[0][0]) aLast[0][0].navTag = 'Sección A (Final)';
      return [...bodyA, ...v1Bars, ...v2Bars, ...bCopy, ...aLast]; // 26 visual bars = 32 real bars!
    }

    // Standard A-A-B-A chorus where both A endings are identical (|: A (x2) :| + B + A)
    const repA = markSimpleRepeatA(aBars);
    const bCopy = cloneBars(bridgeBars);
    const aLast = cloneBars(aBars);
    if (bCopy[0] && bCopy[0][0]) bCopy[0][0].navTag = 'Puente B';
    if (aLast[0] && aLast[0][0]) aLast[0][0].navTag = 'Sección A';
    return [...repA, ...bCopy, ...aLast];
  }

  function registerStandard(id, { name, styleGroup, defaultKey, keyLabel, defaultStyle, defaultBpm, bars }) {
    const kLbl = keyLabel || noteName(defaultKey);
    const aBars = rawTuplesToBars(bars, name, kLbl);
    const fullLevel0 = buildFullChorus(id, aBars, name, kLbl);
    PROGRESSIONS[id] = {
      name,
      styleGroup,
      defaultKey,
      keyLabel: kLbl,
      defaultStyle,
      defaultBpm,
      levels: {
        0: fullLevel0,
        1: developStandardBars(fullLevel0, 1),
        2: developStandardBars(fullLevel0, 2),
        3: developStandardBars(fullLevel0, 3)
      }
    };
  }

  // Ensure original key labels, accurate BPMs, and FULL chorus forms on the 8 hand-crafted standards
  PROGRESSIONS.blues.keyLabel = 'F';
  PROGRESSIONS.blues.defaultBpm = 120;
  PROGRESSIONS.autumn.keyLabel = 'Gm / Bb';
  PROGRESSIONS.autumn.defaultBpm = 132;
  PROGRESSIONS.autumn.levels[0] = buildFullChorus('autumn', PROGRESSIONS.autumn.levels[0], PROGRESSIONS.autumn.name, 'Gm / Bb');
  PROGRESSIONS.rhythm.keyLabel = 'Bb';
  PROGRESSIONS.rhythm.defaultBpm = 196;
  PROGRESSIONS.rhythm.levels[0] = buildFullChorus('rhythm', PROGRESSIONS.rhythm.levels[0], PROGRESSIONS.rhythm.name, 'Bb');
  PROGRESSIONS.iivi_major.keyLabel = 'C';
  PROGRESSIONS.iivi_major.defaultBpm = 168;
  PROGRESSIONS.iivi_major.levels[0] = buildFullChorus('iivi_major', PROGRESSIONS.iivi_major.levels[0], PROGRESSIONS.iivi_major.name, 'C');
  PROGRESSIONS.ipanema.keyLabel = 'F';
  PROGRESSIONS.ipanema.defaultBpm = 128;
  PROGRESSIONS.ipanema.levels[0] = buildFullChorus('ipanema', PROGRESSIONS.ipanema.levels[0], PROGRESSIONS.ipanema.name, 'F');
  PROGRESSIONS.bossa_turn.keyLabel = 'F';
  PROGRESSIONS.bossa_turn.defaultBpm = 118;
  PROGRESSIONS.bossa_turn.levels[0] = buildFullChorus('bossa_turn', PROGRESSIONS.bossa_turn.levels[0], PROGRESSIONS.bossa_turn.name, 'F');
  PROGRESSIONS.iivi_minor.keyLabel = 'Cm';
  PROGRESSIONS.iivi_minor.defaultBpm = 72;
  PROGRESSIONS.iivi_minor.levels[0] = buildFullChorus('iivi_minor', PROGRESSIONS.iivi_minor.levels[0], PROGRESSIONS.iivi_minor.name, 'Cm');
  PROGRESSIONS.minor_blues.keyLabel = 'Cm';
  PROGRESSIONS.minor_blues.defaultBpm = 144;

  // ── 18 ADDITIONAL SWING & BLUES STANDARDS (Total = 20) ──
  registerStandard('all_of_me', {
    name: 'All of Me', styleGroup: 'Swing & Blues', defaultKey: 0, keyLabel: 'C', defaultStyle: 'swing', defaultBpm: 130,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[4,'7',4,'III7']], [[4,'7',4,'III7']],
      [[9,'7',4,'VI7']], [[9,'7',4,'VI7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('fly_me', {
    name: 'Fly Me to the Moon', styleGroup: 'Swing & Blues', defaultKey: 0, keyLabel: 'C', defaultStyle: 'swing', defaultBpm: 126,
    bars: [
      [[9,'m7',4,'VIm7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']],
      [[5,'maj7',4,'IVMaj7']], [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']], [[9,'m7',2,'VIm7'],[9,'7',2,'VI7']]
    ]
  });
  registerStandard('take_a_train', {
    name: 'Take the "A" Train', styleGroup: 'Swing & Blues', defaultKey: 0, keyLabel: 'C', defaultStyle: 'swing', defaultBpm: 160,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[2,'7b5',4,'II7(#11)']], [[2,'7b5',4,'II7(#11)']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('satin_doll', {
    name: 'Satin Doll', styleGroup: 'Swing & Blues', defaultKey: 0, keyLabel: 'C', defaultStyle: 'swing', defaultBpm: 118,
    bars: [
      [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']],
      [[9,'m7',2,'VIm7'],[2,'7',2,'II7']], [[8,'m7',2,'bVIm7'],[1,'7',2,'bII7']],
      [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('all_the_things', {
    name: 'All the Things You Are', styleGroup: 'Swing & Blues', defaultKey: 8, keyLabel: 'Ab', defaultStyle: 'swing', defaultBpm: 144,
    bars: [
      [[9,'m7',4,'VIm7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']],
      [[5,'maj7',4,'IVMaj7']], [[11,'7',4,'V7/III']], [[4,'maj7',4,'IIIMaj7']], [[4,'maj7',4,'IIIMaj7']]
    ]
  });
  registerStandard('there_will_never', {
    name: 'There Will Never Be Another You', styleGroup: 'Swing & Blues', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'swing', defaultBpm: 152,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[2,'m7b5',4,'IIø/VI']], [[7,'7alt',4,'V7/VI']],
      [[9,'m7',4,'VIm7']], [[9,'m7',4,'VIm7']], [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']]
    ]
  });
  registerStandard('on_green_dolphin', {
    name: 'On Green Dolphin Street', styleGroup: 'Swing & Blues', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'swing', defaultBpm: 148,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']],
      [[2,'7',4,'II7/I']], [[1,'maj7',4,'bIIMaj7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('stella', {
    name: 'Stella by Starlight', styleGroup: 'Swing & Blues', defaultKey: 10, keyLabel: 'Bb', defaultStyle: 'swing', defaultBpm: 136,
    bars: [
      [[6,'m7b5',4,'#IVø']], [[11,'7alt',4,'VII7alt']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']],
      [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']], [[0,'maj7',4,'IMaj7']], [[5,'maj7',4,'IVMaj7']]
    ]
  });
  registerStandard('solar', {
    name: 'Solar (Miles Davis)', styleGroup: 'Swing & Blues', defaultKey: 0, keyLabel: 'Cm', defaultStyle: 'swing', defaultBpm: 148,
    bars: [
      [[0,'mMaj7',4,'ImMaj7']], [[0,'m7',4,'Im7']], [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']],
      [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[3,'maj7',4,'bIIIMaj7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]
    ]
  });
  registerStandard('tenor_madness', {
    name: 'Tenor Madness (Bb Blues)', styleGroup: 'Swing & Blues', defaultKey: 10, keyLabel: 'Bb', defaultStyle: 'swing', defaultBpm: 156,
    bars: [
      [[0,'7',4,'I7']], [[5,'7',4,'IV7']], [[0,'7',4,'I7']], [[0,'7',4,'I7']],
      [[5,'7',4,'IV7']], [[6,'dim7',4,'#IV°7']], [[0,'7',4,'I7']], [[9,'7',4,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'7',2,'I7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('freddie_freeloader', {
    name: 'Freddie Freeloader (Kind of Blue)', styleGroup: 'Swing & Blues', defaultKey: 10, keyLabel: 'Bb', defaultStyle: 'swing', defaultBpm: 122,
    bars: [
      [[0,'7',4,'I7']], [[0,'7',4,'I7']], [[0,'7',4,'I7']], [[0,'7',4,'I7']],
      [[5,'7',4,'IV7']], [[5,'7',4,'IV7']], [[0,'7',4,'I7']], [[0,'7',4,'I7']],
      [[7,'7',4,'V7']], [[5,'7',4,'IV7']], [[10,'7',4,'bVII7']], [[10,'7',4,'bVII7']]
    ]
  });
  registerStandard('c_jam_blues', {
    name: 'C Jam Blues (Duke Ellington)', styleGroup: 'Swing & Blues', defaultKey: 0, keyLabel: 'C', defaultStyle: 'swing', defaultBpm: 136,
    bars: [
      [[0,'7',4,'I7']], [[5,'7',4,'IV7']], [[0,'7',4,'I7']], [[0,'7',4,'I7']],
      [[5,'7',4,'IV7']], [[5,'7',4,'IV7']], [[0,'7',4,'I7']], [[9,'7',4,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'7',4,'I7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('bags_groove', {
    name: 'Bags\' Groove (Milt Jackson)', styleGroup: 'Swing & Blues', defaultKey: 5, keyLabel: 'F', defaultStyle: 'swing', defaultBpm: 124,
    bars: [
      [[0,'7',4,'I7']], [[5,'7',4,'IV7']], [[0,'7',4,'I7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']],
      [[5,'7',4,'IV7']], [[5,'7',4,'IV7']], [[0,'7',4,'I7']], [[9,'7',4,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'7',2,'I7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('sweet_georgia', {
    name: 'Sweet Georgia Brown', styleGroup: 'Swing & Blues', defaultKey: 8, keyLabel: 'Ab', defaultStyle: 'swing', defaultBpm: 172,
    bars: [
      [[9,'7',4,'VI7']], [[9,'7',4,'VI7']], [[2,'7',4,'II7']], [[2,'7',4,'II7']],
      [[7,'7',4,'V7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('honeysuckle', {
    name: 'Honeysuckle Rose', styleGroup: 'Swing & Blues', defaultKey: 5, keyLabel: 'F', defaultStyle: 'swing', defaultBpm: 142,
    bars: [
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']],
      [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('bye_bye_blackbird', {
    name: 'Bye Bye Blackbird', styleGroup: 'Swing & Blues', defaultKey: 5, keyLabel: 'F', defaultStyle: 'swing', defaultBpm: 132,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']],
      [[0,'maj7',4,'IMaj7']], [[9,'m7',4,'VIm7']], [[2,'7',4,'II7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('it_could_happen', {
    name: 'It Could Happen to You', styleGroup: 'Swing & Blues', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'swing', defaultBpm: 138,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[2,'m7b5',2,'IIø/III'],[7,'7alt',2,'V7/III']], [[4,'m7',4,'IIIm7']], [[6,'m7b5',2,'#IVø'],[11,'7alt',2,'VII7alt']],
      [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('days_of_wine', {
    name: 'Days of Wine and Roses', styleGroup: 'Swing & Blues', defaultKey: 5, keyLabel: 'F', defaultStyle: 'swing', defaultBpm: 136,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[10,'7',4,'bVII7']], [[4,'m7',4,'IIIm7']], [[9,'7',4,'VI7']],
      [[2,'m7',4,'IIm7']], [[2,'m7',4,'IIm7']], [[10,'m7',4,'bVIIm7']], [[3,'7',4,'bIII7']]
    ]
  });

  // ── 18 ADDITIONAL BEBOP STANDARDS (Total = 20) ──
  registerStandard('confirmation', {
    name: 'Confirmation (Charlie Parker)', styleGroup: 'Bebop', defaultKey: 5, keyLabel: 'F', defaultStyle: 'bebop', defaultBpm: 204,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[11,'m7b5',2,'VIIø'],[4,'7alt',2,'III7alt']],
      [[9,'m7',2,'VIm7'],[2,'7',2,'II7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']],
      [[5,'7',4,'IV7']], [[2,'7',4,'II7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('donna_lee', {
    name: 'Donna Lee (Charlie Parker)', styleGroup: 'Bebop', defaultKey: 8, keyLabel: 'Ab', defaultStyle: 'bebop', defaultBpm: 220,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[9,'7',4,'VI7']], [[2,'7',4,'II7']], [[2,'7',4,'II7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']]
    ]
  });
  registerStandard('ornithology', {
    name: 'Ornithology (Charlie Parker)', styleGroup: 'Bebop', defaultKey: 7, keyLabel: 'G', defaultStyle: 'bebop', defaultBpm: 192,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[0,'m7',4,'Im7']], [[5,'7',4,'IV7']],
      [[10,'maj7',4,'bVIIMaj7']], [[10,'maj7',4,'bVIIMaj7']], [[10,'m7',4,'bVIIm7']], [[3,'7',4,'bIII7']]
    ]
  });
  registerStandard('scrapple', {
    name: 'Scrapple from the Apple', styleGroup: 'Bebop', defaultKey: 5, keyLabel: 'F', defaultStyle: 'bebop', defaultBpm: 188,
    bars: [
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']],
      [[0,'maj7',2,'IMaj7'],[5,'7',2,'IV7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('yardbird', {
    name: 'Yardbird Suite', styleGroup: 'Bebop', defaultKey: 0, keyLabel: 'C', defaultStyle: 'bebop', defaultBpm: 176,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[0,'maj7',2,'IMaj7'],[10,'7',2,'bVII7']], [[9,'7',4,'VI7']],
      [[2,'7',4,'II7']], [[7,'7',4,'V7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('anthropology', {
    name: 'Anthropology (Rhythm Changes)', styleGroup: 'Bebop', defaultKey: 10, keyLabel: 'Bb', defaultStyle: 'bebop', defaultBpm: 224,
    bars: [
      [[0,'maj7',2,'IMaj7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[5,'m7',2,'Vm7/IV'],[0,'7',2,'I7']], [[5,'maj7',2,'IVMaj7'],[6,'dim7',2,'#IV°7']],
      [[0,'maj7',2,'IMaj7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('oleo', {
    name: 'Oleo (Sonny Rollins)', styleGroup: 'Bebop', defaultKey: 10, keyLabel: 'Bb', defaultStyle: 'bebop', defaultBpm: 216,
    bars: [
      [[0,'maj7',2,'IMaj7'],[9,'m7',2,'VIm7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[0,'maj7',2,'IMaj7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[0,'7',4,'I7']], [[5,'maj7',2,'IVMaj7'],[5,'m7',2,'IVm7']],
      [[0,'maj7',2,'IMaj7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('cherokee', {
    name: 'Cherokee (Ray Noble)', styleGroup: 'Bebop', defaultKey: 10, keyLabel: 'Bb', defaultStyle: 'bebop', defaultBpm: 236,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[5,'m7',4,'Vm7']], [[0,'7',4,'I7']],
      [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']], [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']]
    ]
  });
  registerStandard('joy_spring', {
    name: 'Joy Spring (Clifford Brown)', styleGroup: 'Bebop', defaultKey: 5, keyLabel: 'F', defaultStyle: 'bebop', defaultBpm: 184,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[3,'m7',2,'bIIIm7'],[8,'7',2,'bVI7']], [[1,'maj7',4,'bIIMaj7']]
    ]
  });
  registerStandard('a_night_in_tunisia', {
    name: 'A Night in Tunisia (Dizzy Gillespie)', styleGroup: 'Bebop', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'bebop', defaultBpm: 176,
    bars: [
      [[1,'7',4,'bII7']], [[0,'m7',4,'Im7']], [[1,'7',4,'bII7']], [[0,'m7',4,'Im7']],
      [[1,'7',4,'bII7']], [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']], [[0,'m7',4,'Im7']]
    ]
  });
  registerStandard('groovin_high', {
    name: 'Groovin\' High (Dizzy Gillespie)', styleGroup: 'Bebop', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'bebop', defaultBpm: 184,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[9,'m7',4,'VIm7']], [[2,'7',4,'II7']],
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']]
    ]
  });
  registerStandard('hot_house', {
    name: 'Hot House (Tadd Dameron)', styleGroup: 'Bebop', defaultKey: 0, keyLabel: 'C', defaultStyle: 'bebop', defaultBpm: 192,
    bars: [
      [[7,'m7b5',4,'Vø']], [[0,'7alt',4,'I7alt']], [[5,'m7',4,'IVm7']], [[5,'m7',4,'IVm7']],
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('blues_for_alice', {
    name: 'Blues for Alice (Bird Blues)', styleGroup: 'Bebop', defaultKey: 5, keyLabel: 'F', defaultStyle: 'bebop', defaultBpm: 164,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[11,'m7b5',2,'VIIø'],[4,'7alt',2,'III7alt']],
      [[9,'m7',2,'VIm7'],[2,'7',2,'II7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']],
      [[5,'7',4,'IV7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[3,'m7',2,'bIIIm7'],[8,'7',2,'bVI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',2,'IMaj7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('billies_bounce', {
    name: 'Billie\'s Bounce (Charlie Parker)', styleGroup: 'Bebop', defaultKey: 5, keyLabel: 'F', defaultStyle: 'bebop', defaultBpm: 160,
    bars: [
      [[0,'7',4,'I7']], [[5,'7',2,'IV7'],[6,'dim7',2,'#IV°7']], [[0,'7',4,'I7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']],
      [[5,'7',4,'IV7']], [[6,'dim7',4,'#IV°7']], [[0,'7',2,'I7'],[4,'m7',2,'IIIm7']], [[9,'7',4,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'7',2,'I7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('au_privave', {
    name: 'Au Privave (Charlie Parker)', styleGroup: 'Bebop', defaultKey: 5, keyLabel: 'F', defaultStyle: 'bebop', defaultBpm: 172,
    bars: [
      [[0,'7',4,'I7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'7',4,'I7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']],
      [[5,'7',4,'IV7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[0,'7',4,'I7']], [[9,'7',4,'VI7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'7',2,'I7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('airegin', {
    name: 'Airegin (Sonny Rollins)', styleGroup: 'Bebop', defaultKey: 5, keyLabel: 'Fm', defaultStyle: 'bebop', defaultBpm: 208,
    bars: [
      [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']], [[7,'7alt',4,'V7alt']], [[7,'7alt',4,'V7alt']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('four', {
    name: 'Four (Miles Davis)', styleGroup: 'Bebop', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'bebop', defaultBpm: 188,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[0,'m7',4,'Im7']], [[5,'7',4,'IV7']],
      [[2,'m7',4,'IIm7']], [[2,'m7',4,'IIm7']], [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']]
    ]
  });
  registerStandard('lady_bird', {
    name: 'Lady Bird (Tadd Dameron)', styleGroup: 'Bebop', defaultKey: 0, keyLabel: 'C', defaultStyle: 'bebop', defaultBpm: 176,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']],
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[10,'m7',4,'bVIIm7']], [[3,'7',4,'bIII7']]
    ]
  });

  // ── 18 ADDITIONAL BOSSA NOVA STANDARDS (Total = 20) ──
  registerStandard('blue_bossa', {
    name: 'Blue Bossa (Kenny Dorham)', styleGroup: 'Bossa Nova', defaultKey: 0, keyLabel: 'Cm', defaultStyle: 'bossa', defaultBpm: 136,
    bars: [
      [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']], [[5,'m7',4,'IVm7']], [[5,'m7',4,'IVm7']],
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']]
    ]
  });
  registerStandard('black_orpheus', {
    name: 'Black Orpheus (Manhã de Carnaval)', styleGroup: 'Bossa Nova', defaultKey: 9, keyLabel: 'Am', defaultStyle: 'bossa', defaultBpm: 124,
    bars: [
      [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']], [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']],
      [[0,'m7',4,'Im7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[3,'maj7',4,'bIIIMaj7']], [[6,'dim7',4,'#IV°7']]
    ]
  });
  registerStandard('corcovado', {
    name: 'Corcovado (Quiet Nights)', styleGroup: 'Bossa Nova', defaultKey: 0, keyLabel: 'C', defaultStyle: 'bossa', defaultBpm: 116,
    bars: [
      [[2,'7',4,'II7']], [[2,'7',4,'II7']], [[8,'dim7',4,'bVI°7']], [[8,'dim7',4,'bVI°7']],
      [[7,'m7',4,'Vm7']], [[0,'7',4,'I7']], [[5,'maj7',4,'IVMaj7']], [[5,'m7',4,'IVm7']]
    ]
  });
  registerStandard('desafinado', {
    name: 'Desafinado (A. C. Jobim)', styleGroup: 'Bossa Nova', defaultKey: 5, keyLabel: 'F', defaultStyle: 'bossa', defaultBpm: 130,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[2,'7b5',4,'II7(b5)']], [[2,'7b5',4,'II7(b5)']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[1,'7b5',4,'bII7(b5)']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('wave', {
    name: 'Wave (A. C. Jobim)', styleGroup: 'Bossa Nova', defaultKey: 2, keyLabel: 'D', defaultStyle: 'bossa', defaultBpm: 134,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[10,'dim7',4,'bVII°7']], [[9,'m7',4,'VIm7']], [[2,'7',4,'II7']],
      [[5,'maj7',4,'IVMaj7']], [[5,'m7',4,'IVm7']], [[0,'maj7',4,'IMaj7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('one_note_samba', {
    name: 'One Note Samba (Samba de Uma Nota Só)', styleGroup: 'Bossa Nova', defaultKey: 10, keyLabel: 'Bb', defaultStyle: 'bossa', defaultBpm: 144,
    bars: [
      [[2,'m7',4,'IIm7']], [[1,'7b5',4,'bII7(b5)']], [[0,'m7',4,'Im7']], [[11,'7b5',4,'VII7(b5)']],
      [[2,'m7',4,'IIm7']], [[1,'7b5',4,'bII7(b5)']], [[0,'maj7',4,'IMaj7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('meditation', {
    name: 'Meditation (Meditação)', styleGroup: 'Bossa Nova', defaultKey: 0, keyLabel: 'C', defaultStyle: 'bossa', defaultBpm: 112,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[11,'7',4,'VII7']], [[11,'7',4,'VII7']],
      [[0,'maj7',4,'IMaj7']], [[9,'7alt',4,'VI7alt']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('how_insensitive', {
    name: 'How Insensitive (Insensatez)', styleGroup: 'Bossa Nova', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'bossa', defaultBpm: 110,
    bars: [
      [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']], [[11,'dim7',4,'VII°7']], [[11,'dim7',4,'VII°7']],
      [[10,'maj7',4,'bVIIMaj7']], [[10,'maj7',4,'bVIIMaj7']], [[9,'7alt',4,'VI7alt']], [[0,'m7',4,'Im7']]
    ]
  });
  registerStandard('triste', {
    name: 'Triste (A. C. Jobim)', styleGroup: 'Bossa Nova', defaultKey: 9, keyLabel: 'A', defaultStyle: 'bossa', defaultBpm: 132,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[5,'maj7',4,'IVMaj7']], [[5,'maj7',4,'IVMaj7']],
      [[0,'maj7',4,'IMaj7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('chega_de_saudade', {
    name: 'Chega de Saudade (No More Blues)', styleGroup: 'Bossa Nova', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'bossa', defaultBpm: 138,
    bars: [
      [[0,'m7',4,'Im7']], [[2,'7',4,'II7']], [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']],
      [[0,'m7',4,'Im7']], [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']]
    ]
  });
  registerStandard('agua_de_beber', {
    name: 'Água de Beber (A. C. Jobim)', styleGroup: 'Bossa Nova', defaultKey: 9, keyLabel: 'Am', defaultStyle: 'bossa', defaultBpm: 132,
    bars: [
      [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']], [[0,'m7',4,'Im7']], [[5,'7',4,'IV7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'m7',4,'Im7']], [[7,'7alt',4,'V7alt']]
    ]
  });
  registerStandard('recorda_me', {
    name: 'Recorda Me (Joe Henderson)', styleGroup: 'Bossa Nova', defaultKey: 9, keyLabel: 'Am', defaultStyle: 'bossa', defaultBpm: 148,
    bars: [
      [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']],
      [[3,'m7',4,'bIIIm7']], [[3,'m7',4,'bIIIm7']], [[8,'7',4,'bVI7']], [[1,'maj7',4,'bIIMaj7']]
    ]
  });
  registerStandard('shadow_of_your_smile', {
    name: 'The Shadow of Your Smile', styleGroup: 'Bossa Nova', defaultKey: 7, keyLabel: 'G', defaultStyle: 'bossa', defaultBpm: 114,
    bars: [
      [[11,'m7b5',4,'VIIø']], [[4,'7alt',4,'III7alt']], [[9,'m7',4,'VIm7']], [[2,'7',4,'II7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[5,'maj7',4,'IVMaj7']]
    ]
  });
  registerStandard('so_danco_samba', {
    name: 'Só Danço Samba (Jazz \'n\' Samba)', styleGroup: 'Bossa Nova', defaultKey: 0, keyLabel: 'C', defaultStyle: 'bossa', defaultBpm: 146,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[2,'7',4,'II7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']],
      [[0,'maj7',4,'IMaj7']], [[2,'7',4,'II7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('once_i_loved', {
    name: 'Once I Loved (O Amor em Paz)', styleGroup: 'Bossa Nova', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'bossa', defaultBpm: 116,
    bars: [
      [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']], [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']],
      [[3,'maj7',4,'bIIIMaj7']], [[8,'maj7',4,'bVIMaj7']], [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']]
    ]
  });
  registerStandard('dindi', {
    name: 'Dindi (A. C. Jobim)', styleGroup: 'Bossa Nova', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'bossa', defaultBpm: 108,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[1,'maj7',4,'bIIMaj7']], [[0,'maj7',4,'IMaj7']], [[1,'maj7',4,'bIIMaj7']],
      [[0,'maj7',4,'IMaj7']], [[5,'maj7',4,'IVMaj7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('little_boat', {
    name: 'Little Boat (O Barquinho)', styleGroup: 'Bossa Nova', defaultKey: 10, keyLabel: 'Bb', defaultStyle: 'bossa', defaultBpm: 126,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[0,'m7',4,'Im7']], [[5,'7',4,'IV7']],
      [[10,'maj7',4,'bVIIMaj7']], [[10,'maj7',4,'bVIIMaj7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']]
    ]
  });
  registerStandard('watch_what_happens', {
    name: 'Watch What Happens (Michel Legrand)', styleGroup: 'Bossa Nova', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'bossa', defaultBpm: 128,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[0,'maj7',4,'IMaj7']]
    ]
  });

  // ── 18 ADDITIONAL BALLAD & MINOR JAZZ STANDARDS (Total = 20) ──
  registerStandard('misty', {
    name: 'Misty (Erroll Garner)', styleGroup: 'Ballad & Menor', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'ballad', defaultBpm: 66,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']], [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[0,'maj7',2,'IMaj7'],[9,'m7',2,'VIm7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('body_and_soul', {
    name: 'Body and Soul', styleGroup: 'Ballad & Menor', defaultKey: 1, keyLabel: 'Db', defaultStyle: 'ballad', defaultBpm: 64,
    bars: [
      [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[2,'m7',2,'IIm7'],[5,'7',2,'IV7']],
      [[5,'maj7',2,'IVMaj7'],[8,'7',2,'bVI7']], [[4,'m7',2,'IIIm7'],[3,'dim7',2,'bIII°7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',2,'IMaj7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('round_midnight', {
    name: '\'Round Midnight (Thelonious Monk)', styleGroup: 'Ballad & Menor', defaultKey: 3, keyLabel: 'Ebm', defaultStyle: 'ballad', defaultBpm: 62,
    bars: [
      [[0,'m7',2,'Im7'],[9,'m7b5',2,'VIø']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[0,'m7',2,'Im7'],[8,'7',2,'bVI7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']],
      [[3,'m7',2,'bIIIm7'],[8,'7',2,'bVI7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']], [[0,'m7',4,'Im7']]
    ]
  });
  registerStandard('my_funny_valentine', {
    name: 'My Funny Valentine', styleGroup: 'Ballad & Menor', defaultKey: 0, keyLabel: 'Cm', defaultStyle: 'ballad', defaultBpm: 68,
    bars: [
      [[0,'m7',4,'Im7']], [[0,'mMaj7',4,'ImMaj7']], [[0,'m7',4,'Im7']], [[0,'m7/5',4,'Im6']],
      [[8,'maj7',4,'bVIMaj7']], [[5,'m7',4,'IVm7']], [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']]
    ]
  });
  registerStandard('in_a_sentimental_mood', {
    name: 'In a Sentimental Mood (Duke Ellington)', styleGroup: 'Ballad & Menor', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'ballad', defaultBpm: 66,
    bars: [
      [[0,'m7',2,'Im7'],[0,'mMaj7',2,'ImMaj7']], [[0,'m7',2,'Im7'],[9,'m7b5',2,'VIø']],
      [[5,'m7',2,'IVm7'],[5,'mMaj7',2,'IVmMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[3,'maj7',2,'bIIIMaj7'],[0,'m7',2,'Im7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']], [[0,'m7',4,'Im7']]
    ]
  });
  registerStandard('blue_in_green', {
    name: 'Blue in Green (Miles Davis / Bill Evans)', styleGroup: 'Ballad & Menor', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'ballad', defaultBpm: 60,
    bars: [
      [[8,'maj7',4,'bVIMaj7']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[3,'maj7',4,'bIIIMaj7']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[9,'m7b5',2,'VIø'],[2,'7alt',2,'II7alt']]
    ]
  });
  registerStandard('polka_dots', {
    name: 'Polka Dots and Moonbeams', styleGroup: 'Ballad & Menor', defaultKey: 5, keyLabel: 'F', defaultStyle: 'ballad', defaultBpm: 68,
    bars: [
      [[0,'maj7',2,'IMaj7'],[9,'m7',2,'VIm7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[4,'m7',2,'IIIm7'],[9,'m7',2,'VIm7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[0,'maj7',2,'IMaj7'],[5,'maj7',2,'IVMaj7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']],
      [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('darn_that_dream', {
    name: 'Darn That Dream', styleGroup: 'Ballad & Menor', defaultKey: 7, keyLabel: 'G', defaultStyle: 'ballad', defaultBpm: 64,
    bars: [
      [[0,'maj7',2,'IMaj7'],[10,'7',2,'bVII7']], [[9,'m7',2,'VIm7'],[8,'7',2,'bVI7']],
      [[7,'m7',2,'Vm7'],[0,'7',2,'I7']], [[5,'maj7',2,'IVMaj7'],[10,'7',2,'bVII7']],
      [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[0,'maj7',2,'IMaj7'],[9,'m7',2,'VIm7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('skylark', {
    name: 'Skylark (Hoagy Carmichael)', styleGroup: 'Ballad & Menor', defaultKey: 3, keyLabel: 'Eb', defaultStyle: 'ballad', defaultBpm: 66,
    bars: [
      [[0,'maj7',2,'IMaj7'],[5,'maj7',2,'IVMaj7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']],
      [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',2,'IMaj7'],[7,'m7',2,'Vm7']],
      [[5,'maj7',2,'IVMaj7'],[5,'m7',2,'IVm7']], [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']],
      [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('my_one_and_only_love', {
    name: 'My One and Only Love', styleGroup: 'Ballad & Menor', defaultKey: 0, keyLabel: 'C', defaultStyle: 'ballad', defaultBpm: 64,
    bars: [
      [[0,'maj7',2,'IMaj7'],[9,'m7',2,'VIm7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']],
      [[0,'maj7',2,'IMaj7'],[0,'7',2,'I7']], [[5,'maj7',2,'IVMaj7'],[5,'m7',2,'IVm7']],
      [[4,'m7',2,'IIIm7'],[9,'7',2,'VI7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('stardust', {
    name: 'Stardust (Hoagy Carmichael)', styleGroup: 'Ballad & Menor', defaultKey: 1, keyLabel: 'Db', defaultStyle: 'ballad', defaultBpm: 68,
    bars: [
      [[5,'maj7',4,'IVMaj7']], [[5,'m7',4,'IVm7']], [[0,'maj7',4,'IMaj7']], [[9,'7',4,'VI7']],
      [[2,'7',4,'II7']], [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']]
    ]
  });
  registerStandard('nearness_of_you', {
    name: 'The Nearness of You', styleGroup: 'Ballad & Menor', defaultKey: 5, keyLabel: 'F', defaultStyle: 'ballad', defaultBpm: 68,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[7,'m7',2,'Vm7'],[0,'7',2,'I7']], [[5,'maj7',4,'IVMaj7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']],
      [[0,'maj7',2,'IMaj7'],[9,'m7',2,'VIm7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('embraceable_you', {
    name: 'Embraceable You (George Gershwin)', styleGroup: 'Ballad & Menor', defaultKey: 7, keyLabel: 'G', defaultStyle: 'ballad', defaultBpm: 70,
    bars: [
      [[0,'maj7',4,'IMaj7']], [[10,'dim7',4,'bVII°7']], [[9,'m7',4,'VIm7']], [[2,'7',4,'II7']],
      [[2,'m7',4,'IIm7']], [[7,'7',4,'V7']], [[0,'maj7',4,'IMaj7']], [[2,'m7',2,'IIm7'],[7,'7',2,'V7']]
    ]
  });
  registerStandard('softly_as_in_a_morning', {
    name: 'Softly, as in a Morning Sunrise', styleGroup: 'Ballad & Menor', defaultKey: 0, keyLabel: 'Cm', defaultStyle: 'swing', defaultBpm: 128,
    bars: [
      [[0,'m7',2,'Im7'],[2,'m7b5',2,'IIø']], [[7,'7alt',4,'V7alt']],
      [[0,'m7',2,'Im7'],[2,'m7b5',2,'IIø']], [[7,'7alt',4,'V7alt']],
      [[0,'m7',2,'Im7'],[2,'m7b5',2,'IIø']], [[7,'7alt',4,'V7alt']],
      [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]
    ]
  });
  registerStandard('beautiful_love', {
    name: 'Beautiful Love', styleGroup: 'Ballad & Menor', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'swing', defaultBpm: 116,
    bars: [
      [[2,'m7b5',4,'IIø']], [[7,'7alt',4,'V7alt']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']],
      [[5,'m7',4,'IVm7']], [[10,'7',4,'bVII7']], [[3,'maj7',4,'bIIIMaj7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]
    ]
  });
  registerStandard('alone_together', {
    name: 'Alone Together', styleGroup: 'Ballad & Menor', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'swing', defaultBpm: 112,
    bars: [
      [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']], [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']],
      [[0,'m7',4,'Im7']], [[5,'m7',2,'IVm7'],[10,'7',2,'bVII7']], [[3,'maj7',4,'bIIIMaj7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']]
    ]
  });
  registerStandard('summertime', {
    name: 'Summertime (George Gershwin)', styleGroup: 'Ballad & Menor', defaultKey: 2, keyLabel: 'Dm', defaultStyle: 'ballad', defaultBpm: 84,
    bars: [
      [[0,'m7',4,'Im7']], [[2,'m7b5',2,'IIø'],[7,'7alt',2,'V7alt']], [[0,'m7',4,'Im7']], [[0,'m7',4,'Im7']],
      [[5,'m7',4,'IVm7']], [[5,'m7',4,'IVm7']], [[7,'7alt',4,'V7alt']], [[7,'7alt',4,'V7alt']]
    ]
  });
  registerStandard('nardis', {
    name: 'Nardis (Miles Davis / Bill Evans)', styleGroup: 'Ballad & Menor', defaultKey: 4, keyLabel: 'Em', defaultStyle: 'ballad', defaultBpm: 118,
    bars: [
      [[0,'m7',4,'Im7']], [[1,'maj7',4,'bIIMaj7']], [[7,'7',4,'V7']], [[8,'maj7',4,'bVIMaj7']],
      [[5,'m7',4,'IVm7']], [[1,'maj7',4,'bIIMaj7']], [[0,'maj7',4,'IMaj7']], [[0,'m7',4,'Im7']]
    ]
  });

  /* =====================================================================
     5. APPLICATION STATE & DOM REFERENCES
  ===================================================================== */
  const QUALITY_TO_CATALOG = {
    'maj7':     { baseType: 'maj7', catalogKey: 'maj7_ionian' },
    'maj7_lyd': { baseType: 'maj7', catalogKey: 'maj7_lydian' },
    '7':        { baseType: '7',    catalogKey: 'dom7_mixo' },
    '7_over':   { baseType: '7',    catalogKey: 'dom7_overtone' },
    '7alt':     { baseType: '7alt', catalogKey: 'dom7_phrygian' },
    'm7':       { baseType: 'm7',   catalogKey: 'min7_dorian' },
    'm7_aeol':  { baseType: 'm7',   catalogKey: 'min7_aeolian' },
    'm7b5':     { baseType: 'm7b5', catalogKey: 'm7b5_locrian' }
  };

  const CUSTOM_PRESETS = {
    iivi: [
      { root: 2, quality: 'm7', beats: 4 },
      { root: 7, quality: '7', beats: 4 },
      { root: 0, quality: 'maj7', beats: 4 },
      { root: 0, quality: 'maj7', beats: 4 }
    ],
    blues4: [
      { root: 5, quality: '7', beats: 4 },
      { root: 10, quality: '7', beats: 4 },
      { root: 5, quality: '7', beats: 4 },
      { root: 5, quality: '7', beats: 4 }
    ],
    turn2: [
      { root: 5, quality: 'maj7', beats: 2 },
      { root: 2, quality: '7', beats: 2 },
      { root: 7, quality: 'm7', beats: 2 },
      { root: 0, quality: '7', beats: 2 }
    ],
    minor4: [
      { root: 9, quality: 'm7_aeol', beats: 4 },
      { root: 2, quality: 'm7', beats: 4 },
      { root: 7, quality: '7', beats: 4 },
      { root: 0, quality: 'maj7', beats: 4 }
    ]
  };

  const state = {
    mode: 'walking', // 'walking' | 'repertoire' | 'custom'
    walkingTopic: 'walk_4_asc4',
    walkingSubIdx: 0,
    keyWalking: 5,
    repStyleGroup: 'Swing & Blues',
    repId: 'blues',
    repLevel: 2,
    repFocusScope: null,
    repFocusLabel: '',
    chordPosition: 'auto',
    keyRep: 5,
    searchQuery: '',
    style: 'swing',
    stringSet: 'auto',
    instrument: 'guitar',
    requintoStaffMode: 'concert',
    diagramLabelMode: 'fingers', // 'fingers' | 'notes' | 'intervals'
    showNoteNames: false,
    showScaleOverlay: false,
    showWalkingLine: false,
    showVoiceArrows: true,
    chordMelodyMode: false,
    compingMode: 'comping', // 'comping' | 'block'
    leadSheetEditMode: false,
    keyMastery: {},
    leftHanded: false,
    chordZoom: 1.15,
    cardVisualMode: 'none', // 'none' | 'diagram' | 'staff' | 'both'
    atrilMode: false,
    showLeadSheet: false,
    leadSheetFocusOnly: false,
    audioVersion: 'developed', // 'original' | 'developed'
    bpm: 104,
    guitarTone: 1500,
    playAlong: false,
    tracks: { guitar: true, bass: true, drums: true, melody: false },
    volumes: { guitar: 0.8, bass: 0.85, drums: 0.75, melody: 0.82 },
    melodyMode: 'guide_tones', // 'guide_tones' | 'phrasing'
    guideStartNote: '3', // '3' | '7' | '5' | '9' | 'R'
    customMelodyNotes: null,
    customMelodyName: '',
    swingFeel: 0.66,
    countIn: true,
    autoTempo: false,
    circle4ths: false,
    loopEnabled: false,
    loopStart: 0,
    loopEnd: 1,
    filterLoopBarsOnly: false,
    selectedBarIdx: 0,
    selectedChordIdx: 0,
    isPlaying: false,
    practiceMode: false,
    customChords: CUSTOM_PRESETS.blues4.map(c => ({ ...c })),
    customKeyPc: null,
    customTimeSig: null,
    customDevLevel: 2,
    customStrategy: 'auto',
    savedCustomProgs: [],
    disabledDevBars: {},
    barOverrides: {},
    activeProfileId: null,
    activeEvaluationModId: null,
    activeGuidedModId: null,
    earErrorBank: {},
    userProfile: {
      name: '',
      level: 'Intermedio',
      goalMin: 30,
      focus: 'Guitarra Jazz (Solo / Walking)',
      sessions: 0,
      streakDays: 0,
      totalMinutes: 0,
      earBestCorrect: 0,
      lastSessionDate: ''
    },
    studyProgress: {},
    selfEvaluations: [],
    activeModel: null
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    splashScreen: $('splashScreen'),
    welcomeProfileModal: $('welcomeProfileModal'),
    welcomeProfileSelect: $('welcomeProfileSelect'),
    btnWelcomeDeleteProfile: $('btnWelcomeDeleteProfile'),
    welcomeNewProfileName: $('welcomeNewProfileName'),
    welcomeProfileError: $('welcomeProfileError'),
    btnWelcomeStartSession: $('btnWelcomeStartSession'),
    btnWelcomeGuest: $('btnWelcomeGuest'),
    tutorialPromptModal: $('tutorialPromptModal'),
    tutorialPromptTitle: $('tutorialPromptTitle'),
    btnPromptStartTutorial: $('btnPromptStartTutorial'),
    btnPromptSkipTutorial: $('btnPromptSkipTutorial'),
    studyModeChoiceModal: $('studyModeChoiceModal'),
    studyChoiceTitle: $('studyChoiceTitle'),
    studyChoiceSubtitle: $('studyChoiceSubtitle'),
    studyChoiceNextModHint: $('studyChoiceNextModHint'),
    btnChoiceFollowPlan: $('btnChoiceFollowPlan'),
    btnChoiceFreeMode: $('btnChoiceFreeMode'),

    btnPlayToggle: $('btnPlayToggle'),
    playIcon: $('playIcon'),
    playLabel: $('playLabel'),
    bpmSlider: $('bpmSlider'),
    bpmValue: $('bpmValue'),
    toggleGuitar: $('toggleGuitar'),
    toggleMelody: $('toggleMelody'),
    toggleBass: $('toggleBass'),
    toggleDrums: $('toggleDrums'),
    btnPlayAlong: $('btnPlayAlong'),
    btnMixerToggle: $('btnMixerToggle'),
    mixerPanel: $('mixerPanel'),
    volGuitar: $('volGuitar'),
    volMelody: $('volMelody'),
    volBass: $('volBass'),
    volDrums: $('volDrums'),
    btnListenHarmony: $('btnListenHarmony'),
    btnListenMelody: $('btnListenMelody'),
    btnListenBoth: $('btnListenBoth'),
    btnLoadMelodyMidi: $('btnLoadMelodyMidi'),
    btnClearMelodyMidi: $('btnClearMelodyMidi'),
    melodySourceLabel: $('melodySourceLabel'),
    inputLoadMelodyMidi: $('inputLoadMelodyMidi'),
    melodyOptionsRibbon: $('melodyOptionsRibbon'),
    selectMelodyMode: $('selectMelodyMode'),
    guideStartNoteWrap: $('guideStartNoteWrap'),
    selectGuideStartNote: $('selectGuideStartNote'),
    melodyLiveNoteBadge: $('melodyLiveNoteBadge'),
    melodyModeHint: $('melodyModeHint'),
    btnToggleLeadSheetRibbon: $('btnToggleLeadSheetRibbon'),
    leadSheetRibbonLabel: $('leadSheetRibbonLabel'),
    btnLeadSheetMode: $('btnLeadSheetMode'),
    leadSheetModeLabel: $('leadSheetModeLabel'),
    leadSheetPanel: $('leadSheetPanel'),
    toneSlider: $('toneSlider'),
    selectSwingFeel: $('selectSwingFeel'),
    chkCountIn: $('chkCountIn'),
    btnExportJson: $('btnExportJson'),
    btnImportJson: $('btnImportJson'),
    inputImportJson: $('inputImportJson'),
    btnOpenEarQuiz: $('btnOpenEarQuiz'),
    btnOpenStudyPlan: $('btnOpenStudyPlan'),
    btnHeaderSwitchUser: $('btnHeaderSwitchUser'),
    btnHeaderLogout: $('btnHeaderLogout'),
    headerUserName: $('headerUserName'),
    btnOpenTutorial: $('btnOpenTutorial'),
    btnExportMidi: $('btnExportMidi'),
    btnThemeToggle: $('btnThemeToggle'),
    themeIcon: $('themeIcon'),
    themeText: $('themeText'),
    btnPracticeMode: $('btnPracticeMode'),
    practiceText: $('practiceText'),
    btnPrintPdf: $('btnPrintPdf'),

    tabWalking: $('tabWalking'),
    tabRepertoire: $('tabRepertoire'),
    tabCustom: $('tabCustom'),
    walkingControlsRow: $('walkingControlsRow'),
    repControlsRow: $('repControlsRow'),
    customControlsRow: $('customControlsRow'),
    variantPillsBar: $('variantPillsBar'),

    selectWalkingTopic: $('selectWalkingTopic'),
    selectWalkingSub: $('selectWalkingSub'),
    selectKeyWalking: $('selectKeyWalking'),
    selectStringSetWalking: $('selectStringSetWalking'),

    repStylePills: $('repStylePills'),
    selectRepStyleGroup: $('selectRepStyleGroup'),
    searchStandard: $('searchStandard'),
    btnResetStandardOrigin: $('btnResetStandardOrigin'),
    selectProgression: $('selectProgression'),
    selectLevel: $('selectLevel'),
    selectChordPosition: $('selectChordPosition'),
    selectKeyRep: $('selectKeyRep'),
    selectStyle: $('selectStyle'),

    customRoot: $('customRoot'),
    customQuality: $('customQuality'),
    customBeats: $('customBeats'),
    customGlobalStrategy: $('customGlobalStrategy'),
    customDevLevel: $('customDevLevel'),
    btnAddCustomChord: $('btnAddCustomChord'),
    customSaveName: $('customSaveName'),
    btnSaveCustomProg: $('btnSaveCustomProg'),
    btnCopyChart: $('btnCopyChart'),
    btnClearCustom: $('btnClearCustom'),
    customChipsContainer: $('customChipsContainer'),
    savedCustomProgsBar: $('savedCustomProgsBar'),

    timelineSection: $('timelineSection'),
    gridTitle: $('gridTitle'),
    badgeRhythm: $('badgeRhythm'),
    badgeActiveLevel: $('badgeActiveLevel'),
    btnAllBarsDevOn: $('btnAllBarsDevOn'),
    btnAllBarsDevOff: $('btnAllBarsDevOff'),
    sectionLoopBar: $('sectionLoopBar'),
    btnAudioOriginal: $('btnAudioOriginal'),
    btnAudioDeveloped: $('btnAudioDeveloped'),
    beatDots: $('beatDots'),
    selectCardVisualMode: $('selectCardVisualMode'),
    selectDiagramLabelMode: $('selectDiagramLabelMode'),
    selectInstrument: $('selectInstrument'),
    btnRequintoStaffMode: $('btnRequintoStaffMode'),
    btnZoomOut: $('btnZoomOut'),
    btnZoomIn: $('btnZoomIn'),
    zoomValueLabel: $('zoomValueLabel'),
    countInBadge: $('countInBadge'),
    btnAtrilMode: $('btnAtrilMode'),
    atrilModeLabel: $('atrilModeLabel'),
    atrilPanel: $('atrilPanel'),
    guidedStudyBanner: $('guidedStudyBanner'),
    guidedModTitle: $('guidedModTitle'),
    guidedStepInstruction: $('guidedStepInstruction'),
    btnGuidedCompleteStep: $('btnGuidedCompleteStep'),
    btnGuidedEval: $('btnGuidedEval'),
    btnGuidedClose: $('btnGuidedClose'),
    evalChallengeBanner: $('evalChallengeBanner'),
    evalChallengeText: $('evalChallengeText'),
    btnCancelEval: $('btnCancelEval'),
    keyChangeNoticeBanner: $('keyChangeNoticeBanner'),
    keyChangeNoticeText: $('keyChangeNoticeText'),
    btnShareProg: $('btnShareProg'),
    shareProgLabel: $('shareProgLabel'),
    btnCircle4ths: $('btnCircle4ths'),
    circle4thsLabel: $('circle4thsLabel'),
    btnAutoTempo: $('btnAutoTempo'),
    autoTempoLabel: $('autoTempoLabel'),
    btnLoopToggle: $('btnLoopToggle'),
    loopLabel: $('loopLabel'),
    loopStartSelect: $('loopStartSelect'),
    loopEndSelect: $('loopEndSelect'),
    barsGrid: $('barsGrid'),

    fretboardSection: $('fretboardSection'),
    activeChordBadge: $('activeChordBadge'),
    activeCagedBadge: $('activeCagedBadge'),
    activeSetBadge: $('activeSetBadge'),
    activeFormula: $('activeFormula'),
    activeTab: $('activeTab'),
    selectStringSetGlobal: $('selectStringSetGlobal'),
    btnAuditionChord: $('btnAuditionChord'),
    btnArpeggiateChord: $('btnArpeggiateChord'),
    btnToggleScaleOverlay: $('btnToggleScaleOverlay'),
    btnToggleWalkingLine: $('btnToggleWalkingLine'),
    btnToggleVoiceArrows: $('btnToggleVoiceArrows'),
    btnToggleLeftHanded: $('btnToggleLeftHanded'),
    btnToggleNoteNames: $('btnToggleNoteNames'),
    btnChordMelody: $('btnChordMelody'),
    chordMelodyLabel: $('chordMelodyLabel'),
    selectCompingMode: $('selectCompingMode'),
    btnRecordPractice: $('btnRecordPractice'),
    recIcon: $('recIcon'),
    recLabel: $('recLabel'),
    recPlaybackWrap: $('recPlaybackWrap'),
    recAudioPlayer: $('recAudioPlayer'),
    btnRecDownload: $('btnRecDownload'),
    btnRecClear: $('btnRecClear'),
    keyMasteryHeatmap: $('keyMasteryHeatmap'),
    btnPracticeWeakestKey: $('btnPracticeWeakestKey'),
    lsBarEditorModal: $('lsBarEditorModal'),
    lsBarEditorTitle: $('lsBarEditorTitle'),
    lsEditChordInput: $('lsEditChordInput'),
    lsEditRepStart: $('lsEditRepStart'),
    lsEditRepEnd: $('lsEditRepEnd'),
    lsEditVoltaSelect: $('lsEditVoltaSelect'),
    btnLsBarEditorClose: $('btnLsBarEditorClose'),
    btnLsBarEditorCancel: $('btnLsBarEditorCancel'),
    btnLsBarEditorSave: $('btnLsBarEditorSave'),
    fretboardContainer: $('fretboardContainer'),
    chordBoxContainer: $('chordBoxContainer'),
    staffContainer: $('staffContainer'),
    vlTransitionBadge: $('vlTransitionBadge'),
    voiceLeadingContainer: $('voiceLeadingContainer'),

    logicSection: $('logicSection'),
    logicBarBadge: $('logicBarBadge'),
    logicBaseChord: $('logicBaseChord'),
    logicDevChord: $('logicDevChord'),
    logicRootMotion: $('logicRootMotion'),
    logicTechniqueTitle: $('logicTechniqueTitle'),
    logicExplanation: $('logicExplanation'),
    logicVoiceLeading: $('logicVoiceLeading'),

    tutorialModal: $('tutorialModal'),
    tutorialStepBadge: $('tutorialStepBadge'),
    tutorialTitle: $('tutorialTitle'),
    tutorialBody: $('tutorialBody'),
    tutorialDots: $('tutorialDots'),
    btnTutorialTry: $('btnTutorialTry'),
    btnTutorialPrev: $('btnTutorialPrev'),
    btnTutorialNext: $('btnTutorialNext'),
    btnTutorialClose: $('btnTutorialClose'),

    earQuizModal: $('earQuizModal'),
    btnEarQuizClose: $('btnEarQuizClose'),
    earQuizModeSelect: $('earQuizModeSelect'),
    earErrorBankBadge: $('earErrorBankBadge'),
    earQuizScore: $('earQuizScore'),
    earQuizKeyBadge: $('earQuizKeyBadge'),
    btnEarQuizPlay: $('btnEarQuizPlay'),
    btnEarQuizNext: $('btnEarQuizNext'),
    earQuizOptions: $('earQuizOptions'),
    earQuizFeedback: $('earQuizFeedback'),

    studyPlanModal: $('studyPlanModal'),
    btnStudyPlanClose: $('btnStudyPlanClose'),
    tabModalPlan: $('tabModalPlan'),
    tabModalProfile: $('tabModalProfile'),
    studyOverallProgressText: $('studyOverallProgressText'),
    studyOverallProgressBar: $('studyOverallProgressBar'),
    studyPlanTabContent: $('studyPlanTabContent'),
    studyProfileTabContent: $('studyProfileTabContent'),
    studyDailyMinDisplay: $('studyDailyMinDisplay'),
    btnLogPracticeSession: $('btnLogPracticeSession'),
    studyNextStepCard: $('studyNextStepCard'),
    studyModulesList: $('studyModulesList'),
    userProfileName: $('userProfileName'),
    userProfileLevel: $('userProfileLevel'),
    userProfileGoalMin: $('userProfileGoalMin'),
    userProfileInstrument: $('userProfileInstrument'),
    btnSaveUserProfile: $('btnSaveUserProfile'),
    btnSwitchUserProfile: $('btnSwitchUserProfile'),
    btnLogoutUser: $('btnLogoutUser'),
    userProfileSavedMsg: $('userProfileSavedMsg'),
    userStatsCards: $('userStatsCards'),
    studyStatsChartPlan: $('studyStatsChartPlan'),
    studyStatsChartProfile: $('studyStatsChartProfile'),
    userMedalsContainer: $('userMedalsContainer'),
    btnModalExportJson: $('btnModalExportJson'),
    btnModalImportJson: $('btnModalImportJson'),
    btnResetStudyProgress: $('btnResetStudyProgress'),
    btnDeleteCurrentProfile: $('btnDeleteCurrentProfile'),

    lessonCompleteModal: $('lessonCompleteModal'),
    lessonCompleteStep1: $('lessonCompleteStep1'),
    lessonCompleteStep2: $('lessonCompleteStep2'),
    lessonCompleteStep3: $('lessonCompleteStep3'),
    lessonCompleteModBadge: $('lessonCompleteModBadge'),
    lessonCompleteTitle: $('lessonCompleteTitle'),
    lessonCompleteSummary: $('lessonCompleteSummary'),
    btnStartSelfEval: $('btnStartSelfEval'),
    btnSkipSelfEval: $('btnSkipSelfEval'),
    evalTypeHeaderBadge: $('evalTypeHeaderBadge'),
    seEvaluatorNameWrap: $('seEvaluatorNameWrap'),
    seEvaluatorNameInput: $('seEvaluatorNameInput'),
    selfEvalLessonHeading: $('selfEvalLessonHeading'),
    seLiveAvgBadge: $('seLiveAvgBadge'),
    selfEvalRubricRows: $('selfEvalRubricRows'),
    seBpmInput: $('seBpmInput'),
    seBpmTargetLabel: $('seBpmTargetLabel'),
    seReflectionInput: $('seReflectionInput'),
    btnCancelSelfEval: $('btnCancelSelfEval'),
    btnSubmitSelfEval: $('btnSubmitSelfEval'),
    seSavedResultBadge: $('seSavedResultBadge'),
    postEvalNextHint: $('postEvalNextHint'),
    btnPostEvalNextLesson: $('btnPostEvalNextLesson'),
    btnPostEvalRepeatLesson: $('btnPostEvalRepeatLesson'),
    btnPostEvalFreeMode: $('btnPostEvalFreeMode'),
    btnPostEvalLogout: $('btnPostEvalLogout'),

    printSheet: $('printSheet')
  };

  /* =====================================================================
     6. PROGRESSION MODEL BUILDER (WALKING / REPERTOIRE / CUSTOM)
  ===================================================================== */
  function transposeRawBar(rawBar, offsetRel) {
    return rawBar.map(item => ({ ...item, rel: mod12(item.rel + offsetRel) }));
  }

  function buildCustomModel() {
    const chords = state.customChords;
    if (!chords.length) {
      return {
        title: 'Mi Progresión Personalizada (Vacía)',
        rhythmBadge: '0 Compases',
        motionBadge: 'Agrega acordes',
        keyPc: 0,
        style: state.style,
        baseBars: [],
        devBars: []
      };
    }

    const baseBars = [];
    let currentBase = [];
    let beatAcc = 0;

    const flushBar = () => {
      if (currentBase.length) {
        baseBars.push(currentBase);
        currentBase = [];
        beatAcc = 0;
      }
    };

    chords.forEach((ch, idx) => {
      const beats = Number(ch.beats) || 4;
      if (ch.isPickup || ch.quality === 'nc') {
        flushBar();
        baseBars.push([{
          rel: 0,
          type: 'nc',
          beats: 4,
          tag: 'Anacrusa',
          motion: 'Anacrusa',
          tech: 'Compás de Anacrusa (N.C.)',
          exp: 'Compás inicial incompleto (anacrusa) antes del primer acorde real.',
          vl: 'Silencio armónico (N.C.) para entrada melódica.',
          isPickup: true
        }]);
        return;
      }
      const info = QUALITY_TO_CATALOG[ch.quality] || QUALITY_TO_CATALOG['7'];
      if (beatAcc + beats > 4) flushBar();

      currentBase.push({
        rel: ch.root,
        type: info.baseType,
        beats,
        tag: `Acorde ${idx + 1}`,
        navTag: ch.navTag || '',
        motion: 'Original',
        tech: 'Sin desarrollo',
        exp: 'Acorde original de tu progresión.',
        vl: 'Posición fundamental.'
      });

      beatAcc += beats;
      if (beatAcc >= 4) flushBar();
    });
    flushBar();

    // Map legacy customStrategy values cleanly to developStandardBars positions
    const legacyPosMap = { asc1: 'root_asc', desc1: 'root_desc', desc2: 'inv2_desc' };
    const effectivePos = legacyPosMap[state.customStrategy] || (state.customStrategy === 'none' ? 'auto' : (state.customStrategy || 'auto'));
    const effectiveLevel = state.customStrategy === 'none' ? 0 : (Number.isInteger(state.customDevLevel) ? state.customDevLevel : 2);
    const barOv = getBarOverridesMap();

    // Develop all real harmonic bars using the EXACT SAME full Standard/Walking engine, preserving pickup bars untouched!
    const hasPickupFirst = baseBars.length > 1 && baseBars[0][0] && baseBars[0][0].isPickup;
    let devBars;
    if (hasPickupFirst) {
      const shiftedOv = {};
      Object.keys(barOv).forEach(k => {
        const ki = Number(k);
        if (ki >= 1) shiftedOv[ki - 1] = barOv[k];
      });
      const devTail = developStandardBars(baseBars.slice(1), effectiveLevel, effectivePos, shiftedOv);
      devBars = [baseBars[0].map(c => ({ ...c })), ...devTail];
    } else {
      devBars = developStandardBars(baseBars, effectiveLevel, effectivePos, barOv);
    }

    // Preserve form/navigation markers (Segno, Coda, Casillas, Repetición) on developed bars
    devBars = devBars.map((dBar, bIdx) => {
      const nav = baseBars[bIdx] && baseBars[bIdx][0] && baseBars[bIdx][0].navTag;
      if (nav && dBar && dBar[0]) dBar[0] = { ...dBar[0], navTag: nav };
      return dBar;
    });

    const levelNames = ['Nivel 0: Original', 'Nivel 1: Inversiones', 'Nivel 2: Walking, Escalas y Sub7', 'Nivel 3: Desarrollo Completo', 'Nivel 4: Combinado (Todos)'];
    const posNames = {
      auto: 'Auto (Por Movimiento)',
      root_asc: 'Fund → 1ª Inv',
      root_desc: 'Fund → 2ª Inv',
      inv1: '1ª → 2ª Inv',
      inv2_asc: '2ª → 3ª Inv',
      inv2_desc: 'Descendente (4º→1º)',
      inv3: '3ª Inv → Fund',
      none: 'Original'
    };
    const firstRealChord = chords.find(c => !c.isPickup && c.quality !== 'nc') || chords[0];
    const resolvedKeyPc = Number.isInteger(state.customKeyPc) ? state.customKeyPc : (firstRealChord ? firstRealChord.root : 0);

    return {
      title: state.customMelodyName ? `Lead Sheet: ${state.customMelodyName}` : 'Mi Progresión Personalizada',
      rhythmBadge: `${baseBars.length} ${baseBars.length === 1 ? 'Compás' : 'Compases'}${hasPickupFirst ? ' (con Anacrusa)' : ''}`,
      motionBadge: `${levelNames[effectiveLevel] || 'Nivel 2'} · ${posNames[effectivePos] || 'Auto'}`,
      keyPc: resolvedKeyPc,
      style: state.style,
      baseBars,
      devBars
    };
  }

  function buildRawModel() {
    if (state.mode === 'walking') {
      const keyPc = state.keyWalking;
      if (state.walkingTopic.startsWith('chord:')) {
        const catKey = state.walkingTopic.slice(6);
        const cat = CHORD_TYPE_CATALOG[catKey] || CHORD_TYPE_CATALOG.maj7_ionian;
        const subMap = [
          { bars: cat.ascBars, badge: 'Ascendente (4 Inversiones)' },
          { bars: cat.descBars, badge: 'Descendente (Fund→2ª y 4º→1º)' },
          { bars: [cat.ascBars[0]], badge: 'Posición: Fund → 1ª Inv (Asc.)' },
          { bars: [cat.ascBars[1]], badge: 'Posición: 1ª Inv → 2ª Inv (Asc.)' },
          { bars: [cat.ascBars[2]], badge: 'Posición: 2ª Inv → 3ª Inv (Asc.)' },
          { bars: [cat.ascBars[3]], badge: 'Posición: 3ª Inv → Fund (Asc.)' },
          { bars: [cat.descBars[0]], badge: 'Descendente: Fund → 2ª Inv' },
          { bars: [cat.descBars[1]], badge: 'Descendente: 2ª Inv → Fund (4º→1º)' }
        ];
        const picked = subMap[state.walkingSubIdx] || subMap[0];
        const devBars = picked.bars;
        const baseBars = devBars.map(() => [{ rel: 0, type: cat.baseType, beats: 4, tag: 'Original', motion: 'Estático' }]);
        return {
          title: cat.title,
          rhythmBadge: `Ritmo: ${devBars.length} ${devBars.length === 1 ? 'Compás' : 'Compases'} (Negras)`,
          motionBadge: picked.badge,
          keyPc,
          style: state.style,
          baseBars,
          devBars
        };
      }
      const mov = LAB_MOVEMENTS[state.walkingTopic] || LAB_MOVEMENTS.walk_4_asc4;
      const variant = mov.variants[state.walkingSubIdx] || mov.variants[0];
      let baseBars = variant.baseBars || mov.baseBars;
      let devBars = variant.bars;
      if (mov.circleOf4ths12) {
        const expand12 = (bars4) => {
          const out = [];
          for (let k = 0; k < 12; k++) {
            const offset = mod12(k * 5); // Círculo de 4ªs: C, F, Bb, Eb, Ab, Db, Gb, B, E, A, D, G
            const rowKeyPc = mod12(keyPc + offset);
            const rowKeyName = noteName(rowKeyPc, rowKeyPc) + (mov.isMinorCircle ? 'm' : '');
            bars4.forEach((bar, bIdxInRow) => {
              out.push(bar.map(item => ({
                ...item,
                rel: mod12(item.rel + offset),
                barKeyOffset: offset,
                keyRowBadge: bIdxInRow === 0 ? `Tono ${rowKeyName}` : ''
              })));
            });
          }
          return out;
        };
        baseBars = expand12(baseBars);
        devBars = expand12(devBars);
      }
      return {
        title: mov.title,
        rhythmBadge: mov.rhythmBadge,
        motionBadge: mov.motionBadge,
        keyPc,
        style: state.style,
        baseBars,
        devBars
      };
    }

    if (state.mode === 'repertoire') {
      const prog = PROGRESSIONS[state.repId] || PROGRESSIONS.blues;
      const levelNames = ['Nivel 0: Básico', 'Nivel 1: Inversiones', 'Nivel 2: Walking, Escalas y Sub7', 'Nivel 3: Desarrollo Completo', 'Nivel 4: Combinado (Todos)'];
      const posNames = {
        auto: 'Auto (Duración/Llegada)',
        root_asc: 'Fund → 1ª Inv',
        root_desc: 'Fund → 2ª Inv',
        inv1: '1ª → 2ª Inv',
        inv2_asc: '2ª → 3ª Inv',
        inv2_desc: '2ª Inv → Fund',
        inv3: '3ª Inv → Fund'
      };
      const activeFocus = state.activeGuidedModId ? state.repFocusScope : null;
      const rawDev = developStandardBars(prog.levels[0], state.repLevel, state.chordPosition, getBarOverridesMap(), activeFocus);
      // Preserve repeat barlines (|:, :|) and section navigation tags from baseBars onto devBars!
      const devBars = rawDev.map((dBar, bIdx) => {
        const src = prog.levels[0][bIdx] && prog.levels[0][bIdx][0];
        if (src && dBar && dBar[0]) {
          const copy0 = { ...dBar[0] };
          if (src.repeatStart) copy0.repeatStart = true;
          if (src.repeatEnd) copy0.repeatEnd = true;
          if (src.navTag) copy0.navTag = src.navTag;
          return [copy0, ...dBar.slice(1)];
        }
        return dBar;
      });
      const focusBadge = (activeFocus && state.repFocusLabel) ? ` · ${state.repFocusLabel}` : '';
      return {
        title: prog.name,
        rhythmBadge: `${prog.levels[0].length} Compases · ${prog.styleGroup}`,
        motionBadge: `${levelNames[state.repLevel] || 'Nivel 2'} · ${posNames[state.chordPosition] || 'Auto'}${focusBadge}`,
        keyPc: state.keyRep,
        style: state.style,
        baseBars: prog.levels[0],
        devBars
      };
    }

    return buildCustomModel();
  }

  function resolveBars(rawBars, keyPc, isCustomMode) {
    const flatRaw = [];
    rawBars.forEach((bar, bIdx) => bar.forEach((item, cIdx) => flatRaw.push({ item, bIdx, cIdx })));
    let prevVoicing = null;

    // Detect if any consecutive bars form a B <-> F# Perfect 4th (pc 11 <-> pc 6) so we NEVER spell B -> Gb!
    const barAnchorPcs = rawBars.map(bar => {
      const f = bar[0];
      return f ? (isCustomMode ? mod12(f.rel) : mod12(keyPc + f.rel)) : mod12(keyPc);
    });
    const hasBtoFSharpLink = barAnchorPcs.some((pc, idx) => {
      const nxt = barAnchorPcs[idx + 1];
      return (pc === 11 && nxt === 6) || (pc === 6 && nxt === 11);
    });

    return rawBars.map((bar, barIdx) => {
      let beatCursor = 0;
      const barFirstItem = bar[0];
      const rawLocalKeyPc = (!isCustomMode && barFirstItem && Number.isInteger(barFirstItem.barKeyOffset))
        ? mod12(keyPc + barFirstItem.barKeyOffset)
        : keyPc;
      // If this progression links B and F# by Perfect 4th, use sharp spelling (key of B/F#) so 4th of B = F#, NOT Gb!
      const localKeyPc = (hasBtoFSharpLink && (rawLocalKeyPc === 6 || rawLocalKeyPc === 11)) ? 11 : rawLocalKeyPc;
      const barAnchorPc = barFirstItem ? (isCustomMode ? mod12(barFirstItem.rel) : mod12(keyPc + barFirstItem.rel)) : localKeyPc;
      const barAnchorName = noteName(barAnchorPc, localKeyPc, Boolean(barFirstItem && barFirstItem.preferSharp));

      return bar.map((item, chordIdx) => {
        if (item.isPickup || item.type === 'nc') {
          const startBeat = beatCursor;
          beatCursor += item.beats;
          return {
            ...item,
            barIdx,
            chordIdx,
            rootPc: 0,
            bassPc: 0,
            symbol: 'N.C. (Anacrusa)',
            requintoSymbol: 'N.C. (Anacrusa)',
            voicing: null,
            startBeat,
            isPickup: true
          };
        }
        const rootPc = isCustomMode ? mod12(item.rel) : mod12(keyPc + item.rel);
        const preferSharp = Boolean(item.preferSharp) || (hasBtoFSharpLink && rootPc === 6);
        const fIdx = flatRaw.findIndex(x => x.bIdx === barIdx && x.cIdx === chordIdx);
        const nextEntry = flatRaw[(fIdx + 1) % flatRaw.length];
        const nextRootPc = nextEntry ? (isCustomMode ? mod12(nextEntry.item.rel) : mod12(keyPc + nextEntry.item.rel)) : rootPc;

        let explicitRoot = null;
        const tagStr = String(item.tag || '');
        const isSub7 = tagStr.includes('Sub7') || tagStr.includes('bII7') || (item.type === '7b5' && mod12(rootPc - nextRootPc) === 1) || (item.type === '9' && mod12(rootPc - nextRootPc) === 1);

        if (isSub7 && mod12(rootPc - nextRootPc) === 1) {
          // Exact b5 of base dominant = b2 of target chord (E->Bb, F->Cb, G->Db, C->Gb, D->Ab, A->Eb, F#->G)
          const nextTargetName = noteName(nextRootPc, localKeyPc, hasBtoFSharpLink && nextRootPc === 6);
          explicitRoot = spellSub7ToTarget(nextTargetName);
        } else if (chordIdx > 0 && mod12(rootPc - barAnchorPc) === 1) {
          // Minor 2nd (b2 / bII) above bar anchor (e.g. Am7(b5) -> BbMaj7, NEVER A#Maj7!)
          explicitRoot = spellInterval(barAnchorName, 1, 1);
        } else if (chordIdx > 0 && mod12(rootPc - barAnchorPc) === 2) {
          // Diatonic 2nd above bar's base chord (e.g. E7 -> F#m7, not Gbm7)
          explicitRoot = spellInterval(barAnchorName, 1, 2);
        } else if (chordIdx > 0 && mod12(rootPc - barAnchorPc) === 3 && item.type !== 'dim7' && item.type !== 'm6') {
          // Minor 3rd (b3 / bIII) above bar anchor (e.g. Fm7 -> AbMaj7, Am7 -> CMaj7)
          explicitRoot = spellInterval(barAnchorName, 2, 3);
        } else if (chordIdx > 0 && mod12(rootPc - barAnchorPc) === 4) {
          // Diatonic Major 3rd above bar's base chord (e.g. E7 -> G#m7(b5), A7 -> C#m7(b5))
          explicitRoot = spellInterval(barAnchorName, 2, 4);
        } else if (chordIdx > 0 && mod12(rootPc - barAnchorPc) === 8 && item.type !== 'dim7') {
          // Minor 6th (b6 / bVI) above bar anchor (e.g. Cm7 -> AbMaj7, Am7 -> FMaj7)
          explicitRoot = spellInterval(barAnchorName, 5, 8);
        } else if (chordIdx > 0 && item.type === 'dim7' && mod12(nextRootPc - rootPc) === 1) {
          // Leading-tone dim7 resolving up by half-step (e.g. F#°7 -> G, C#°7 -> D, G#°7 -> A)
          const nextName = noteName(nextRootPc, localKeyPc, false);
          explicitRoot = spellInterval(nextName, -1, -1);
        }

        const rawSymbol = formatChordSymbol(rootPc, item.type, localKeyPc, preferSharp, explicitRoot);
        const nextHint = nextEntry ? { rootPc: nextRootPc, type: nextEntry.item.type } : null;
        let targetMelodyPc = null;
        if (state.chordMelodyMode) {
          if (hasActiveCustomMelody()) {
            const ts = getActiveTimeSig();
            const qBeat = barIdx * ts.quartersPerBar + beatCursor;
            const nearNote = state.customMelodyNotes.find(ev => ev.beat >= qBeat - 0.15 && ev.beat < qBeat + item.beats - 0.05);
            if (nearNote) targetMelodyPc = mod12(nearNote.midi);
          }
          if (targetMelodyPc === null) {
            const gTones = getGuideTonesForChord({ rootPc, type: item.type, symbol: rawSymbol }, localKeyPc);
            const prefKey = state.guideStartNote === '7' ? 'seventh' : (state.guideStartNote === '5' ? 'fifth' : (state.guideStartNote === '9' ? 'ninth' : (state.guideStartNote === 'R' ? 'root' : 'third')));
            targetMelodyPc = gTones[prefKey] ? gTones[prefKey].pc : gTones.third.pc;
          }
        }
        const voicing = computeVoicing(rootPc, item.type, state.stringSet, prevVoicing, nextHint, targetMelodyPc);
        prevVoicing = voicing;
        // Reconcile chord symbol so it NEVER advertises extensions (like (9), 9, 13, (b5)) absent from the actual voicing!
        const reconcileSym = (inSym) => {
          const ivs = new Set((voicing && voicing.notes ? voicing.notes : []).map(n => n.interval));
          let s = inSym;
          const has9 = ivs.has('9') || ivs.has('b9') || ivs.has('#9');
          const has13 = ivs.has('13') || ivs.has('b13') || ivs.has('6');
          const hasB5 = ivs.has('b5');
          if (!has9) {
            s = s.replace(/\(9\)/g, '');
            s = s.replace(/Maj9/g, 'Maj7').replace(/m9/g, 'm7');
          }
          if (!has13) {
            s = s.replace(/13/g, '7');
          }
          if (!hasB5 && !s.includes('m7(b5)') && !s.includes('ø')) {
            s = s.replace(/\(b5\)/g, '');
          }
          return s;
        };
        const symbol = reconcileSym(rawSymbol);
        // Requinto Puntero (ADGCEA, +5 semitones): spell guitar-shape equivalent diatonically a Perfect 4th below (-3 letters, -5 semitones)!
        const concertRootName = (symbol.match(/^[A-G][#b]?/) || [noteName(rootPc, localKeyPc, preferSharp)])[0];
        const reqExplicitRoot = spellInterval(concertRootName, -3, -5);
        const reqRaw = formatChordSymbol(mod12(rootPc - 5), item.type, mod12(localKeyPc - 5), false, reqExplicitRoot);
        const requintoSymbol = reconcileSym(reqRaw);
        const bassPc = mod12(rootPc + getBassOffsetForType(item.type));
        const startBeat = beatCursor;
        beatCursor += item.beats;
        return {
          ...item,
          barIdx,
          chordIdx,
          startBeat,
          rootPc,
          bassPc,
          preferSharp,
          symbol,
          requintoSymbol,
          voicing
        };
      });
    });
  }

  function getContextKey() {
    if (state.mode === 'repertoire') return `rep:${state.repId}`;
    if (state.mode === 'walking') return `walk:${state.walkingTopic}:${state.walkingSubIdx}`;
    return 'custom';
  }

  function getBarOverridesMap() {
    const key = getContextKey();
    const map = state.barOverrides[key];
    return (map && typeof map === 'object') ? map : {};
  }

  function setBarOverride(barIdx, mode) {
    const key = getContextKey();
    if (!state.barOverrides[key] || typeof state.barOverrides[key] !== 'object') {
      state.barOverrides[key] = {};
    }
    // If bar belongs to a multi-bar (8t/16t) chord run, apply coherently to the entire run!
    const activeDevBar = state.activeModel && state.activeModel.devBars[barIdx];
    const runStart = activeDevBar && activeDevBar[0] && Number.isInteger(activeDevBar[0].runStart) ? activeDevBar[0].runStart : barIdx;
    const runLen = activeDevBar && activeDevBar[0] && Number.isInteger(activeDevBar[0].runLen) ? activeDevBar[0].runLen : 1;

    const arr = Array.isArray(state.disabledDevBars[key]) ? [...state.disabledDevBars[key]] : [];
    for (let i = runStart; i < runStart + runLen; i++) {
      if (mode === 'auto') delete state.barOverrides[key][i];
      else state.barOverrides[key][i] = mode;

      const idx = arr.indexOf(i);
      if (mode === 'off' && idx < 0) arr.push(i);
      else if (mode !== 'off' && idx >= 0) arr.splice(idx, 1);
    }
    state.disabledDevBars[key] = arr;

    saveConfig();
    renderAll();
  }

  function setAllBarsDev(enable) {
    const key = getContextKey();
    const total = state.activeModel ? state.activeModel.devBars.length : 0;
    if (enable) {
      state.disabledDevBars[key] = [];
      state.barOverrides[key] = {};
    } else {
      state.disabledDevBars[key] = Array.from({ length: total }, (_, i) => i);
      const map = {};
      for (let i = 0; i < total; i++) map[i] = 'off';
      state.barOverrides[key] = map;
    }
    saveConfig();
    renderAll();
  }

  function isBarDevDisabled(barIdx) {
    const ov = getBarOverridesMap()[barIdx];
    if (ov === 'off') return true;
    const arr = state.disabledDevBars[getContextKey()];
    return Array.isArray(arr) && arr.includes(barIdx);
  }

  function toggleBarDev(barIdx) {
    const key = getContextKey();
    const arr = Array.isArray(state.disabledDevBars[key]) ? [...state.disabledDevBars[key]] : [];
    const idx = arr.indexOf(barIdx);
    if (idx >= 0) arr.splice(idx, 1);
    else arr.push(barIdx);
    state.disabledDevBars[key] = arr;
    saveConfig();
    renderAll();
  }

  function rebuildActiveModel() {
    const raw = buildRawModel();
    const isCustom = state.mode === 'custom';
    const baseBars = resolveBars(raw.baseBars, raw.keyPc, isCustom);
    const resolvedDev = resolveBars(raw.devBars, raw.keyPc, isCustom);
    const devBars = resolvedDev.map((bar, barIdx) => {
      if (isBarDevDisabled(barIdx) && baseBars[barIdx]) {
        return baseBars[barIdx].map(c => ({ ...c, devOff: true }));
      }
      return bar;
    });
    state.activeModel = { ...raw, baseBars, devBars };

    const barCount = Math.max(1, devBars.length);
    if (state.selectedBarIdx >= barCount) state.selectedBarIdx = 0;
    const activeBars = state.audioVersion === 'original' ? baseBars : devBars;
    const activeBar = activeBars[state.selectedBarIdx] || [];
    if (state.selectedChordIdx >= activeBar.length) state.selectedChordIdx = 0;

    if (state.loopStart >= barCount) state.loopStart = 0;
    if (state.loopEnd >= barCount || state.loopEnd < state.loopStart) state.loopEnd = barCount - 1;
  }

  /* =====================================================================
     7. WEB AUDIO API JAZZ TRIO ENGINE (GUITAR + WALKING BASS + RHYTHM)
  ===================================================================== */
  let audioCtx = null;
  let masterGain = null;
  let noiseBuffer = null;
  let iosAudioUnlocked = false;
  let iosKeepAliveAudio = null;
  // Tiny valid 1-sample silent WAV data URI — forces iOS CoreAudio into Playback session (sounds even with iPhone Silent/Mute switch ON!)
  const IOS_SILENT_WAV_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  function unlockIosAudio() {
    // 1. iOS 17+ native AudioSession API: request 'playback' so sound works even if Silent switch is ON
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) {}

    // 2. HTML5 <audio playsinline> silent kick-start (switches iOS 12–18 Safari/Chrome from Ambient to Playback session)
    if (!iosAudioUnlocked) {
      try {
        if (!iosKeepAliveAudio) {
          iosKeepAliveAudio = new Audio(IOS_SILENT_WAV_URI);
          iosKeepAliveAudio.setAttribute('playsinline', '');
          iosKeepAliveAudio.setAttribute('webkit-playsinline', '');
          iosKeepAliveAudio.muted = false;
          iosKeepAliveAudio.volume = 0.01;
        }
        const p = iosKeepAliveAudio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => { iosAudioUnlocked = true; }).catch(() => {});
        } else {
          iosAudioUnlocked = true;
        }
      } catch (_) {}
    }

    // 3. Create / resume Web AudioContext + 1-sample silent buffer kick-start for iOS WebKit
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.72;
      masterGain.connect(audioCtx.destination);

      // White noise buffer for ride cymbal & hi-hat
      const len = Math.floor(audioCtx.sampleRate * 0.5);
      noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }

    // Resume on both 'suspended' AND iOS 'interrupted' states
    if (audioCtx.state !== 'running') {
      try { audioCtx.resume().catch(() => {}); } catch (_) {}
      try {
        const silentBuf = audioCtx.createBuffer(1, 1, 22050);
        const src = audioCtx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(audioCtx.destination);
        src.start(0);
      } catch (_) {}
    }
  }

  function ensureAudio() {
    unlockIosAudio();
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function playGuitarNote(midi, time, duration = 0.75, velocity = 0.22, dest = null) {
    if (!audioCtx) return;
    const freq = midiToFreq(midi);
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);

    const osc2Gain = audioCtx.createGain();
    osc2Gain.gain.setValueAtTime(0.18, time);

    // Subtle hollow-body archtop warmth resonance at 220Hz
    const bodyRes = audioCtx.createBiquadFilter();
    bodyRes.type = 'peaking';
    bodyRes.frequency.setValueAtTime(220, time);
    bodyRes.Q.setValueAtTime(1.6, time);
    bodyRes.gain.setValueAtTime(3.2, time);

    const toneCutoff = state.guitarTone || 1500;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(toneCutoff, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, toneCutoff * 0.38), time + Math.min(0.45, duration));

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(velocity, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(velocity * 0.45, time + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc1.connect(bodyRes);
    osc2.connect(osc2Gain);
    osc2Gain.connect(bodyRes);
    bodyRes.connect(filter);
    filter.connect(gain);
    gain.connect(dest || masterGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.03);
    osc2.stop(time + duration + 0.03);
  }

  function playGuitarVoicing(voicing, time, duration = 0.8, velocity = 0.16, dest = null) {
    if (!voicing || !voicing.notes) return;
    voicing.notes.forEach((n, idx) => {
      playGuitarNote(n.midi, time + idx * 0.014, duration, velocity, dest);
    });
  }

  function playBassNote(midi, time, duration = 0.48, velocity = 0.34, dest = null) {
    if (!audioCtx) return;
    let bassMidi = midi;
    while (bassMidi > 52) bassMidi -= 12;
    while (bassMidi < 36) bassMidi += 12;

    const freq = midiToFreq(bassMidi);
    const osc = audioCtx.createOscillator();
    const sub = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();

    osc.type = 'triangle';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    sub.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, time);
    filter.frequency.exponentialRampToValueAtTime(170, time + Math.min(0.3, duration));

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(velocity, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(dest || masterGain);

    osc.start(time);
    sub.start(time);
    osc.stop(time + duration + 0.03);
    sub.stop(time + duration + 0.03);
  }

  function playRide(time, velocity = 0.055) {
    if (!audioCtx || !noiseBuffer) return;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(7200, time);
    hp.Q.setValueAtTime(2.5, time);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(velocity, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(masterGain);
    src.start(time);
    src.stop(time + 0.18);
  }

  function playHiHatChick(time, velocity = 0.065) {
    if (!audioCtx || !noiseBuffer) return;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(8500, time);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(velocity, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(masterGain);
    src.start(time);
    src.stop(time + 0.07);
  }

  function playRimClick(time, velocity = 0.09) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, time);
    osc.frequency.exponentialRampToValueAtTime(620, time + 0.025);
    gain.gain.setValueAtTime(velocity, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.032);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(time);
    osc.stop(time + 0.04);
  }

  function auditionChord(chord) {
    if (!chord || !chord.voicing) return;
    ensureAudio();
    if (!audioCtx) return;
    const playNow = () => {
      const now = audioCtx.currentTime + 0.025;
      playGuitarVoicing(chord.voicing, now, 1.15, 0.18);
    };
    if (audioCtx.state !== 'running') audioCtx.resume().then(playNow).catch(playNow);
    else playNow();
  }

  function auditionSingleNote(midi) {
    ensureAudio();
    if (!audioCtx) return;
    const playNow = () => {
      playGuitarNote(midi, audioCtx.currentTime + 0.02, 0.9, 0.24 * state.volumes.guitar);
    };
    if (audioCtx.state !== 'running') audioCtx.resume().then(playNow).catch(playNow);
    else playNow();
  }

  function arpeggiateChord(chord) {
    if (!chord || !chord.voicing || !chord.voicing.notes) return;
    ensureAudio();
    if (!audioCtx) return;
    const playNow = () => {
      const now = audioCtx.currentTime + 0.025;
      const sorted = [...chord.voicing.notes].sort((a, b) => a.midi - b.midi);
      sorted.forEach((n, idx) => {
        playGuitarNote(n.midi, now + idx * 0.19, 0.85, 0.22 * state.volumes.guitar);
      });
    };
    if (audioCtx.state !== 'running') audioCtx.resume().then(playNow).catch(playNow);
    else playNow();
  }

  /* =====================================================================
     8. TRANSPORT SCHEDULER (BEAT LOOP, COUNT-IN, AUTO-TEMPO & CIRCLE 4THS)
  ===================================================================== */
  let schedulerTimer = null;
  let nextBeatTime = 0;
  let playBarIdx = 0;
  let playBeatInBar = 0;
  let countInRemaining = 0;
  let completedLoops = 0;
  const repeatPassDone = new Set();

  function normalizeTimeSig(num = 4, den = 4, symbol = '') {
    const n = Math.max(1, Math.min(16, Number(num) || 4));
    const d = [1, 2, 4, 8, 16].includes(Number(den)) ? Number(den) : 4;
    const sym = String(symbol || '').toLowerCase();
    const quartersPerBar = n * (4 / d);
    const isCompound = (d === 8 && n >= 6 && n % 3 === 0);
    const isCut = (sym === 'cut') || (n === 2 && d === 2);
    let stepsPerBar;
    if (isCut) stepsPerBar = 4;
    else if (isCompound) stepsPerBar = Math.round(n / 3);
    else stepsPerBar = n;
    const stepQuarters = quartersPerBar / stepsPerBar;
    const label = isCut ? '2/2 (¢)' : `${n}/${d}${isCompound ? ' comp.' : ''}`;
    return { num: n, den: d, symbol: sym, quartersPerBar, isCompound, isCut, stepsPerBar, stepQuarters, label };
  }

  function getActiveTimeSig() {
    if (state.mode === 'custom' && state.customTimeSig) {
      return normalizeTimeSig(state.customTimeSig.num, state.customTimeSig.den, state.customTimeSig.symbol);
    }
    return normalizeTimeSig(4, 4, '');
  }

  function getActivePlaybackBars() {
    if (!state.activeModel) return [];
    return state.audioVersion === 'original' ? state.activeModel.baseBars : state.activeModel.devBars;
  }

  function findChordAtBeat(bar, beat) {
    if (!bar || !bar.length) return { chord: null, idx: 0 };
    for (let i = 0; i < bar.length; i++) {
      const c = bar[i];
      if (beat >= c.startBeat && beat < c.startBeat + c.beats) {
        return { chord: c, idx: i };
      }
    }
    return { chord: bar[bar.length - 1], idx: bar.length - 1 };
  }

  function updateBeatDotsUI(beatIdx) {
    if (!els.beatDots) return;
    const dots = els.beatDots.querySelectorAll('.beat-dot');
    dots.forEach((dot, idx) => {
      if (idx === beatIdx) {
        dot.classList.add('bg-amber-500', 'text-white', 'dark:text-slate-950', 'scale-110', 'border-amber-500');
        dot.classList.remove('bg-white', 'dark:bg-slate-800', 'text-slate-500', 'dark:text-slate-400');
      } else {
        dot.classList.remove('bg-amber-500', 'text-white', 'dark:text-slate-950', 'scale-110', 'border-amber-500');
        dot.classList.add('bg-white', 'dark:bg-slate-800', 'text-slate-500', 'dark:text-slate-400');
      }
    });
  }

  function playCountInClick(time, isAccent = false) {
    if (!audioCtx) return;
    const t = Math.max(audioCtx.currentTime + 0.005, time);
    const osc = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const vol = isAccent ? 0.42 : 0.30;

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAccent ? 1760 : 1240, t);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 980 : 720, t + 0.045);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(isAccent ? 3100 : 2300, t);
    osc2.frequency.exponentialRampToValueAtTime(isAccent ? 1500 : 1100, t + 0.025);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.068);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.075);
    osc2.stop(t + 0.075);

    if (noiseBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isAccent ? 3200 : 2500, t);
      bp.Q.setValueAtTime(2.0, t);
      const nGain = audioCtx.createGain();
      nGain.gain.setValueAtTime(isAccent ? 0.24 : 0.16, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
      src.connect(bp);
      bp.connect(nGain);
      nGain.connect(masterGain);
      src.start(t);
      src.stop(t + 0.035);
    }
  }

  function scheduleCountInBeat(beatNum, time) {
    playCountInClick(time, beatNum === 0);
    const delayMs = Math.max(0, (time - audioCtx.currentTime) * 1000);
    setTimeout(() => {
      if (!state.isPlaying) return;
      updateBeatDotsUI(beatNum);
      if (els.countInBadge) {
        els.countInBadge.classList.remove('hidden');
        els.countInBadge.textContent = `Cuenta: ${beatNum + 1}`;
      }
    }, delayMs);
  }

  function scheduleBeat(barIdx, beatInBar, time) {
    const bars = getActivePlaybackBars();
    if (!bars.length) return;
    const safeBarIdx = barIdx % bars.length;
    const bar = bars[safeBarIdx];
    const { chord } = findChordAtBeat(bar, beatInBar);
    const beatDur = 60 / state.bpm;
    const style = state.style;
    const gVol = state.volumes.guitar;
    const bVol = state.volumes.bass;
    const dVol = state.volumes.drums;
    const swing = state.swingFeel;

    // 1. Drums / Rhythm (or Count-In clicks on silent beats of a pickup/anacrusa bar)
    const ts = getActiveTimeSig();
    if (chord && chord.isPickup) {
      const barStartQ = safeBarIdx * ts.quartersPerBar;
      const barEndQ = barStartQ + ts.quartersPerBar;
      const pickupNotes = hasActiveCustomMelody()
        ? state.customMelodyNotes.filter(ev => ev.beat >= barStartQ - 0.01 && ev.beat < barEndQ - 0.01)
        : [];
      const firstPickupQ = pickupNotes.length ? Math.min(...pickupNotes.map(ev => ev.beat - barStartQ)) : Math.max(0, ts.quartersPerBar - 1);
      const curStepQ = beatInBar * ts.stepQuarters;
      if (curStepQ < firstPickupQ - 0.01) {
        playCountInClick(time, beatInBar === 0);
      }
    } else if (state.tracks.drums && dVol > 0) {
      if (style === 'bossa') {
        playHiHatChick(time, 0.036 * dVol);
        playHiHatChick(time + beatDur * 0.5, 0.024 * dVol);
        if (beatInBar === 0 || beatInBar === 2) playRimClick(time, 0.095 * dVol);
        if (beatInBar === 1) playRimClick(time + beatDur * 0.5, 0.075 * dVol);
      } else if (style === 'ballad') {
        playRide(time, 0.036 * dVol);
        if (beatInBar === 1 || beatInBar === 3) playHiHatChick(time, 0.042 * dVol);
      } else {
        playRide(time, (beatInBar === 0 ? 0.075 : 0.058) * dVol);
        if (beatInBar === 1 || beatInBar === 3) {
          playHiHatChick(time, 0.08 * dVol);
          playRide(time + beatDur * swing, 0.05 * dVol);
        }
      }
    }

    // 2. Guitar (Block vs Style-Authentic Rhythmic Comping)
    if (state.tracks.guitar && gVol > 0 && chord && !chord.isPickup && chord.voicing) {
      const isChordStart = (beatInBar === chord.startBeat);
      const isComp = (state.compingMode !== 'block');
      if (!isComp) {
        if (isChordStart) {
          const dur = Math.min(beatDur * chord.beats * 0.94, 2.4);
          playGuitarVoicing(chord.voicing, time, dur, 0.17 * gVol);
        }
      } else if (style === 'ballad') {
        if (isChordStart) {
          // Gentle rolled arpeggio on ballad downbeats
          const dur = Math.min(beatDur * chord.beats * 0.96, 2.6);
          (chord.voicing.notes || []).forEach((n, idx) => {
            playGuitarVoicing({ notes: [n] }, time + idx * 0.032, dur, 0.15 * gVol);
          });
        } else if (chord.beats >= 4 && beatInBar === 2) {
          playGuitarVoicing(chord.voicing, time, beatDur * 1.4, 0.095 * gVol);
        }
      } else if (style === 'bossa') {
        // Authentic Bossa Nova clave comping: beat 1, & of 2, & of 3, beat 4
        if (isChordStart) {
          playGuitarVoicing(chord.voicing, time, beatDur * 0.85, 0.17 * gVol);
        } else if (beatInBar === 1) {
          playGuitarVoicing(chord.voicing, time + beatDur * 0.5, beatDur * 0.48, 0.12 * gVol);
        } else if (beatInBar === 2) {
          playGuitarVoicing(chord.voicing, time + beatDur * 0.5, beatDur * 0.45, 0.105 * gVol);
        } else if (beatInBar === 3 && chord.beats >= 4) {
          playGuitarVoicing(chord.voicing, time, beatDur * 0.42, 0.11 * gVol);
        }
      } else {
        // Swing / Bebop Charleston & Red Garland / Freddie Green syncopated comping
        if (isChordStart) {
          const isCharleston = (chord.beats >= 4 && safeBarIdx % 2 === 0);
          playGuitarVoicing(chord.voicing, time, isCharleston ? beatDur * 1.15 : Math.min(beatDur * chord.beats * 0.88, 1.8), 0.18 * gVol);
        } else if (chord.beats >= 4 && beatInBar === 1 && safeBarIdx % 2 === 0) {
          // Classic Charleston "& of 2"
          playGuitarVoicing(chord.voicing, time + beatDur * swing, beatDur * 0.52, 0.13 * gVol);
        } else if (chord.beats >= 4 && beatInBar === 2 && safeBarIdx % 2 === 1) {
          // Anticipated "& of 3"
          playGuitarVoicing(chord.voicing, time + beatDur * swing, beatDur * 0.44, 0.115 * gVol);
        } else if (chord.beats >= 4 && beatInBar === 3) {
          // Subtle "& of 4" push into next bar
          playGuitarVoicing(chord.voicing, time + beatDur * swing, beatDur * 0.28, 0.085 * gVol);
        }
      }
    }

    // 3. Walking Bass
    if (state.tracks.bass && bVol > 0 && chord && !chord.isPickup) {
      let bassMidi = 36 + chord.bassPc;
      if (chord.beats >= 2 && beatInBar > chord.startBeat) {
        const stepOffsets = [0, 4, 7, 11];
        const relStep = stepOffsets[(beatInBar - chord.startBeat) % stepOffsets.length];
        bassMidi = 36 + mod12(chord.rootPc + relStep);
      }
      if (style === 'bossa' && (beatInBar === 1 || beatInBar === 3)) {
        playBassNote(bassMidi + 7, time + beatDur * 0.5, beatDur * 0.45, 0.28 * bVol);
      } else {
        playBassNote(bassMidi, time, beatDur * 0.88, 0.36 * bVol);
      }
    }

    // 3B. Optional Melody Track (Idiomatic Jazz Guide-Tone Etude or Imported .xml/.mid in Section 3 only)
    const forcePickupMelody = Boolean(chord && chord.isPickup && hasActiveCustomMelody());
    if ((state.tracks.melody || forcePickupMelody) && (state.volumes.melody || 0) > 0 && chord) {
      scheduleMelodyForBeat(chord, safeBarIdx, beatInBar, time, beatDur, style, state.volumes.melody || 0.82, swing, bars);
    }

    // 4. Visual Sync
    const delayMs = Math.max(0, (time - audioCtx.currentTime) * 1000);
    setTimeout(() => {
      if (!state.isPlaying) return;
      if (els.countInBadge) els.countInBadge.classList.add('hidden');
      updateBeatDotsUI(beatInBar);
      updateLeadSheetPlayhead(safeBarIdx, beatInBar);

      const activeBars = getActivePlaybackBars();
      if (activeBars[safeBarIdx]) {
        const match = findChordAtBeat(activeBars[safeBarIdx], beatInBar);
        if (state.selectedBarIdx !== safeBarIdx || state.selectedChordIdx !== match.idx) {
          state.selectedBarIdx = safeBarIdx;
          state.selectedChordIdx = match.idx;
          highlightActiveChordButton();
          renderInspector();
          scrollActiveChordIntoView(false);
        }
      }
      // Clear, progressive advance warning during the 4th repetition so the key change NEVER surprises the student!
      if (state.activeGuidedModId && !state.loopEnabled && !state.circle4ths && !state.autoTempo &&
          state.mode === 'walking' && Array.isArray(state.guidedLessonKeys) && state.guidedLessonKeys.length > 1) {
        const curKIdx = Number.isInteger(state.guidedKeyStepIdx) ? state.guidedKeyStepIdx : 0;
        const curRep = Number.isInteger(state.guidedKeyRepCount) ? state.guidedKeyRepCount : 1;
        const kSuffix = state.guidedKeysMinor ? 'm' : '';
        const curKeyName = `${noteName(state.guidedLessonKeys[curKIdx])}${kSuffix}`;
        if (curRep >= GUIDED_REPS_PER_KEY) {
          const isLastBar = (safeBarIdx === activeBars.length - 1);
          const countdown = 4 - beatInBar; // 4, 3, 2, 1
          if (curKIdx + 1 < state.guidedLessonKeys.length) {
            const nextKeyName = `${noteName(state.guidedLessonKeys[curKIdx + 1])}${kSuffix}`;
            if (isLastBar) {
              showKeyChangeNotice(`🔔 ¡CAMBIO DE TONALIDAD A ${nextKeyName} EN ${countdown}…!`, 'urgent', 0);
            } else {
              showKeyChangeNotice(`⏳ Última vuelta en ${curKeyName} (4/4) — Prepárate para cambiar a ${nextKeyName}`, 'warn', 0);
            }
          } else {
            if (isLastBar) {
              showKeyChangeNotice(`🏁 ¡FINALIZANDO ${curKeyName} EN ${countdown}…! (Se abrirá Evaluación)`, 'urgent', 0);
            } else {
              showKeyChangeNotice(`⏳ Última vuelta en ${curKeyName} (4/4) — Al terminar se abrirá la Evaluación`, 'warn', 0);
            }
          }
        }
      }
    }, delayMs);
  }

  const GUIDED_REPS_PER_KEY = 4;
  let keyNoticeTimer = null;

  function showKeyChangeNotice(msg, mode = 'warn', autoHideMs = 0) {
    if (!els.keyChangeNoticeBanner || !els.keyChangeNoticeText) return;
    if (keyNoticeTimer) { clearTimeout(keyNoticeTimer); keyNoticeTimer = null; }
    const normMode = (mode === true || mode === 'confirm') ? 'confirm' : (mode === 'urgent' ? 'urgent' : 'warn');
    els.keyChangeNoticeText.textContent = msg;
    els.keyChangeNoticeBanner.classList.remove(
      'hidden', 'animate-pulse',
      'border-sky-400', 'dark:border-sky-500', 'bg-sky-50', 'dark:bg-sky-950/50', 'text-sky-900', 'dark:text-sky-200',
      'border-amber-500', 'bg-amber-100', 'dark:bg-amber-950/60', 'text-amber-950', 'dark:text-amber-100',
      'border-rose-500', 'bg-rose-600', 'text-white', 'shadow-lg',
      'border-emerald-400', 'dark:border-emerald-500', 'bg-emerald-50', 'dark:bg-emerald-950/50', 'text-emerald-900', 'dark:text-emerald-200'
    );
    if (normMode === 'confirm') {
      els.keyChangeNoticeBanner.classList.add('border-emerald-400', 'dark:border-emerald-500', 'bg-emerald-50', 'dark:bg-emerald-950/50', 'text-emerald-900', 'dark:text-emerald-200');
    } else if (normMode === 'urgent') {
      els.keyChangeNoticeBanner.classList.add('border-rose-500', 'bg-rose-600', 'text-white', 'shadow-lg', 'animate-pulse');
    } else {
      els.keyChangeNoticeBanner.classList.add('border-amber-500', 'bg-amber-100', 'dark:bg-amber-950/60', 'text-amber-950', 'dark:text-amber-100');
    }
    if (autoHideMs > 0) {
      keyNoticeTimer = setTimeout(() => hideKeyChangeNotice(), autoHideMs);
    }
  }

  function hideKeyChangeNotice() {
    if (keyNoticeTimer) { clearTimeout(keyNoticeTimer); keyNoticeTimer = null; }
    if (els.keyChangeNoticeBanner) els.keyChangeNoticeBanner.classList.add('hidden');
  }

  let melodyBadgeTimer = null;
  let cachedMelodyPlanSig = '';
  let cachedMelodyPlanBars = [];

  function invalidateMelodyPlanCache() {
    cachedMelodyPlanSig = '';
    cachedMelodyPlanBars = [];
  }

  function updateMelodyLiveBadge(text, delayMs = 0) {
    if (!els.melodyLiveNoteBadge) return;
    const apply = () => {
      if (!els.melodyLiveNoteBadge) return;
      if (!text || !state.tracks.melody) {
        els.melodyLiveNoteBadge.classList.add('hidden');
        els.melodyLiveNoteBadge.textContent = '';
        return;
      }
      els.melodyLiveNoteBadge.textContent = text;
      els.melodyLiveNoteBadge.classList.remove('hidden');
    };
    if (delayMs > 12) {
      if (melodyBadgeTimer) clearTimeout(melodyBadgeTimer);
      melodyBadgeTimer = setTimeout(apply, delayMs);
    } else {
      apply();
    }
  }

  function getChordRootSpell(chord, keyPc = 0) {
    const m = String((chord && chord.symbol) || '').match(/^([A-G][#b]?)/);
    if (m) return m[1];
    return noteName(chord ? chord.rootPc : 0, keyPc);
  }

  function spelledMidiInfo(midi, spellStr) {
    const { letterIdx, acc } = parseNoteSpelling(spellStr || 'C');
    const accStr = acc === 1 ? '#' : (acc === -1 ? 'b' : '');
    const oct = Math.round((midi - (LETTER_PC[letterIdx] + acc)) / 12) - 1;
    const step = (oct - 4) * 7 + letterIdx; // C4 = 0, E4 (line 1) = 2, G4 (line 2) = 4, F5 (line 5) = 10
    const spell = LETTERS[letterIdx] + accStr;
    return { spell, letterIdx, acc: accStr, oct, step, label: `${spell}${oct}` };
  }

  function getChordGuideTones(chord, keyPc = 0) {
    const rootPc = chord.rootPc;
    const type = chord.type;
    const rootStr = getChordRootSpell(chord, keyPc);
    const spec = CHORD_TYPE_SPEC[type] || CHORD_TYPE_SPEC['7'];
    const ivs = spec.ivs || [0, 4, 7, 10];

    const thirdIv = ivs.includes(3) ? 3 : 4;
    const fifthIv = ivs.includes(6) ? 6 : (ivs.includes(8) ? 8 : 7);
    const seventhIv = ivs.includes(11) ? 11 : (ivs.includes(10) ? 10 : (ivs.includes(9) ? 9 : 10));
    const ninthIv = (type === '7alt') ? 3 : 2;
    const seventhLetterStep = (seventhIv === 9 && type === 'm6') ? 5 : 6;

    return {
      R: { pc: mod12(rootPc), spell: rootStr, deg: 'R' },
      third: { pc: mod12(rootPc + thirdIv), spell: spellInterval(rootStr, 2, thirdIv), deg: thirdIv === 3 ? 'b3' : '3ª' },
      fifth: { pc: mod12(rootPc + fifthIv), spell: spellInterval(rootStr, 4, fifthIv), deg: fifthIv === 6 ? 'b5' : (fifthIv === 8 ? '#5' : '5ª') },
      seventh: { pc: mod12(rootPc + seventhIv), spell: spellInterval(rootStr, seventhLetterStep, seventhIv), deg: seventhIv === 11 ? '7M' : (seventhIv === 9 ? (type === 'dim7' ? 'bb7' : '6ª') : 'b7') },
      ninth: { pc: mod12(rootPc + ninthIv), spell: spellInterval(rootStr, 1, ninthIv), deg: (type === '7alt') ? '#9' : '9ª' }
    };
  }

  function hashMelodySeed(str) {
    let h = 2166136261;
    const s = String(str || 'jazz');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function pickClosestCandidateMidi(candidates, refMidi, minMidi = 60, maxMidi = 79) {
    let best = null;
    candidates.forEach(cand => {
      const m = pickClosestMidiPitch(cand.pc, refMidi, minMidi, maxMidi);
      const dist = Math.abs(m - refMidi);
      const score = dist + (cand.penalty || 0);
      if (!best || score < best.score) {
        best = { midi: m, deg: cand.deg, pc: cand.pc, spell: cand.spell, dist, score };
      }
    });
    return best;
  }

  function buildMelodyPlanForBars(bars, mode, startNote, style, keyPc, seedKey) {
    if (!Array.isArray(bars) || !bars.length) return [];
    const sig = `${bars.length}|${bars.map(b => b.map(c => `${c.symbol}:${c.beats}`).join(',')).join('|')}|${mode}|${startNote}|${style}|${keyPc}|${seedKey}`;
    if (sig === cachedMelodyPlanSig && cachedMelodyPlanBars.length === bars.length) {
      return cachedMelodyPlanBars;
    }

    const planBars = [];
    if (mode === 'guide_tones') {
      let prevMidi = null;
      const startKey = startNote || '3';
      bars.forEach((bar, barIdx) => {
        const events = [];
        bar.forEach((chord, chIdx) => {
          const tones = getChordGuideTones(chord, keyPc);
          let chosen;
          if (prevMidi === null) {
            const startMap = {
              '3': tones.third,
              '7': tones.seventh,
              '5': tones.fifth,
              '9': tones.ninth,
              'R': tones.R
            };
            const target = startMap[startKey] || tones.third;
            const startMidi = pickClosestMidiPitch(target.pc, 69, 64, 76);
            chosen = { midi: startMidi, deg: target.deg, pc: target.pc, spell: target.spell };
          } else if (startKey === '3' || startKey === '7') {
            chosen = pickClosestCandidateMidi([
              { ...tones.third, penalty: 0 },
              { ...tones.seventh, penalty: 0 }
            ], prevMidi, 60, 79);
          } else if (startKey === '5' || startKey === '9') {
            chosen = pickClosestCandidateMidi([
              { ...tones.fifth, penalty: 0 },
              { ...tones.ninth, penalty: 0 },
              { ...tones.third, penalty: 2.2 },
              { ...tones.seventh, penalty: 2.2 }
            ], prevMidi, 60, 80);
          } else {
            chosen = pickClosestCandidateMidi([
              { ...tones.third, penalty: 0 },
              { ...tones.seventh, penalty: 0 },
              { ...tones.fifth, penalty: 0.3 },
              { ...tones.R, penalty: 0.4 }
            ], prevMidi, 60, 79);
          }
          prevMidi = chosen.midi;
          events.push({
            startBeat: chord.startBeat,
            durBeats: chord.beats,
            midi: chosen.midi,
            spell: chosen.spell,
            deg: chosen.deg,
            isApproach: false,
            vel: 0.24
          });
        });
        planBars.push(events);
      });
    } else {
      // Fraseo Jazzístico: 4-bar call-and-response phrasing with chord-coherent spelling & breathing rests
      const seed = hashMelodySeed(seedKey);
      let prevMidi = 70;
      const spellApproach = (midi, targetMidi) => (midi < targetMidi ? SHARP_NAMES[mod12(midi)] : FLAT_NAMES[mod12(midi)]);

      bars.forEach((bar, barIdx) => {
        const events = [];
        const phraseBar = barIdx % 4;
        const contourDir = ((seed + Math.floor(barIdx / 4)) % 2 === 0) ? 1 : -1;
        const nextBar = bars[(barIdx + 1) % bars.length];

        const pushEv = (startBeat, durBeats, midi, spell, deg, vel = 0.22, isApproach = false) => {
          prevMidi = midi;
          events.push({ startBeat, durBeats, midi, spell, deg, vel, isApproach });
        };

        bar.forEach((chord, chIdx) => {
          const tones = getChordGuideTones(chord, keyPc);
          const nextCh = (chIdx + 1 < bar.length) ? bar[chIdx + 1] : (nextBar && nextBar[0]);
          const nextTones = nextCh ? getChordGuideTones(nextCh, keyPc) : tones;
          const b0 = chord.startBeat;

          // Bar 4 of every 4-bar phrase: resolve cleanly on beats 1-2 & breathe (rest on beats 3-4)
          if (phraseBar === 3) {
            if (b0 === 0) {
              const res = pickClosestCandidateMidi([tones.third, tones.seventh], prevMidi, 62, 78);
              pushEv(0, Math.min(2, chord.beats), res.midi, res.spell, res.deg, 0.23, false);
              if (style !== 'ballad' && chord.beats >= 4) {
                const target = pickClosestMidiPitch(nextTones.third.pc, prevMidi, 63, 78);
                const pickup = target + (contourDir > 0 ? -1 : 1);
                pushEv(3.5, 0.5, pickup, spellApproach(pickup, target), 'apr', 0.17, true);
              }
            }
            return;
          }

          if (style === 'ballad') {
            const pTone = (phraseBar === 0) ? tones.third : (phraseBar === 1 ? tones.seventh : tones.ninth);
            const m1 = pickClosestMidiPitch(pTone.pc, prevMidi + contourDir * 2, 62, 79);
            pushEv(b0, Math.min(2, chord.beats), m1, pTone.spell, pTone.deg, 0.22, false);
            if (chord.beats >= 4) {
              const t2 = (phraseBar === 2) ? tones.fifth : tones.seventh;
              const m2 = pickClosestMidiPitch(t2.pc, prevMidi, 62, 80);
              pushEv(2, 1.5, m2, t2.spell, t2.deg, 0.19, false);
              const m3 = pickClosestMidiPitch(tones.third.pc, m2, 62, 79);
              if (m3 !== m2) pushEv(3.5, 0.5, m3, tones.third.spell, tones.third.deg, 0.17, false);
            }
            return;
          }

          if (style === 'bossa') {
            const t1 = (phraseBar === 0) ? tones.third : (phraseBar === 1 ? tones.ninth : tones.seventh);
            const m1 = pickClosestMidiPitch(t1.pc, prevMidi + contourDir, 62, 79);
            const off1 = (phraseBar === 1 && chord.beats >= 2) ? 0.5 : 0;
            pushEv(b0 + off1, off1 ? 0.5 : 1, m1, t1.spell, t1.deg, 0.22, false);
            if (chord.beats >= 2) {
              const t2 = (phraseBar === 2) ? tones.ninth : tones.fifth;
              const m2 = pickClosestMidiPitch(t2.pc, m1 + contourDir * 2, 62, 80);
              pushEv(b0 + (off1 ? 1.5 : 1), off1 ? 0.5 : 1, m2, t2.spell, t2.deg, 0.19, false);
            }
            if (chord.beats >= 4) {
              const m3 = pickClosestMidiPitch(tones.seventh.pc, prevMidi, 62, 79);
              pushEv(2.5, 1.5, m3, tones.seventh.spell, tones.seventh.deg, 0.21, false);
            }
            return;
          }

          // Swing & Bebop
          const anchorTone = (phraseBar === 0)
            ? ((seed % 2 === 0) ? tones.third : tones.seventh)
            : (phraseBar === 1 ? tones.ninth : tones.seventh);
          const m1 = pickClosestMidiPitch(anchorTone.pc, prevMidi + contourDir * 2, 62, 80);

          if (chord.beats === 1) {
            pushEv(b0, 1, m1, anchorTone.spell, anchorTone.deg, 0.23, false);
            return;
          }
          if (phraseBar === 0) {
            pushEv(b0, 1, m1, anchorTone.spell, anchorTone.deg, 0.24, false);
            const m2 = pickClosestMidiPitch(tones.fifth.pc, m1 + contourDir * 2, 62, 81);
            pushEv(b0 + 1, 0.5, m2, tones.fifth.spell, tones.fifth.deg, 0.20, false);
            const m3 = pickClosestMidiPitch(tones.ninth.pc, m2, 62, 81);
            pushEv(b0 + 1.5, 0.5, m3, tones.ninth.spell, tones.ninth.deg, 0.19, false);
          } else if (phraseBar === 1) {
            pushEv(b0 + 0.5, 0.5, m1, anchorTone.spell, anchorTone.deg, 0.21, false);
            const m2 = pickClosestMidiPitch(tones.third.pc, m1 - contourDir * 2, 62, 79);
            pushEv(b0 + 1, 1, m2, tones.third.spell, tones.third.deg, 0.23, false);
          } else {
            pushEv(b0, 0.5, m1, anchorTone.spell, anchorTone.deg, 0.24, false);
            const m2 = pickClosestMidiPitch(tones.ninth.pc, m1 + 2, 64, 81);
            pushEv(b0 + 0.5, 0.5, m2, tones.ninth.spell, tones.ninth.deg, 0.21, false);
            const m3 = pickClosestMidiPitch(tones.fifth.pc, m2 - 2, 62, 80);
            pushEv(b0 + 1, 1, m3, tones.fifth.spell, tones.fifth.deg, 0.22, false);
          }

          if (chord.beats >= 4) {
            const midTone = (phraseBar === 2) ? tones.third : tones.seventh;
            const mMid = pickClosestMidiPitch(midTone.pc, prevMidi, 62, 79);
            pushEv(2, 1, mMid, midTone.spell, midTone.deg, 0.21, false);

            const target = pickClosestMidiPitch(nextTones.third.pc, prevMidi, 62, 79);
            if (phraseBar === 2 || style === 'bebop') {
              pushEv(3, 0.5, target + 1, spellApproach(target + 1, target), 'apr', 0.18, true);
              pushEv(3.5, 0.5, target - 1, spellApproach(target - 1, target), 'apr', 0.20, true);
            } else {
              const apr = target + (target >= prevMidi ? -1 : 1);
              pushEv(3.5, 0.5, apr, spellApproach(apr, target), 'apr', 0.19, true);
            }
          }
        });

        planBars.push(events);
      });
    }

    cachedMelodyPlanSig = sig;
    cachedMelodyPlanBars = planBars;
    return planBars;
  }

  function playMelodyNote(midi, time, duration, volume = 0.24, dest = null) {
    if (!audioCtx || !masterGain) return;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();
    // Warm jazz flute / hollowbody lead tone clearly distinct from comping chords
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);

    const g2 = audioCtx.createGain();
    g2.gain.setValueAtTime(0.18, time);
    osc2.connect(g2);
    g2.connect(filter);
    osc1.connect(filter);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, time);
    filter.Q.setValueAtTime(0.9, time);

    const peak = Math.max(0.01, Math.min(0.45, volume));
    const endT = time + Math.max(0.08, duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(peak * 0.65, time + Math.min(0.18, duration * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0001, endT + 0.04);

    filter.connect(gain);
    gain.connect(dest || masterGain);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(endT + 0.05);
    osc2.stop(endT + 0.05);
  }

  function pickClosestMidiPitch(pc, refMidi, minMidi = 60, maxMidi = 79) {
    let best = minMidi + mod12(pc - mod12(minMidi));
    let bestDist = 999;
    for (let m = minMidi; m <= maxMidi; m++) {
      if (mod12(m) === mod12(pc)) {
        const d = Math.abs(m - refMidi);
        if (d < bestDist) { bestDist = d; best = m; }
      }
    }
    return best;
  }

  function hasActiveCustomMelody() {
    return state.mode === 'custom' && Array.isArray(state.customMelodyNotes) && state.customMelodyNotes.length > 0;
  }

  function scheduleMelodyForBeat(chord, barIdx, beatInBar, time, beatDur, style, mVol, swing, bars) {
    // 1. If in Section 3 (Mi Progresión) with an imported .xml/.mid melody, play its events synced to current beat!
    if (hasActiveCustomMelody()) {
      const ts = getActiveTimeSig();
      const qStart = barIdx * ts.quartersPerBar + beatInBar * ts.stepQuarters;
      const qEnd = qStart + ts.stepQuarters;
      const modelKeyPc = state.activeModel ? state.activeModel.keyPc : 0;
      state.customMelodyNotes.forEach(ev => {
        if (ev.beat >= qStart - 0.01 && ev.beat < qEnd - 0.01) {
          const offsetSec = Math.max(0, (ev.beat - qStart) * beatDur);
          const durSec = Math.max(0.09, (ev.dur || 0.75) * beatDur * 0.92);
          const gainVol = (chord && chord.isPickup) ? 0.32 * mVol : 0.27 * mVol;
          playMelodyNote(ev.midi, time + offsetSec, durSec, gainVol);
          const info = spelledMidiInfo(ev.midi, ev.spell || noteName(ev.midi, modelKeyPc));
          const delayMs = audioCtx ? Math.max(0, (time + offsetSec - audioCtx.currentTime) * 1000) : 0;
          updateMelodyLiveBadge(`${chord && chord.isPickup ? 'Anacrusa' : 'Melodía'}: ${info.label}`, delayMs);
        }
      });
      return;
    }

    // 2. Unified pre-computed melody plan (exact 1:1 match with Lead Sheet notation)
    const model = state.activeModel;
    const keyPc = model ? model.keyPc : 0;
    const seedKey = state.mode === 'repertoire' ? state.repId : (state.mode === 'walking' ? state.walkingTopic : 'custom');
    const mode = state.melodyMode || 'guide_tones';
    const planBars = buildMelodyPlanForBars(bars, mode, state.guideStartNote || '3', style, keyPc, seedKey);
    const barEvents = planBars[barIdx] || [];
    const applySwing = (style === 'swing' || style === 'bebop');

    barEvents.forEach(ev => {
      if (ev.startBeat >= beatInBar - 0.001 && ev.startBeat < beatInBar + 1 - 0.001) {
        const frac = ev.startBeat - beatInBar;
        const swungFrac = (applySwing && Math.abs(frac - 0.5) < 0.02) ? swing : frac;
        const offsetSec = Math.max(0, swungFrac * beatDur);
        let durBeats = ev.durBeats;
        if (applySwing && Math.abs(durBeats - 0.5) < 0.02) {
          durBeats = (Math.abs(frac - 0.5) < 0.02) ? (1 - swing) : swing;
        }
        const durSec = Math.max(0.09, durBeats * beatDur * (mode === 'guide_tones' ? 0.94 : 0.9));
        playMelodyNote(ev.midi, time + offsetSec, durSec, (ev.vel || 0.22) * mVol);

        if (ev.startBeat === beatInBar || mode === 'guide_tones') {
          const info = spelledMidiInfo(ev.midi, ev.spell);
          const delayMs = audioCtx ? Math.max(0, (time + offsetSec - audioCtx.currentTime) * 1000) : 0;
          const prefix = mode === 'guide_tones' ? 'Guía' : 'Frase';
          updateMelodyLiveBadge(`${prefix}: ${ev.deg} (${info.label})`, delayMs);
        }
      }
    });
  }

  function parseSimpleMidiMelody(arrayBuffer) {
    const d = new Uint8Array(arrayBuffer);
    if (d.length < 14 || d[0] !== 0x4D || d[1] !== 0x54 || d[2] !== 0x68 || d[3] !== 0x64) return [];
    const ppq = (d[12] << 8) | d[13];
    if (!ppq) return [];
    let pos = 14;
    const tracks = [];
    let midiTimeSig = null;
    while (pos + 8 <= d.length) {
      const isTrk = d[pos] === 0x4D && d[pos + 1] === 0x54 && d[pos + 2] === 0x72 && d[pos + 3] === 0x6B;
      const len = (d[pos + 4] << 24) | (d[pos + 5] << 16) | (d[pos + 6] << 8) | d[pos + 7];
      pos += 8;
      const end = Math.min(d.length, pos + len);
      if (isTrk) {
        let p = pos, tick = 0, runStatus = 0;
        const active = new Map();
        const notes = [];
        while (p < end) {
          let delta = 0, b;
          do { b = d[p++]; delta = (delta << 7) | (b & 0x7F); } while ((b & 0x80) && p < end);
          tick += delta;
          if (p >= end) break;
          let status = d[p];
          if (status < 0x80) { status = runStatus; } else { p++; if (status < 0xF0) runStatus = status; }
          const cmd = status & 0xF0;
          if (cmd === 0x90 || cmd === 0x80) {
            const note = d[p++], vel = d[p++];
            if (cmd === 0x90 && vel > 0) {
              active.set(note, tick);
            } else if (active.has(note)) {
              const st = active.get(note);
              active.delete(note);
              notes.push({ midi: note, beat: st / ppq, dur: Math.max(0.15, (tick - st) / ppq) });
            }
          } else if (cmd === 0xA0 || cmd === 0xB0 || cmd === 0xE0) {
            p += 2;
          } else if (cmd === 0xC0 || cmd === 0xD0) {
            p += 1;
          } else if (status === 0xFF) {
            p++; // meta type
            let mLen = 0;
            do { b = d[p++]; mLen = (mLen << 7) | (b & 0x7F); } while ((b & 0x80) && p < end);
            p += mLen;
          } else if (status === 0xF0 || status === 0xF7) {
            let sLen = 0;
            do { b = d[p++]; sLen = (sLen << 7) | (b & 0x7F); } while ((b & 0x80) && p < end);
            p += sLen;
          } else {
            break;
          }
        }
        if (notes.length) tracks.push(notes);
      }
      pos = end;
    }
    if (!tracks.length) return [];
    // Pick the track with highest average pitch (typically the melody track!)
    tracks.sort((a, b) => {
      const avgA = a.reduce((s, n) => s + n.midi, 0) / a.length;
      const avgB = b.reduce((s, n) => s + n.midi, 0) / b.length;
      return avgB - avgA;
    });
    return tracks[0].sort((a, b) => a.beat - b.beat);
  }

  function detectChordFromPitchWeights(pcWeights, bassPc = -1) {
    const templates = [
      { quality: 'maj7', ivs: [0, 4, 7, 11] },
      { quality: '7',    ivs: [0, 4, 7, 10] },
      { quality: 'm7',   ivs: [0, 3, 7, 10] },
      { quality: 'm7b5', ivs: [0, 3, 6, 10] },
      { quality: '7alt', ivs: [0, 4, 8, 10] }
    ];
    let best = { root: bassPc >= 0 ? bassPc : 0, quality: 'maj7', score: -999 };
    for (let root = 0; root < 12; root++) {
      for (const tpl of templates) {
        let score = 0;
        const set = new Set(tpl.ivs.map(iv => mod12(root + iv)));
        for (let pc = 0; pc < 12; pc++) {
          const w = pcWeights[pc] || 0;
          if (!w) continue;
          if (pc === root) score += w * 1.5;
          else if (set.has(pc)) score += w * 1.2;
          else score -= w * 0.55;
        }
        if (bassPc === root) score += 2.2;
        if (score > best.score) best = { root, quality: tpl.quality, score };
      }
    }
    return best;
  }

  function parseMidiLeadSheet(arrayBuffer) {
    const d = new Uint8Array(arrayBuffer);
    if (d.length < 14 || d[0] !== 0x4D || d[1] !== 0x54 || d[2] !== 0x68 || d[3] !== 0x64) {
      return { title: '', chords: [], melodyNotes: [] };
    }
    const ppq = (d[12] << 8) | d[13];
    if (!ppq) return { title: '', chords: [], melodyNotes: [] };
    let pos = 14;
    const tracks = [];
    let midiTimeSig = null;
    while (pos + 8 <= d.length) {
      const isTrk = d[pos] === 0x4D && d[pos + 1] === 0x54 && d[pos + 2] === 0x72 && d[pos + 3] === 0x6B;
      const len = (d[pos + 4] << 24) | (d[pos + 5] << 16) | (d[pos + 6] << 8) | d[pos + 7];
      pos += 8;
      const end = Math.min(d.length, pos + len);
      if (isTrk) {
        let p = pos, tick = 0, runStatus = 0;
        const active = new Map();
        const notes = [];
        while (p < end) {
          let delta = 0, b;
          do { b = d[p++]; delta = (delta << 7) | (b & 0x7F); } while ((b & 0x80) && p < end);
          tick += delta;
          if (p >= end) break;
          let status = d[p];
          if (status < 0x80) { status = runStatus; } else { p++; if (status < 0xF0) runStatus = status; }
          const cmd = status & 0xF0;
          const ch = status & 0x0F;
          if (cmd === 0x90 || cmd === 0x80) {
            const note = d[p++];
            const vel = d[p++];
            if (ch !== 9) { // ignore percussion channel 10
              const key = (ch << 8) | note;
              if (cmd === 0x90 && vel > 0) {
                active.set(key, tick);
              } else if (active.has(key)) {
                const st = active.get(key);
                active.delete(key);
                notes.push({ midi: note, beat: st / ppq, dur: Math.max(0.15, (tick - st) / ppq) });
              }
            }
          } else if (cmd === 0xA0 || cmd === 0xB0 || cmd === 0xE0) {
            p += 2;
          } else if (cmd === 0xC0 || cmd === 0xD0) {
            p += 1;
          } else if (status === 0xFF) {
            const metaType = d[p++];
            let mLen = 0;
            do { b = d[p++]; mLen = (mLen << 7) | (b & 0x7F); } while ((b & 0x80) && p < end);
            if (metaType === 0x58 && mLen >= 2 && !midiTimeSig && p + 1 < end) {
              const num = d[p];
              const den = Math.pow(2, d[p + 1]);
              midiTimeSig = normalizeTimeSig(num, den, (num === 2 && den === 2) ? 'cut' : '');
            }
            p += mLen;
          } else if (status === 0xF0 || status === 0xF7) {
            let sLen = 0;
            do { b = d[p++]; sLen = (sLen << 7) | (b & 0x7F); } while ((b & 0x80) && p < end);
            p += sLen;
          } else {
            break;
          }
        }
        if (notes.length) tracks.push(notes);
      }
      pos = end;
    }
    if (!tracks.length) return { title: '', chords: [], melodyNotes: [] };
    tracks.sort((a, b) => {
      const avgA = a.reduce((s, n) => s + n.midi, 0) / a.length;
      const avgB = b.reduce((s, n) => s + n.midi, 0) / b.length;
      return avgB - avgA;
    });
    const melodyNotes = tracks[0].sort((a, b) => a.beat - b.beat);
    const harmonyNotes = tracks.length > 1 ? tracks.slice(1).flat() : tracks[0];
    const maxBeat = Math.min(256, Math.ceil(Math.max(...harmonyNotes.map(n => n.beat + n.dur), 4) / 4) * 4);
    const chords = [];
    for (let barStart = 0; barStart < maxBeat; barStart += 4) {
      const analyzeWindow = (wStart, wEnd) => {
        const w = new Array(12).fill(0);
        let lowMidi = 999;
        harmonyNotes.forEach(n => {
          const ov = Math.min(n.beat + n.dur, wEnd) - Math.max(n.beat, wStart);
          if (ov > 0.05) {
            w[mod12(n.midi)] += ov;
            if (n.midi < lowMidi) lowMidi = n.midi;
          }
        });
        const totalW = w.reduce((a, b) => a + b, 0);
        return { w, totalW, bassPc: lowMidi < 999 ? mod12(lowMidi) : -1 };
      };
      const firstHalf = analyzeWindow(barStart, barStart + 2);
      const secondHalf = analyzeWindow(barStart + 2, barStart + 4);
      if (firstHalf.totalW > 0.2 && secondHalf.totalW > 0.2) {
        const c1 = detectChordFromPitchWeights(firstHalf.w, firstHalf.bassPc);
        const c2 = detectChordFromPitchWeights(secondHalf.w, secondHalf.bassPc);
        if (c1.root !== c2.root || c1.quality !== c2.quality) {
          chords.push({ root: c1.root, quality: c1.quality, beats: 2 });
          chords.push({ root: c2.root, quality: c2.quality, beats: 2 });
          continue;
        }
      }
      const fullBar = analyzeWindow(barStart, barStart + 4);
      if (fullBar.totalW > 0.1) {
        const cFull = detectChordFromPitchWeights(fullBar.w, fullBar.bassPc);
        chords.push({ root: cFull.root, quality: cFull.quality, beats: 4 });
      } else if (chords.length) {
        const prev = chords[chords.length - 1];
        chords.push({ root: prev.root, quality: prev.quality, beats: 4 });
      }
    }
    return { title: '', timeSig: midiTimeSig, chords: chords.slice(0, 64), melodyNotes };
  }

  function mapMusicXmlKindToQuality(kindText, degrees = []) {
    const k = String(kindText || '').toLowerCase().trim();
    const hasAlt = degrees.some(d => (d.val === 5 && (d.alter === 1 || d.alter === -1)) || (d.val === 9 && (d.alter === 1 || d.alter === -1)));
    if (k.includes('half-diminished') || k === 'm7b5') return 'm7b5';
    if (k.includes('diminished')) return 'm7b5';
    if (k.includes('minor')) return 'm7';
    if (k.includes('dominant') || k === '7' || k === '9' || k === '13' || k === '11') return hasAlt ? '7alt' : '7';
    if (k.includes('augmented')) return '7alt';
    if (k.includes('major')) return 'maj7';
    return 'maj7';
  }

  function parseMusicXmlLeadSheet(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    if (!doc || doc.querySelector('parsererror')) return { title: '', chords: [], melodyNotes: [] };
    const titleEl = doc.querySelector('work-title') || doc.querySelector('movement-title');
    const title = titleEl ? titleEl.textContent.trim().slice(0, 36) : '';
    const part = doc.querySelector('part');
    if (!part) return { title, chords: [], melodyNotes: [] };

    const measures = Array.from(part.querySelectorAll('measure'));
    let divisions = 1;
    let timeSig = normalizeTimeSig(4, 4, '');
    let hasParsedTimeSig = false;
    let xmlKeyPc = null;
    const rawMeasures = [];
    let activeEndingNums = [];

    measures.forEach((meas, mIdx) => {
      const divEl = meas.querySelector('attributes > divisions');
      if (divEl && Number(divEl.textContent) > 0) divisions = Number(divEl.textContent);
      const timeEl = meas.querySelector('attributes > time');
      if (timeEl) {
        const bNum = Number(timeEl.querySelector('beats')?.textContent || 0);
        const bDen = Number(timeEl.querySelector('beat-type')?.textContent || 0);
        const bSym = timeEl.getAttribute('symbol') || '';
        if (bNum > 0 && bDen > 0) {
          const parsedTs = normalizeTimeSig(bNum, bDen, bSym);
          if (!hasParsedTimeSig) {
            timeSig = parsedTs;
            hasParsedTimeSig = true;
          }
        }
      }
      if (xmlKeyPc === null) {
        const fifthsEl = meas.querySelector('attributes > key > fifths');
        if (fifthsEl && fifthsEl.textContent.trim() !== '') {
          const fifths = Number(fifthsEl.textContent.trim());
          if (Number.isFinite(fifths)) xmlKeyPc = mod12(fifths * 7);
        }
      }

      // Repeat barlines, volta brackets (casillas), segno, coda, D.S., D.C., Fine
      let repeatStart = false;
      let repeatEnd = false;
      let endingStartNums = null;
      let endingEndsHere = false;
      Array.from(meas.querySelectorAll('barline')).forEach(bl => {
        const rep = bl.querySelector('repeat');
        if (rep) {
          const dir = (rep.getAttribute('direction') || '').toLowerCase();
          if (dir === 'forward') repeatStart = true;
          else if (dir === 'backward') repeatEnd = true;
        }
        const endEl = bl.querySelector('ending');
        if (endEl) {
          const eType = (endEl.getAttribute('type') || '').toLowerCase();
          const nums = (endEl.getAttribute('number') || '').split(/[,\s]+/).map(Number).filter(n => Number.isFinite(n) && n > 0);
          if (eType === 'start' && nums.length) endingStartNums = nums;
          if (eType === 'stop' || eType === 'discontinue') endingEndsHere = true;
        }
      });
      if (endingStartNums) activeEndingNums = endingStartNums;
      const measureEndingNums = [...activeEndingNums];
      if (endingEndsHere) activeEndingNums = [];

      let hasSegno = Boolean(meas.querySelector('direction-type > segno') || meas.querySelector('sound[segno]'));
      let hasCoda = Boolean(meas.querySelector('direction-type > coda') || meas.querySelector('sound[coda]'));
      let hasToCoda = Boolean(meas.querySelector('sound[tocoda]'));
      let hasDS = Boolean(meas.querySelector('sound[dalsegno]'));
      let hasDC = Boolean(meas.querySelector('sound[dacapo]'));
      let hasFine = Boolean(meas.querySelector('sound[fine]'));

      Array.from(meas.querySelectorAll('direction-type > words, direction-type > rehearsal')).forEach(wEl => {
        const txt = (wEl.textContent || '').trim();
        if (/\bD\.?\s*S\.?\b/i.test(txt)) hasDS = true;
        if (/\bD\.?\s*C\.?\b/i.test(txt)) hasDC = true;
        if (/\bTo\s+Coda\b|\bal\s+Coda\b/i.test(txt) && !hasDS && !hasDC) hasToCoda = true;
        if (/\bTo\s+Coda\b/i.test(txt)) hasToCoda = true;
        if (/^\s*Coda\s*$/i.test(txt)) hasCoda = true;
        if (/\bFine\b/i.test(txt) && !hasDS && !hasDC) hasFine = true;
        if (/\bSegno\b/i.test(txt) && !hasDS) hasSegno = true;
      });

      let cursorTicks = 0;
      const barChords = [];
      const barMelody = [];

      Array.from(meas.children).forEach(node => {
        const tag = node.tagName.toLowerCase();
        if (tag === 'backup') {
          const dur = Number(node.querySelector('duration')?.textContent || 0);
          cursorTicks = Math.max(0, cursorTicks - dur);
        } else if (tag === 'forward') {
          const dur = Number(node.querySelector('duration')?.textContent || 0);
          cursorTicks += dur;
        } else if (tag === 'harmony') {
          const rootStep = node.querySelector('root > root-step')?.textContent?.trim();
          const rootAlter = Number(node.querySelector('root > root-alter')?.textContent || 0);
          const kindEl = node.querySelector('kind');
          const kindText = kindEl ? (kindEl.textContent.trim() || kindEl.getAttribute('text') || '') : '';
          const degs = Array.from(node.querySelectorAll('degree')).map(dg => ({
            val: Number(dg.querySelector('degree-value')?.textContent || 0),
            alter: Number(dg.querySelector('degree-alter')?.textContent || 0)
          }));
          if (rootStep && LETTERS.includes(rootStep)) {
            const rootPc = mod12(LETTER_PC[LETTERS.indexOf(rootStep)] + rootAlter);
            const quality = mapMusicXmlKindToQuality(kindText, degs);
            const beatInBar = Math.min(timeSig.quartersPerBar - 0.25, Math.max(0, cursorTicks / divisions));
            barChords.push({ root: rootPc, quality, beatInBar });
          }
        } else if (tag === 'note') {
          if (node.querySelector('grace')) return;
          const isChordTone = Boolean(node.querySelector('chord'));
          const durTicks = Number(node.querySelector('duration')?.textContent || 0);
          const durBeats = Math.max(0.25, durTicks / divisions);
          const isRest = Boolean(node.querySelector('rest'));
          const startBeatInBar = cursorTicks / divisions;
          if (!isChordTone) {
            if (!isRest) {
              const step = node.querySelector('pitch > step')?.textContent?.trim();
              const alter = Number(node.querySelector('pitch > alter')?.textContent || 0);
              const octave = Number(node.querySelector('pitch > octave')?.textContent || 4);
              if (step && LETTERS.includes(step)) {
                const midi = (octave + 1) * 12 + LETTER_PC[LETTERS.indexOf(step)] + alter;
                const accStr = alter === 1 ? '#' : (alter === -1 ? 'b' : '');
                const spell = step + accStr;
                const ties = Array.from(node.querySelectorAll('tie')).map(t => t.getAttribute('type'));
                barMelody.push({ midi, startBeatInBar, dur: durBeats, spell, isTieStop: ties.includes('stop') });
              }
            }
            cursorTicks += durTicks;
          }
        }
      });

      const totalBarQuarters = cursorTicks / divisions;
      const isPickup = (mIdx === 0) && (
        meas.getAttribute('implicit') === 'yes' ||
        meas.getAttribute('number') === '0' ||
        (barChords.length === 0 && totalBarQuarters > 0.05 && totalBarQuarters < timeSig.quartersPerBar - 0.05)
      );
      const pickupShift = isPickup ? Math.max(0, timeSig.quartersPerBar - totalBarQuarters) : 0;

      rawMeasures.push({
        barChords, barMelody, isPickup, pickupShift,
        repeatStart, repeatEnd, endingNums: measureEndingNums,
        hasSegno, hasCoda, hasToCoda, hasDS, hasDC, hasFine
      });
    });

    // Unroll musical roadmap (repeats, 1st/2nd voltas, Segno, D.S., D.C., To Coda, Coda, Fine)
    const firstNonPickup = rawMeasures.findIndex(m => !m.isPickup);
    const segnoIdx = rawMeasures.findIndex(m => m.hasSegno);
    // Find Coda destination (prefer second coda occurrence or coda after DS/ToCoda)
    let codaIdx = -1;
    for (let i = rawMeasures.length - 1; i >= 0; i--) {
      if (rawMeasures[i].hasCoda && !rawMeasures[i].hasToCoda) { codaIdx = i; break; }
    }
    const unrolled = [];
    const maxUnrolledBars = 96;
    let idx = 0;
    let repeatAnchor = firstNonPickup >= 0 ? firstNonPickup : 0;
    let passMap = new Map();
    let jumpedOnce = false;
    let safety = 0;

    while (idx >= 0 && idx < rawMeasures.length && unrolled.length < maxUnrolledBars && safety++ < 400) {
      const m = rawMeasures[idx];
      if (m.repeatStart) repeatAnchor = idx;

      const curPass = (passMap.get(repeatAnchor) || 0) + 1;
      // Volta / Casilla check: skip ending bars that don't match the current pass
      if (m.endingNums.length && !m.endingNums.includes(curPass)) {
        idx++;
        continue;
      }

      // Build human-readable navigation badge for this bar
      const tags = [];
      if (m.repeatStart) tags.push('|:');
      if (m.hasSegno) tags.push('𝄋 Segno');
      if (m.hasCoda && idx === codaIdx) tags.push('⊕ Coda');
      if (m.endingNums.length) tags.push(`${m.endingNums.join(',')}ª`);
      if (m.hasToCoda && jumpedOnce) tags.push('→ Coda');
      if (m.repeatEnd && curPass === 1) tags.push(':|');
      if (m.hasDS && !jumpedOnce) tags.push('D.S.');
      if (m.hasDC && !jumpedOnce) tags.push('D.C.');
      if (m.hasFine && jumpedOnce) tags.push('Fine');

      unrolled.push({ m, navTag: tags.join(' ') });

      if (jumpedOnce && m.hasFine) break;
      if (jumpedOnce && m.hasToCoda && codaIdx >= 0 && codaIdx > idx) {
        idx = codaIdx;
        continue;
      }
      if (m.repeatEnd && curPass < 2) {
        passMap.set(repeatAnchor, curPass);
        idx = repeatAnchor;
        continue;
      }
      if ((m.hasDS || m.hasDC) && !jumpedOnce) {
        jumpedOnce = true;
        passMap = new Map();
        idx = (m.hasDS && segnoIdx >= 0) ? segnoIdx : (firstNonPickup >= 0 ? firstNonPickup : 0);
        continue;
      }
      idx++;
    }

    const chords = [];
    const melodyNotes = [];
    unrolled.forEach((step, outBarIdx) => {
      const { m, navTag } = step;
      const barOffsetQuarters = outBarIdx * timeSig.quartersPerBar;
      m.barMelody.forEach(n => {
        if (n.isTieStop && melodyNotes.length && melodyNotes[melodyNotes.length - 1].midi === n.midi) {
          melodyNotes[melodyNotes.length - 1].dur += n.dur;
        } else {
          melodyNotes.push({
            midi: n.midi,
            beat: barOffsetQuarters + m.pickupShift + n.startBeatInBar,
            dur: n.dur,
            spell: n.spell
          });
        }
      });

      if (m.isPickup) {
        chords.push({ root: 0, quality: 'nc', beats: 4, isPickup: true, navTag });
      } else if (m.barChords.length >= 2) {
        chords.push({ root: m.barChords[0].root, quality: m.barChords[0].quality, beats: 2, navTag });
        chords.push({ root: m.barChords[1].root, quality: m.barChords[1].quality, beats: 2 });
      } else if (m.barChords.length === 1) {
        chords.push({ root: m.barChords[0].root, quality: m.barChords[0].quality, beats: 4, navTag });
      } else if (chords.length) {
        const prev = chords[chords.length - 1];
        if (prev.isPickup) {
          chords.push({ root: Number.isInteger(xmlKeyPc) ? xmlKeyPc : 0, quality: 'maj7', beats: 4, navTag });
        } else {
          chords.push({ root: prev.root, quality: prev.quality, beats: 4, navTag });
        }
      }
    });

    return { title, keyPc: xmlKeyPc, timeSig, chords: chords.slice(0, 96), melodyNotes };
  }

  function applyImportedLeadSheet(parsed, fileName) {
    const cleanName = (parsed.title || fileName || 'Lead Sheet').replace(/\.(xml|musicxml|mid|midi)$/i, '').slice(0, 28);
    if (!parsed.chords.length && !parsed.melodyNotes.length) {
      window.alert('No se encontraron notas ni cifrados válidos en el archivo (.xml / .musicxml / .mid).');
      return;
    }
    if (parsed.chords.length) {
      state.mode = 'custom';
      state.customChords = parsed.chords;
      state.customKeyPc = Number.isInteger(parsed.keyPc) ? parsed.keyPc : null;
      state.customTimeSig = parsed.timeSig ? { num: parsed.timeSig.num, den: parsed.timeSig.den, symbol: parsed.timeSig.symbol } : normalizeTimeSig(4, 4, '');
      state.customStrategy = 'auto';
      state.disabledDevBars = {};
      state.barOverrides = {};
      state.selectedBarIdx = 0;
      state.selectedChordIdx = 0;
      state.audioVersion = 'developed';
    }
    if (parsed.melodyNotes.length) {
      state.customMelodyNotes = parsed.melodyNotes;
      state.customMelodyName = cleanName;
      state.tracks.melody = true;
    }
    state.showLeadSheet = true;
    invalidateMelodyPlanCache();
    updateAudioABButtons();
    syncControlsFromState();
    saveConfig();
    renderAll();
  }

  function handleLeadSheetFileUpload(file) {
    if (!file) return;
    const isXml = /\.(xml|musicxml)$/i.test(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = isXml
          ? parseMusicXmlLeadSheet(String(reader.result || ''))
          : parseMidiLeadSheet(reader.result);
        applyImportedLeadSheet(parsed, file.name);
      } catch (err) {
        window.alert('Error al leer el archivo Lead Sheet. Verifica que sea un MusicXML (.xml/.musicxml) o MIDI (.mid) válido.');
      }
    };
    if (isXml) reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  }

  function recordKeyMastery(keyPc) {
    if (!Number.isInteger(keyPc)) return;
    const k = String(mod12(keyPc));
    if (!state.keyMastery || typeof state.keyMastery !== 'object') state.keyMastery = {};
    state.keyMastery[k] = (Number(state.keyMastery[k]) || 0) + 1;
  }

  function handleCycleComplete() {
    completedLoops++;
    if (state.activeModel && Number.isInteger(state.activeModel.keyPc)) {
      recordKeyMastery(state.activeModel.keyPc);
      saveConfig();
    }
    if (state.activeEvaluationModId) {
      completeModuleEvaluation();
      return;
    }
    if (state.activeGuidedModId && !state.loopEnabled && !state.circle4ths && !state.autoTempo) {
      const mod = STUDY_MODULES.find(m => m.id === state.activeGuidedModId);
      if (mod) {
        const cur = getModuleProg(mod.id);
        const activeIdx = (Number.isInteger(state.activeGuidedStepIdx) && state.activeGuidedStepIdx >= 0 && state.activeGuidedStepIdx < mod.criteria.length)
          ? state.activeGuidedStepIdx
          : Math.max(0, cur.checks.findIndex(c => !c));
        // If this guided lesson rotates through 4 recurrent keys, repeat 4 times per key with advance warning!
        if (state.mode === 'walking' && Array.isArray(state.guidedLessonKeys) && state.guidedLessonKeys.length > 1) {
          const curKIdx = Number.isInteger(state.guidedKeyStepIdx) ? state.guidedKeyStepIdx : 0;
          const curRep = Number.isInteger(state.guidedKeyRepCount) ? state.guidedKeyRepCount : 1;
          const kSuffix = state.guidedKeysMinor ? 'm' : '';
          if (curRep < GUIDED_REPS_PER_KEY) {
            state.guidedKeyRepCount = curRep + 1;
            hideKeyChangeNotice();
            renderGuidedStudyBanner();
            return;
          }
          if (curKIdx + 1 < state.guidedLessonKeys.length) {
            state.guidedKeyStepIdx = curKIdx + 1;
            state.guidedKeyRepCount = 1;
            state.keyWalking = state.guidedLessonKeys[state.guidedKeyStepIdx];
            if (state.guidedBaseStringSet) {
              state.stringSet = getAlternatingStringSetForKeyStep(state.guidedBaseStringSet, state.guidedKeyStepIdx);
            }
            if (els.selectKeyWalking) els.selectKeyWalking.value = String(state.keyWalking);
            syncControlsFromState();
            const strBadge = getStringTagForSet(state.stringSet);
            const newKeyLabel = `${noteName(state.keyWalking)}${kSuffix} (${strBadge})`;
            showKeyChangeNotice(`✓ Cambio de tonalidad → ${newKeyLabel} (Vuelta 1/${GUIDED_REPS_PER_KEY})`, 'confirm', 2400);
            saveConfig();
            renderAll();
            renderGuidedStudyBanner();
            return;
          }
        }
        hideKeyChangeNotice();
        stopPlayback();
        openLessonCompleteModal(mod, activeIdx);
        return;
      }
    }
    if (state.autoTempo && completedLoops % 2 === 0 && state.bpm < 260) {
      state.bpm = Math.min(260, state.bpm + 5);
      els.bpmSlider.value = String(state.bpm);
      els.bpmValue.textContent = String(state.bpm);
      saveConfig();
    }
    if (state.circle4ths && state.mode !== 'custom') {
      if (state.mode === 'walking') {
        state.keyWalking = mod12(state.keyWalking + 5);
        els.selectKeyWalking.value = String(state.keyWalking);
      } else if (state.mode === 'repertoire') {
        state.keyRep = mod12(state.keyRep + 5);
        els.selectKeyRep.value = String(state.keyRep);
      }
      saveConfig();
      renderAll();
    }
  }

  function advanceBeat() {
    const bars = getActivePlaybackBars();
    const totalBars = Math.max(1, bars.length);
    const ts = getActiveTimeSig();
    const beatDur = (60 / state.bpm) * ts.stepQuarters;
    nextBeatTime += beatDur;
    playBeatInBar++;
    if (playBeatInBar >= ts.stepsPerBar) {
      playBeatInBar = 0;
      const finishedBar = bars[playBarIdx];
      const isRepEnd = Boolean(finishedBar && finishedBar[0] && finishedBar[0].repeatEnd);
      if (!state.loopEnabled && isRepEnd && !repeatPassDone.has(playBarIdx)) {
        repeatPassDone.add(playBarIdx);
        // Jump back to nearest preceding repeatStart (|:), or bar 0
        let repStartIdx = 0;
        for (let k = playBarIdx; k >= 0; k--) {
          if (bars[k] && bars[k][0] && bars[k][0].repeatStart) { repStartIdx = k; break; }
        }
        playBarIdx = repStartIdx;
        return;
      }
      playBarIdx++;
      // On 2nd pass of a repeat, skip Casilla 1 (voltaNum === 1) and jump straight to Casilla 2!
      if (!state.loopEnabled && playBarIdx < totalBars) {
        const nextBarFirst = bars[playBarIdx] && bars[playBarIdx][0];
        if (nextBarFirst && nextBarFirst.voltaNum === 1) {
          let v1End = playBarIdx;
          while (v1End + 1 < totalBars && bars[v1End + 1] && bars[v1End + 1][0] && bars[v1End + 1][0].voltaNum === 1) {
            v1End++;
          }
          if (repeatPassDone.has(v1End)) {
            playBarIdx = v1End + 1;
          }
        }
      }
      if (state.loopEnabled) {
        if (playBarIdx > state.loopEnd || playBarIdx < state.loopStart) {
          playBarIdx = state.loopStart;
          handleCycleComplete();
        }
      } else if (playBarIdx >= totalBars) {
        playBarIdx = 0;
        repeatPassDone.clear();
        handleCycleComplete();
      }
    }
  }

  function startPlayback() {
    const bars = getActivePlaybackBars();
    if (!bars.length) return;
    ensureAudio();
    state.isPlaying = true;
    completedLoops = 0;
    repeatPassDone.clear();
    invalidateMelodyPlanCache();
    playBarIdx = state.loopEnabled ? state.loopStart : state.selectedBarIdx;
    if (playBarIdx >= bars.length) playBarIdx = 0;
    const startingOnPickup = Boolean(bars[playBarIdx] && bars[playBarIdx][0] && bars[playBarIdx][0].isPickup);
    countInRemaining = (state.countIn && !startingOnPickup) ? 4 : 0;
    playBeatInBar = 0;
    state.selectedBarIdx = playBarIdx;
    state.selectedChordIdx = 0;
    highlightActiveChordButton();
    renderInspector();
    scrollActiveChordIntoView(true);

    els.playIcon.textContent = '⏹';
    els.playLabel.textContent = 'Detener';
    els.btnPlayToggle.classList.replace('bg-amber-500', 'bg-rose-500');
    els.btnPlayToggle.classList.replace('hover:bg-amber-600', 'hover:bg-rose-600');

    // Acompañamiento automático al dar Play: ubica de inmediato el acorde / diagrama / partitura en pantalla
    state.selectedBarIdx = playBarIdx;
    state.selectedChordIdx = 0;
    highlightActiveChordButton();
    renderInspector();
    scrollActiveChordIntoView(true);

    const runScheduler = () => {
      if (!state.isPlaying || !audioCtx) return;
      nextBeatTime = audioCtx.currentTime + 0.08;
      const tick = () => {
        if (!state.isPlaying || !audioCtx) return;
        if (audioCtx.state !== 'running') {
          try { audioCtx.resume().catch(() => {}); } catch (_) {}
          return;
        }
        while (nextBeatTime < audioCtx.currentTime + 0.14) {
          if (countInRemaining > 0) {
            const beatNum = 4 - countInRemaining;
            scheduleCountInBeat(beatNum, nextBeatTime);
            nextBeatTime += 60 / state.bpm;
            countInRemaining--;
          } else {
            scheduleBeat(playBarIdx, playBeatInBar, nextBeatTime);
            advanceBeat();
          }
        }
      };
      tick();
      schedulerTimer = setInterval(tick, 30);
    };

    if (audioCtx && audioCtx.state !== 'running') {
      audioCtx.resume().then(runScheduler).catch(runScheduler);
    } else {
      runScheduler();
    }
  }

  function stopPlayback() {
    state.isPlaying = false;
    countInRemaining = 0;
    updateMelodyLiveBadge('');
    updateLeadSheetPlayhead(-1, -1);
    if (els.countInBadge) els.countInBadge.classList.add('hidden');
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    els.playIcon.textContent = '▶';
    els.playLabel.textContent = 'Reproducir';
    els.btnPlayToggle.classList.replace('bg-rose-500', 'bg-amber-500');
    els.btnPlayToggle.classList.replace('hover:bg-rose-600', 'hover:bg-amber-600');
    updateBeatDotsUI(-1);
  }

  /* =====================================================================
     9. RENDERERS: FRETBOARD SVG, CHORD BOX SVG, VOICE LEADING & BARS
  ===================================================================== */
  function getScaleIntervalsForChord(type) {
    if (type.startsWith('maj')) return [0, 2, 4, 5, 7, 9, 11]; // Jónica
    if (type === '7alt') return [0, 1, 3, 4, 6, 8, 10]; // Alterada
    if (type === '7b5') return [0, 2, 4, 6, 7, 9, 10]; // Lidia b7
    if (type === '7' || type === '9' || type === '13' || type.startsWith('7/')) return [0, 2, 4, 5, 7, 9, 10]; // Mixolidia
    if (type === 'mMaj7') return [0, 2, 3, 5, 7, 9, 11]; // Menor Melódica
    if (type.startsWith('m7b5')) return [0, 1, 3, 5, 6, 8, 10]; // Locria
    if (type === 'dim7') return [0, 2, 3, 5, 6, 8, 9, 11]; // Disminuida T-ST
    if (type === 'aug') return [0, 2, 4, 6, 8, 10]; // Tonos enteros
    return [0, 2, 3, 5, 7, 9, 10]; // Dórica
  }

  function renderFretboard(voicing, keyPc, chordObj = null, activeBarChords = null, nextChordObj = null) {
    const numFrets = 15;
    const isLeft = state.leftHanded;
    const leftPad = isLeft ? 18 : 48;
    const rightPad = isLeft ? 48 : 18;
    const topPad = 24;
    const bottomPad = 28;
    const width = 760;
    const height = 188;
    const boardW = width - leftPad - rightPad;
    const boardH = height - topPad - bottomPad;
    const fretW = boardW / numFrets;
    const stringGap = boardH / 5;
    const isDark = document.documentElement.classList.contains('dark');

    const fretLineX = (f) => isLeft ? (leftPad + (numFrets - f) * fretW) : (leftPad + f * fretW);
    const fretCenterX = (f) => {
      if (f === 0) return isLeft ? (leftPad + boardW + 1) : (leftPad - 1);
      return isLeft ? (leftPad + (numFrets - f + 0.5) * fretW) : (leftPad + (f - 0.5) * fretW);
    };

    const bgBoard = isDark ? '#1e293b' : '#f8fafc';
    const fretColor = isDark ? '#475569' : '#cbd5e1';
    const nutColor = isDark ? '#e2e8f0' : '#334155';
    const stringColor = isDark ? '#94a3b8' : '#64748b';
    const textMuted = isDark ? '#94a3b8' : '#64748b';
    const inlayColor = isDark ? '#334155' : '#e2e8f0';

    const noteMap = new Map();
    (voicing.notes || []).forEach(n => noteMap.set(n.stringIdx, n));

    let svg = `<svg viewBox="0 0 ${width} ${height}" class="w-full h-auto select-none">`;
    svg += `<rect x="${leftPad}" y="${topPad - 6}" width="${boardW}" height="${boardH + 12}" rx="6" fill="${bgBoard}" />`;

    // Fret inlays (3, 5, 7, 9, 12, 15)
    [3, 5, 7, 9, 12, 15].forEach(f => {
      const cx = fretCenterX(f);
      if (f === 12) {
        svg += `<circle cx="${cx}" cy="${topPad + stringGap * 1.5}" r="4.5" fill="${inlayColor}" />`;
        svg += `<circle cx="${cx}" cy="${topPad + stringGap * 3.5}" r="4.5" fill="${inlayColor}" />`;
      } else {
        svg += `<circle cx="${cx}" cy="${topPad + stringGap * 2.5}" r="4.5" fill="${inlayColor}" />`;
      }
    });

    // Fret wires & numbers
    for (let f = 0; f <= numFrets; f++) {
      const x = fretLineX(f);
      svg += `<line x1="${x}" y1="${topPad - 4}" x2="${x}" y2="${topPad + boardH + 4}" stroke="${f === 0 ? nutColor : fretColor}" stroke-width="${f === 0 ? 4 : 1.5}" />`;
      if (f > 0) {
        const cx = fretCenterX(f);
        const isMarker = [3, 5, 7, 9, 12, 15].includes(f);
        svg += `<text x="${cx}" y="${height - 8}" text-anchor="middle" font-size="10" font-family="JetBrains Mono, monospace" font-weight="${isMarker ? '800' : '600'}" fill="${isMarker ? '#f59e0b' : textMuted}">${f}</text>`;
      }
    }

    // Strings (stringIdx 5 = 1st string high e at top, stringIdx 0 = 6th string low E at bottom)
    for (let s = 0; s < 6; s++) {
      const row = 5 - s;
      const y = topPad + row * stringGap;
      const thickness = 1 + (5 - s) * 0.25;
      const active = noteMap.has(s);
      svg += `<line x1="${leftPad}" y1="${y}" x2="${leftPad + boardW}" y2="${y}" stroke="${stringColor}" stroke-width="${thickness}" opacity="${active ? '0.95' : '0.45'}" />`;
      const lblX = isLeft ? (leftPad + boardW + 10) : (leftPad - 10);
      const anchor = isLeft ? 'start' : 'end';
      const muteX = isLeft ? (leftPad + boardW + 26) : (leftPad - 26);
      svg += `<text x="${lblX}" y="${y + 3.5}" text-anchor="${anchor}" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700" fill="${active ? '#f59e0b' : textMuted}">${STRING_LABELS[s].split(' ')[0]}</text>`;
      if (!active) {
        svg += `<text x="${muteX}" y="${y + 3.5}" text-anchor="middle" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700" fill="${textMuted}">×</text>`;
      }
    }

    // Optional semi-transparent scale overlay behind the voicing
    if (state.showScaleOverlay && chordObj) {
      const scaleSet = new Set(getScaleIntervalsForChord(chordObj.type).map(iv => mod12(chordObj.rootPc + iv)));
      const occupied = new Set((voicing.notes || []).map(n => `${n.stringIdx}-${n.fret}`));
      for (let s = 0; s < 6; s++) {
        const row = 5 - s;
        const y = topPad + row * stringGap;
        for (let f = 0; f <= numFrets; f++) {
          if (occupied.has(`${s}-${f}`)) continue;
          const midi = STRING_OPEN_MIDI[s] + f;
          const pc = mod12(midi);
          if (scaleSet.has(pc)) {
            const cx = fretCenterX(f);
            const isRoot = pc === chordObj.rootPc;
            svg += `<circle class="fret-note cursor-pointer" data-midi="${midi}" cx="${cx}" cy="${y}" r="${isRoot ? 6.5 : 5}" fill="${isRoot ? 'rgba(244,63,94,0.35)' : 'rgba(56,189,248,0.28)'}" stroke="${isRoot ? '#f43f5e' : '#38bdf8'}" stroke-width="1" />`;
          }
        }
      }
    }

    // Optional Walking Bass dashed path (drawn beneath chord dots)
    const walkPts = [];
    if (state.showWalkingLine && Array.isArray(activeBarChords) && activeBarChords.length > 0) {
      activeBarChords.forEach((ch, idx) => {
        const bassNote = ch.voicing && ch.voicing.notes && ch.voicing.notes[0];
        if (!bassNote) return;
        const x = fretCenterX(bassNote.fret);
        const y = topPad + (5 - bassNote.stringIdx) * stringGap;
        walkPts.push({ x, y, stringIdx: bassNote.stringIdx, fret: bassNote.fret, step: idx + 1, midi: bassNote.midi });
      });
      if (walkPts.length > 1) {
        const polyPts = walkPts.map(p => `${p.x},${p.y}`).join(' ');
        svg += `<polyline points="${polyPts}" fill="none" stroke="#10b981" stroke-width="2.5" stroke-dasharray="5,3" opacity="0.88" />`;
      }
    }

    // Voice-Leading Arrows overlay (common tones / pivot fingers in emerald, half-steps in amber, whole-steps in sky)
    if (state.showVoiceArrows && nextChordObj && nextChordObj.voicing && Array.isArray(nextChordObj.voicing.notes) && nextChordObj.voicing.notes.length) {
      svg += `<defs>
        <marker id="vlArrowAmber" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" /></marker>
        <marker id="vlArrowSky" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#0ea5e9" /></marker>
      </defs>`;
      const nextNotes = nextChordObj.voicing.notes;
      (voicing.notes || []).forEach(n => {
        const target = nextNotes.find(nn => nn.stringIdx === n.stringIdx)
          || nextNotes.reduce((best, nn) => (Math.abs(nn.midi - n.midi) < Math.abs(best.midi - n.midi) ? nn : best), nextNotes[0]);
        if (!target) return;
        const x1 = fretCenterX(n.fret);
        const y1 = topPad + (5 - n.stringIdx) * stringGap;
        const x2 = fretCenterX(target.fret);
        const y2 = topPad + (5 - target.stringIdx) * stringGap;
        const semiDiff = Math.abs(target.midi - n.midi);
        if (semiDiff === 0 && n.stringIdx === target.stringIdx) {
          // Common tone / pivot finger: glowing emerald halo!
          svg += `<circle cx="${x1}" cy="${y1}" r="15.5" fill="none" stroke="#10b981" stroke-width="2.2" stroke-dasharray="4,2" opacity="0.92" />`;
        } else if (semiDiff <= 2) {
          const dx = x2 - x1;
          const dy = y2 - y1;
          const dist = Math.hypot(dx, dy) || 1;
          const ux = dx / dist, uy = dy / dist;
          const sx = x1 + ux * 13, sy = y1 + uy * 13;
          const ex = x2 - ux * 6, ey = y2 - uy * 6;
          const isHalf = semiDiff === 1;
          svg += `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${isHalf ? '#f59e0b' : '#0ea5e9'}" stroke-width="${isHalf ? '2.4' : '1.7'}" stroke-dasharray="${isHalf ? 'none' : '3,2'}" marker-end="url(#${isHalf ? 'vlArrowAmber' : 'vlArrowSky'})" opacity="0.9" />`;
          svg += `<circle cx="${x2}" cy="${y2}" r="4.2" fill="none" stroke="${isHalf ? '#f59e0b' : '#0ea5e9'}" stroke-width="1.6" opacity="0.85" />`;
        }
      });
    }

    // Active voicing notes
    const fingeredNotes = assignFingerings(voicing.notes || []);
    const occupiedChord = new Set(fingeredNotes.map(n => `${n.stringIdx}-${n.fret}`));
    const lblMode = state.diagramLabelMode || 'fingers';
    fingeredNotes.forEach(n => {
      const row = 5 - n.stringIdx;
      const y = topPad + row * stringGap;
      const cx = fretCenterX(n.fret);
      const col = intervalColor(n.interval);
      const label = lblMode === 'notes'
        ? spellChordNote(chordObj, n, keyPc)
        : (lblMode === 'intervals' ? n.interval : (n.fret === 0 ? '0' : String(n.finger)));
      const fSize = label.length >= 3 ? '8' : (label.length === 2 ? '9' : '10');
      svg += `<g class="fret-note cursor-pointer" data-midi="${n.midi}">`;
      svg += `<circle cx="${cx}" cy="${y}" r="11.5" fill="${col.bg}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="2" />`;
      svg += `<text x="${cx}" y="${y + 3.5}" text-anchor="middle" font-size="${fSize}" font-family="JetBrains Mono, monospace" font-weight="800" fill="${col.text}">${label}</text>`;
      svg += `</g>`;
    });

    // Walking Bass numbered badges drawn ON TOP with smart collision-free placement
    if (walkPts.length > 0) {
      const seenWalkPos = new Map();
      walkPts.forEach(p => {
        const posKey = `${p.stringIdx}-${p.fret}`;
        const dupIdx = seenWalkPos.get(posKey) || 0;
        seenWalkPos.set(posKey, dupIdx + 1);
        const hasChordDot = occupiedChord.has(posKey);
        const sideDir = isLeft ? -1 : 1;
        const bx = hasChordDot
          ? (p.x + sideDir * (14 + dupIdx * 15))
          : (p.x + sideDir * (dupIdx * 17));
        const by = hasChordDot ? (p.y - 11) : p.y;
        const br = hasChordDot ? 7.5 : 8.8;
        const fs = hasChordDot ? '8.5' : '9.5';
        svg += `<g class="fret-note cursor-pointer" data-midi="${p.midi}">`;
        svg += `<circle cx="${bx}" cy="${by}" r="${br}" fill="#059669" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="2" />`;
        svg += `<text x="${bx}" y="${by + 3.2}" text-anchor="middle" font-size="${fs}" font-family="JetBrains Mono, monospace" font-weight="800" fill="#ffffff">${p.step}</text>`;
        svg += `</g>`;
      });
    }

    svg += `</svg>`;
    els.fretboardContainer.innerHTML = svg;

    els.fretboardContainer.querySelectorAll('.fret-note').forEach(node => {
      node.addEventListener('click', () => {
        auditionSingleNote(Number(node.dataset.midi));
      });
    });
  }

  function renderTrebleStaff(voicing, keyPc, chordObj = null, targetEl = els.staffContainer) {
    if (!voicing) return '';
    const w = 168;
    const h = 124;
    const isDark = document.documentElement.classList.contains('dark');
    const lineCol = isDark ? '#64748b' : '#94a3b8';
    const clefCol = isDark ? '#e2e8f0' : '#0f172a';

    // Staff lines: E4=2, G4=4, B4=6, D5=8, F5=10 (diatonic steps from C4=0)
    // 1 staff space = 2 * stepGap = 11px
    const stepGap = 5.5;
    const sc = stepGap / 5; // 1.1 (maps 10-unit engraving space to 11px staff space)
    const bottomLineY = 84; // Line 1: E4 (step 2)
    const stepToY = (diatonicStep) => bottomLineY - (diatonicStep - 2) * stepGap;
    const g4Y = stepToY(4); // Line 2: G4 = 73 (exact center of Treble Clef spiral)

    // Exact diatonic interval spelling relative to the chord root
    const INTERVAL_TO_STEP_SEMI = {
      'R': [0, 0], '1': [0, 0],
      'b9': [1, 1], '9': [1, 2], '#9': [1, 3],
      'b3': [2, 3], '3': [2, 4],
      '11': [3, 5], '#11': [3, 6],
      'b5': [4, 6], '5': [4, 7], '#5': [4, 8],
      'b13': [5, 8], '13': [5, 9], '6': [5, 9],
      'bb7': [6, 9], 'b7': [6, 10], '7': [6, 11]
    };

    const isReqTransposed = (state.instrument === 'requinto' && state.requintoStaffMode === 'transposed');
    const activeSymForStaff = (isReqTransposed && chordObj && chordObj.requintoSymbol)
      ? chordObj.requintoSymbol
      : (chordObj && chordObj.symbol ? chordObj.symbol : '');
    const chordRootStr = activeSymForStaff ? activeSymForStaff.match(/^[A-G][#b]?/)?.[0] : null;
    const isMinorOrFlatChord = activeSymForStaff
      ? /m7|m9|m6|mMaj|dim|°|b5|b9|b13|alt/.test(activeSymForStaff)
      : false;
    const useSharps = chordRootStr
      ? (chordRootStr.includes('#') || (!chordRootStr.includes('b') && !isMinorOrFlatChord && ['D', 'A', 'E', 'B', 'G'].includes(chordRootStr)))
      : SHARP_KEYS.has(mod12(keyPc));

    const sharpMap = [
      [0, ''], [0, '#'], [1, ''], [1, '#'], [2, ''], [3, ''],
      [3, '#'], [4, ''], [4, '#'], [5, ''], [5, '#'], [6, '']
    ];
    const flatMap = [
      [0, ''], [1, 'b'], [1, ''], [2, 'b'], [2, ''], [3, ''],
      [4, 'b'], [4, ''], [5, 'b'], [5, ''], [6, 'b'], [6, '']
    ];
    const fallbackMap = useSharps ? sharpMap : flatMap;

    // Engraved filled SVG Sharp (#) centered precisely on notehead (x, y)
    const drawSharp = (x, y) => `
      <g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${sc})" fill="${clefCol}">
        <rect x="-2.8" y="-10.2" width="1.25" height="21.4" rx="0.4" />
        <rect x="1.55" y="-11.2" width="1.25" height="21.4" rx="0.4" />
        <path d="M -5.0 -2.6 L 5.0 -5.2 L 5.0 -2.7 L -5.0 -0.1 Z" />
        <path d="M -5.0 2.7 L 5.0 0.1 L 5.0 2.6 L -5.0 5.2 Z" />
      </g>`;

    // Engraved filled SVG Flat (b) with teardrop bowl centered precisely on notehead (x, y)
    const drawFlat = (x, y) => `
      <g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${sc})" fill="${clefCol}">
        <path fill-rule="evenodd" d="M -3.0 -17.5 L -1.6 -17.5 L -1.6 -2.2 C -0.2 -3.6, 1.8 -4.4, 3.2 -3.7 C 4.7 -3.0, 5.1 -1.0, 4.1 0.9 C 3.1 2.8, 0.5 4.4, -3.0 5.6 Z M -1.6 -0.6 L -1.6 3.5 C 0.4 2.5, 2.0 1.2, 2.3 -0.2 C 2.6 -1.4, 1.9 -2.2, 0.9 -2.1 C -0.1 -2.0, -1.0 -1.3, -1.6 -0.6 Z" />
      </g>`;

    // Engraved calligraphic Treble Clef (Clave de Sol) anchored on Line 2 (G4 = y:0)
    const clefSvg = `
      <g transform="translate(29, ${g4Y}) scale(${sc})">
        <!-- Upper loop + central stem + bottom hook -->
        <path fill="none" stroke="${clefCol}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"
              d="M -1.5 -17.5 C -3.8 -27, -2.5 -39, 1.8 -44.5 C 4.8 -41.5, 5.5 -32, 0.8 -21 L -1.5 -17.5" />
        <!-- Thickened right shoulder of upper loop -->
        <path fill="${clefCol}"
              d="M 1.4 -45.2 C 5.8 -42.5, 6.8 -33.5, 3.2 -24.5 C 1.8 -21.0, -0.5 -17.5, -2.2 -15.5 C -0.2 -20.5, 2.5 -26.5, 3.2 -33.5 C 3.8 -39.0, 2.6 -43.0, 1.4 -45.2 Z" />
        <!-- Main vertical stem down to lower curl -->
        <path fill="none" stroke="${clefCol}" stroke-width="1.65" stroke-linecap="round"
              d="M -1.6 -32.5 L 2.2 17.0 C 2.7 22.8, -2.0 25.0, -5.6 22.8 C -8.0 21.2, -7.8 17.5, -4.6 17.2" />
        <circle cx="-4.8" cy="19.6" r="2.85" fill="${clefCol}" />
        <!-- Sweeping lower belly & G4 inner spiral wrapping Line 2 (y=0) -->
        <path fill="none" stroke="${clefCol}" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round"
              d="M -1.5 -17.5 C -8.8 -10.5, -11.5 -1.5, -8.5 5.2 C -5.5 11.2, 3.2 11.8, 7.6 6.5 C 11.2 2.2, 10.2 -5.8, 4.2 -8.2 C -1.2 -10.2, -6.2 -5.8, -5.2 -0.2 C -4.4 3.8, -0.6 5.2, 2.0 3.0" />
        <!-- Calligraphic belly accent on lower-left curve -->
        <path fill="${clefCol}"
              d="M -3.5 -15.5 C -10.5 -9.0, -12.6 0.2, -8.5 6.8 C -5.5 11.2, 0.5 11.8, 3.8 9.8 C -1.5 10.5, -6.2 7.5, -7.8 2.2 C -9.4 -3.2, -7.2 -10.5, -3.5 -15.5 Z" />
      </g>`;

    // Guitar writes 1 octave higher than sounding (midi + 12); Requinto Transposed writes P4 below concert (midi + 7)
    const staffMidiShift = isReqTransposed ? 7 : 12;
    const notes = [...(voicing.notes || [])].sort((a, b) => a.midi - b.midi);
    const plotted = notes.map(n => {
      const writtenMidi = n.midi + staffMidiShift;
      let dia, acc;
      const spec = chordRootStr && n.interval ? INTERVAL_TO_STEP_SEMI[n.interval] : null;
      if (spec) {
        const spelled = spellInterval(chordRootStr, spec[0], spec[1]);
        dia = LETTERS.indexOf(spelled[0]);
        acc = spelled.slice(1);
        const accNum = acc === '#' ? 1 : (acc === 'b' ? -1 : 0);
        const oct = Math.round((writtenMidi - (LETTER_PC[dia] + accNum)) / 12) - 1;
        const step = (oct - 4) * 7 + dia;
        return { ...n, step, acc, y: stepToY(step) };
      }
      const oct = Math.floor(writtenMidi / 12) - 1;
      const pc = mod12(writtenMidi);
      [dia, acc] = fallbackMap[pc];
      const step = (oct - 4) * 7 + dia;
      return { ...n, step, acc, y: stepToY(step) };
    });

    // Dynamic vertical viewBox so high notes (strings 4-3-2-1 / high frets) & low notes NEVER clip!
    const minNoteY = plotted.length ? Math.min(...plotted.map(p => p.y)) : 30;
    const maxNoteY = plotted.length ? Math.max(...plotted.map(p => p.y)) : 90;
    const vbTop = Math.min(0, Math.floor(minNoteY - 22));
    const vbBot = Math.max(h, Math.ceil(maxNoteY + 14));
    const vbH = vbBot - vbTop;

    let svg = `<svg viewBox="0 ${vbTop} ${w} ${vbH}" width="${w}" height="${vbH}" class="select-none">`;
    // 5 staff lines (E4, G4, B4, D5, F5)
    [2, 4, 6, 8, 10].forEach(st => {
      const y = stepToY(st);
      svg += `<line x1="10" y1="${y}" x2="${w - 8}" y2="${y}" stroke="${lineCol}" stroke-width="1" />`;
    });
    svg += clefSvg;

    const baseX = 104;
    let lastAccStep = -999;
    let accCol = 0;

    plotted.forEach((p, idx) => {
      const prev = idx > 0 ? plotted[idx - 1] : null;
      const xOff = (prev && Math.abs(p.step - prev.step) <= 1) ? 12 : 0;
      const cx = baseX + xOff;

      if (p.step <= 0) {
        for (let st = 0; st >= p.step; st -= 2) {
          const ly = stepToY(st);
          svg += `<line x1="${cx - 10}" y1="${ly}" x2="${cx + 10}" y2="${ly}" stroke="${lineCol}" stroke-width="1" />`;
        }
      } else if (p.step >= 12) {
        for (let st = 12; st <= p.step; st += 2) {
          const ly = stepToY(st);
          svg += `<line x1="${cx - 10}" y1="${ly}" x2="${cx + 10}" y2="${ly}" stroke="${lineCol}" stroke-width="1" />`;
        }
      }

      if (p.acc) {
        if (Math.abs(p.step - lastAccStep) <= 3) accCol = (accCol + 1) % 2;
        else accCol = 0;
        lastAccStep = p.step;
        const ax = baseX - 15 - accCol * 12;
        svg += p.acc === '#' ? drawSharp(ax, p.y) : drawFlat(ax, p.y);
      }

      const col = intervalColor(p.interval);
      svg += `<ellipse cx="${cx}" cy="${p.y}" rx="6" ry="4.2" transform="rotate(-18 ${cx} ${p.y})" fill="${col.bg}" stroke="${isDark ? '#0f172a' : '#1e293b'}" stroke-width="1" />`;
    });

    svg += `</svg>`;
    if (targetEl) targetEl.innerHTML = svg;
    return svg;
  }

  function renderChordBox(voicing, targetEl = els.chordBoxContainer, compact = false, chordObj = null, keyPc = 0, forPrint = false) {
    const fingered = assignFingerings(voicing.notes || []);
    const fretted = fingered.filter(n => n.fret > 0);
    const minFret = fretted.length ? Math.min(...fretted.map(n => n.fret)) : 1;
    const maxFret = fretted.length ? Math.max(...fretted.map(n => n.fret)) : 4;
    const startFret = maxFret <= 4 ? 1 : minFret;
    const numRows = Math.max(4, (maxFret - startFret) + 1);

    const w = compact ? 158 : 174;
    const h = compact ? 136 : 156;
    const padL = 42;
    const padR = 14;
    const padT = 26;
    const padB = 14;
    const gridW = w - padL - padR;
    const gridH = h - padT - padB;
    const colGap = gridW / 5;
    const rowGap = gridH / numRows;

    const isDark = !forPrint && document.documentElement.classList.contains('dark');
    const lineCol = isDark ? '#475569' : '#94a3b8';
    const nutCol = isDark ? '#f8fafc' : '#0f172a';
    const mutedCol = isDark ? '#94a3b8' : '#64748b';
    const lblMode = state.diagramLabelMode || 'fingers';

    const byString = new Map();
    fingered.forEach(n => byString.set(n.stringIdx, n));

    let svg = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="select-none">`;

    if (startFret > 1) {
      svg += `<text x="${padL - 12}" y="${padT + rowGap * 0.65}" text-anchor="end" font-size="9.5" font-family="JetBrains Mono, monospace" font-weight="800" fill="#f59e0b">${startFret}fr</text>`;
    }

    // Horizontal fret lines
    for (let r = 0; r <= numRows; r++) {
      const y = padT + r * rowGap;
      const isNut = (r === 0 && startFret === 1);
      svg += `<line x1="${padL}" y1="${y}" x2="${padL + gridW}" y2="${y}" stroke="${isNut ? nutCol : lineCol}" stroke-width="${isNut ? 3.5 : 1.2}" />`;
    }

    // Vertical string lines (normal: E A D G B e; left-handed: e B G D A E)
    for (let s = 0; s < 6; s++) {
      const visualCol = (!forPrint && state.leftHanded) ? (5 - s) : s;
      const x = padL + visualCol * colGap;
      svg += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + gridH}" stroke="${lineCol}" stroke-width="1.2" />`;
      const n = byString.get(s);
      if (!n) {
        svg += `<text x="${x}" y="${padT - 8}" text-anchor="middle" font-size="10.5" font-family="JetBrains Mono, monospace" font-weight="700" fill="${mutedCol}">×</text>`;
      } else if (n.fret === 0) {
        const col = intervalColor(n.interval);
        if (lblMode === 'fingers') {
          svg += `<circle cx="${x}" cy="${padT - 11}" r="4.5" fill="none" stroke="#f59e0b" stroke-width="1.8" />`;
        } else {
          const openLbl = lblMode === 'notes' ? spellChordNote(chordObj, n, keyPc) : n.interval;
          const openFs = openLbl.length >= 3 ? '6.5' : (openLbl.length === 2 ? '7.5' : '8.5');
          svg += `<circle cx="${x}" cy="${padT - 11}" r="7.2" fill="${col.bg}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="1.2" />`;
          svg += `<text x="${x}" y="${padT - 8.2}" text-anchor="middle" font-size="${openFs}" font-family="JetBrains Mono, monospace" font-weight="800" fill="${col.text}">${openLbl}</text>`;
        }
      } else {
        const relRow = n.fret - startFret;
        const cy = padT + (relRow + 0.5) * rowGap;
        const col = intervalColor(n.interval);
        const dotLbl = lblMode === 'notes'
          ? spellChordNote(chordObj, n, keyPc)
          : (lblMode === 'intervals' ? n.interval : String(n.finger));
        const dotR = compact ? 8.6 : 9.4;
        const dotFs = dotLbl.length >= 3 ? '6.5' : (dotLbl.length === 2 ? '7.8' : '9.2');
        svg += `<circle cx="${x}" cy="${cy}" r="${dotR}" fill="${col.bg}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="1.1" />`;
        svg += `<text x="${x}" y="${cy + 3.1}" text-anchor="middle" font-size="${dotFs}" font-family="JetBrains Mono, monospace" font-weight="800" fill="${col.text}">${dotLbl}</text>`;
      }
    }

    svg += `</svg>`;
    if (targetEl) targetEl.innerHTML = svg;
    return svg;
  }

  function getFlatDevChords() {
    if (!state.activeModel) return [];
    const list = [];
    state.activeModel.devBars.forEach(bar => bar.forEach(c => list.push(c)));
    return list;
  }

  function renderAtrilPanel(currChord, nextChord, keyPc) {
    if (!els.atrilPanel) return;
    if (!state.atrilMode || !currChord) {
      els.atrilPanel.classList.add('hidden');
      return;
    }
    els.atrilPanel.classList.remove('hidden');
    const step = nextChord ? formatBassStep(currChord.bassPc, nextChord.bassPc) : null;
    const renderCard = (ch, label, isCurrent) => {
      if (!ch) return '';
      if (!ch.voicing) {
        return `
          <div class="flex-1 min-w-0 rounded-xl border-2 ${isCurrent ? 'border-violet-400 bg-violet-50/70 dark:bg-violet-950/30' : 'border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/50 opacity-85'} p-3 space-y-1">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-violet-600 text-white">${label}</span>
            <div class="font-mono text-lg font-extrabold text-violet-900 dark:text-violet-200">N.C. (Anacrusa)</div>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">Entrada melódica sin acorde.</p>
          </div>`;
      }
      return `
        <div class="flex-1 min-w-0 rounded-xl border-2 ${isCurrent ? 'border-amber-400 dark:border-amber-500 bg-white dark:bg-slate-900 shadow-sm' : 'border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/50 opacity-85'} p-3 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${isCurrent ? 'bg-amber-500 text-white dark:text-slate-950' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}">${label}</span>
            <span class="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">C.${ch.barIdx + 1} · ${ch.tag || ''}</span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="font-mono text-2xl sm:text-3xl font-extrabold ${isCurrent ? 'text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-200'}">${state.instrument === 'requinto' && ch.requintoSymbol ? ch.requintoSymbol : ch.symbol}</span>
            ${state.instrument === 'requinto' && ch.requintoSymbol ? `<span class="text-[11px] font-mono font-bold text-rose-700 dark:text-rose-300">Real: ${ch.symbol}</span>` : ''}
            <span class="text-[11px] font-semibold text-amber-700 dark:text-amber-400">${ch.voicing.caged}</span>
          </div>
          <div class="grid grid-cols-2 gap-2 items-center pt-1">
            <div class="inline-visual-box">${renderChordBox(ch.voicing, null, true, ch, keyPc)}</div>
            <div class="inline-visual-box inline-visual-staff">${renderTrebleStaff(ch.voicing, keyPc, ch, null)}</div>
          </div>
          <div class="text-[10px] font-mono text-slate-500 dark:text-slate-400 text-center">TAB: <strong class="text-slate-800 dark:text-slate-200">${ch.voicing.tabString}</strong></div>
        </div>
      `;
    };

    els.atrilPanel.innerHTML = `
      <div class="flex flex-col md:flex-row items-stretch md:items-center gap-3">
        ${renderCard(currChord, '▶ Ahora', true)}
        <div class="flex md:flex-col items-center justify-center gap-1 py-1 px-2 text-center shrink-0">
          <span class="text-xl sm:text-2xl font-extrabold text-amber-500">→</span>
          <span class="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">${step ? step.label : 'Sigue'}</span>
        </div>
        ${renderCard(nextChord, '⏭ Siguiente', false)}
      </div>
    `;
  }

  function renderVoiceLeading(currChord, nextChord, keyPc) {
    if (!currChord || !nextChord) {
      els.vlTransitionBadge.textContent = '—';
      els.voiceLeadingContainer.innerHTML = '';
      return;
    }

    if (!currChord || !nextChord || !currChord.voicing || !nextChord.voicing) {
      els.vlTransitionBadge.textContent = '—';
      els.voiceLeadingContainer.innerHTML = '<div class="col-span-full text-xs text-slate-400">Silencio armónico (Anacrusa / N.C.).</div>';
      return;
    }
    els.vlTransitionBadge.textContent = `${currChord.symbol} → ${nextChord.symbol}`;
    const currNotes = [...currChord.voicing.notes].sort((a, b) => a.midi - b.midi);
    const nextNotes = [...nextChord.voicing.notes].sort((a, b) => a.midi - b.midi);
    const voiceNames = ['Bajo (Voz 4)', 'Tenor (Voz 3)', 'Alto (Voz 2)', 'Soprano (Voz 1)'];

    els.voiceLeadingContainer.innerHTML = voiceNames.map((vName, idx) => {
      const a = currNotes[idx];
      const b = nextNotes[idx];
      if (!a || !b) return '';
      const diff = b.midi - a.midi;
      const absDiff = Math.abs(diff);
      const isGuideSwap = (isThirdInterval(a.interval) && isSeventhInterval(b.interval)) || (isSeventhInterval(a.interval) && isThirdInterval(b.interval));
      let badgeCls = 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
      let motionType = 'Salto';
      if (absDiff === 0) {
        badgeCls = 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300';
        motionType = isGuideSwap ? `Guía ${a.interval}→${b.interval} · Común` : 'Común';
      } else if (absDiff <= 2) {
        badgeCls = 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300';
        motionType = isGuideSwap ? `Guía ${a.interval}→${b.interval} · ${absDiff === 1 ? '½T' : '1T'}` : 'Grado conj.';
      } else if (isGuideSwap) {
        badgeCls = 'bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300';
        motionType = `Guía ${a.interval}→${b.interval}`;
      }
      return `
        <div class="bg-white dark:bg-jazz-card border border-slate-200 dark:border-slate-700 rounded-lg p-2 space-y-1">
          <div class="flex items-center justify-between text-[10px] font-bold">
            <span class="text-slate-500 dark:text-slate-400">${vName}</span>
            <span class="px-1.5 py-0.5 rounded ${badgeCls}">${formatSignedInterval(diff)} · ${motionType}</span>
          </div>
          <div class="font-mono text-xs font-extrabold text-slate-800 dark:text-slate-100">
            ${spellChordNote(currChord, a, keyPc)}${Math.floor(a.midi / 12) - 1} <span class="text-slate-400">→</span> ${spellChordNote(nextChord, b, keyPc)}${Math.floor(b.midi / 12) - 1}
          </div>
          <div class="text-[10px] font-mono text-slate-500 dark:text-slate-400">
            ${a.interval} → ${b.interval}
          </div>
        </div>
      `;
    }).join('');
  }

  function renderInspector() {
    const model = state.activeModel;
    if (!model || !model.devBars.length) {
      els.activeChordBadge.textContent = '—';
      els.fretboardContainer.innerHTML = '<p class="text-xs text-slate-400 p-4">Agrega al menos un acorde para visualizar el diapasón.</p>';
      els.chordBoxContainer.innerHTML = '';
      els.voiceLeadingContainer.innerHTML = '';
      return;
    }

    const activeBars = state.audioVersion === 'original' ? model.baseBars : model.devBars;
    const bar = activeBars[state.selectedBarIdx] || activeBars[0];
    const chord = bar[state.selectedChordIdx] || bar[0];
    const baseBar = model.baseBars[state.selectedBarIdx] || [];
    const devBar = model.devBars[state.selectedBarIdx] || [];
    const flat = [];
    activeBars.forEach(b => b.forEach(c => flat.push(c)));
    const flatIdx = flat.findIndex(c => c.barIdx === chord.barIdx && c.chordIdx === chord.chordIdx);
    const nextChord = flat.length ? flat[(flatIdx + 1) % flat.length] : chord;

    els.activeChordBadge.textContent = (state.instrument === 'requinto' && chord.requintoSymbol)
      ? `${chord.requintoSymbol}  (Real: ${chord.symbol})`
      : chord.symbol;
    if (!chord.voicing) {
      els.activeCagedBadge.textContent = 'Anacrusa (N.C.)';
      els.activeSetBadge.textContent = 'Silencio armónico';
      els.activeFormula.textContent = '—';
      els.activeTab.textContent = '—';
      els.fretboardContainer.innerHTML = '<p class="text-xs text-slate-400 p-4">Compás de Anacrusa (N.C.) — entrada melódica sin acorde.</p>';
      els.chordBoxContainer.innerHTML = '';
      if (els.staffContainer) els.staffContainer.innerHTML = '';
      renderVoiceLeading(null, null, model.keyPc);
      els.logicBarBadge.textContent = `Compás ${chord.barIdx + 1}`;
      els.logicBaseChord.textContent = 'N.C. (Anacrusa)';
      els.logicDevChord.textContent = 'N.C. (Anacrusa)';
      els.logicRootMotion.textContent = 'Anacrusa';
      els.logicTechniqueTitle.textContent = 'Compás de Anacrusa (N.C.)';
      els.logicExplanation.textContent = 'Entrada melódica antes del primer compás armónico completo.';
      els.logicVoiceLeading.textContent = 'Silencio armónico.';
      return;
    }
    els.activeCagedBadge.textContent = chord.voicing.caged;
    els.activeSetBadge.textContent = chord.voicing.setLabel;
    els.activeFormula.textContent = chord.voicing.formula;
    els.activeTab.textContent = chord.voicing.tabString;

    renderFretboard(chord.voicing, model.keyPc, chord, bar, nextChord);
    renderChordBox(chord.voicing, els.chordBoxContainer, false, chord, model.keyPc);
    renderTrebleStaff(chord.voicing, model.keyPc, chord);
    renderVoiceLeading(chord, nextChord, model.keyPc);
    renderAtrilPanel(chord, nextChord, model.keyPc);

    els.logicBarBadge.textContent = `Compás ${chord.barIdx + 1}`;
    els.logicBaseChord.textContent = baseBar.map(c => c.symbol).join(' · ') || '—';
    els.logicDevChord.textContent = devBar.map(c => c.symbol).join(' → ');
    els.logicRootMotion.textContent = chord.motion || 'Enlace armónico';
    els.logicTechniqueTitle.textContent = chord.tech || chord.symbol;
    els.logicExplanation.textContent = chord.exp || 'Acorde de la progresión seleccionada.';
    els.logicVoiceLeading.textContent = chord.vl || 'Conducción de voces cercana en el set de cuerdas activo.';
  }

  function highlightActiveChordButton() {
    const isOrig = state.audioVersion === 'original';
    els.barsGrid.querySelectorAll('.orig-chord-pill').forEach(btn => {
      const b = Number(btn.dataset.origBar);
      const c = Number(btn.dataset.origChord);
      btn.classList.toggle('active-chord', isOrig && b === state.selectedBarIdx && c === state.selectedChordIdx);
    });
    els.barsGrid.querySelectorAll('.chord-btn').forEach(btn => {
      const b = Number(btn.dataset.bar);
      const c = Number(btn.dataset.chord);
      btn.classList.toggle('active-chord', !isOrig && b === state.selectedBarIdx && c === state.selectedChordIdx);
    });
    if (els.leadSheetPanel && !els.leadSheetPanel.classList.contains('hidden')) {
      updateLeadSheetPlayhead(state.selectedBarIdx, state.isPlaying ? playBeatInBar : 0);
    }
  }

  function updateLeadSheetPlayhead(barIdx, beatInBar = 0) {
    if (!els.leadSheetPanel || els.leadSheetPanel.classList.contains('hidden')) return;
    let activeGeom = null;
    els.leadSheetPanel.querySelectorAll('[data-ls-bar]').forEach(rect => {
      const b = Number(rect.dataset.lsBar);
      const isAct = (b === barIdx && barIdx >= 0);
      rect.setAttribute('fill-opacity', isAct ? '0.16' : '0');
      if (isAct && rect.dataset.lsGeom) activeGeom = rect.dataset.lsGeom.split(',').map(Number);
    });
    const line = els.leadSheetPanel.querySelector('#lsPlayhead');
    const dot = els.leadSheetPanel.querySelector('#lsPlayheadDot');
    if (line && dot) {
      if (activeGeom && beatInBar >= 0) {
        const ts = getActiveTimeSig();
        const [bx, innerPadL, innerW, topY, botY] = activeGeom;
        const frac = Math.max(0, Math.min(0.95, beatInBar / Math.max(1, ts.stepsPerBar)));
        const px = bx + innerPadL + frac * innerW + 8;
        line.setAttribute('x1', px.toFixed(1));
        line.setAttribute('x2', px.toFixed(1));
        line.setAttribute('y1', topY.toFixed(1));
        line.setAttribute('y2', botY.toFixed(1));
        line.setAttribute('opacity', '0.92');
        dot.setAttribute('cx', px.toFixed(1));
        dot.setAttribute('cy', (topY - 2).toFixed(1));
        dot.setAttribute('opacity', '1');
      } else {
        line.setAttribute('opacity', '0');
        dot.setAttribute('opacity', '0');
      }
    }
    els.leadSheetPanel.querySelectorAll('[data-ls-note]').forEach(g => {
      const nb = Number(g.dataset.lsNote);
      const nBeat = Number(g.dataset.lsBeat);
      const isHit = (nb === barIdx && beatInBar >= 0 && Math.abs(nBeat - beatInBar) < 0.55);
      g.setAttribute('opacity', isHit ? '1' : '0.88');
      g.style.filter = isHit ? 'drop-shadow(0 0 4px rgba(245, 158, 11, 0.85))' : '';
    });
  }

  function renderLeadSheet() {
    if (!els.leadSheetPanel) return;
    const model = state.activeModel;
    if (!state.showLeadSheet || !model || !model.devBars.length) {
      els.leadSheetPanel.classList.add('hidden');
      els.leadSheetPanel.innerHTML = '';
      return;
    }

    const isDev = state.audioVersion !== 'original';
    const bars = isDev ? model.devBars : model.baseBars;
    const hasCustomMel = hasActiveCustomMelody();
    const ts = getActiveTimeSig();
    const mode = state.melodyMode || 'guide_tones';
    const startNote = state.guideStartNote || '3';
    const seedKey = state.mode === 'repertoire' ? state.repId : (state.mode === 'walking' ? state.walkingTopic : 'custom');

    let planBars;
    if (hasCustomMel) {
      const qBar = ts.quartersPerBar;
      planBars = bars.map((bar, barIdx) => {
        const bStart = barIdx * qBar;
        const bEnd = bStart + qBar;
        return state.customMelodyNotes
          .filter(ev => ev.beat >= bStart - 0.01 && ev.beat < bEnd - 0.01)
          .map(ev => {
            const st = Math.max(0, Math.min(qBar - 0.2, ev.beat - bStart));
            const spell = ev.spell || noteName(ev.midi, model.keyPc);
            return { startBeat: st, durBeats: Math.min(qBar - st, ev.dur || 0.75), midi: ev.midi, spell, deg: '', isApproach: false, vel: 0.24 };
          });
      });
    } else {
      planBars = buildMelodyPlanForBars(bars, mode, startNote, state.style, model.keyPc, seedKey);
    }

    const isDark = document.documentElement.classList.contains('dark');
    const lineCol = isDark ? '#475569' : '#94a3b8';
    const inkCol = isDark ? '#f1f5f9' : '#0f172a';
    const chordCol = isDev ? (isDark ? '#fbbf24' : '#b45309') : (isDark ? '#a78bfa' : '#6d28d9');
    const subCol = isDark ? '#94a3b8' : '#64748b';
    const noteCol = isDark ? '#c4b5fd' : '#5b21b6';
    const aprCol = isDark ? '#38bdf8' : '#0369a1';
    const hlCol = isDark ? '#8b5cf6' : '#7c3aed';

    const vw = window.innerWidth || 1024;
    const maxCols = vw < 640 ? 2 : (vw < 1024 ? 3 : 4);
    const barsPerRow = Math.min(maxCols, Math.max(1, bars.length));
    const totalRows = Math.ceil(bars.length / barsPerRow);
    const W = barsPerRow <= 2 ? 500 : (barsPerRow === 3 ? 740 : 960);
    const rowH = 168;
    const clefPad = 66;
    const barW = (W - clefPad - 14) / barsPerRow;
    const stepH = 4.6; // half staff space

    const drawSharp = (x, y) => `
      <g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(0.68)" fill="${inkCol}">
        <rect x="-2.8" y="-10.2" width="1.35" height="21.4" rx="0.4" />
        <rect x="1.55" y="-11.2" width="1.35" height="21.4" rx="0.4" />
        <path d="M -5.0 -2.6 L 5.0 -5.2 L 5.0 -2.7 L -5.0 -0.1 Z" />
        <path d="M -5.0 2.7 L 5.0 0.1 L 5.0 2.6 L -5.0 5.2 Z" />
      </g>`;
    const drawFlat = (x, y) => `
      <g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(0.68)" fill="${inkCol}">
        <path fill-rule="evenodd" d="M -3.0 -17.5 L -1.6 -17.5 L -1.6 -2.2 C -0.2 -3.6, 1.8 -4.4, 3.2 -3.7 C 4.7 -3.0, 5.1 -1.0, 4.1 0.9 C 3.1 2.8, 0.5 4.4, -3.0 5.6 Z M -1.6 -0.6 L -1.6 3.5 C 0.4 2.5, 2.0 1.2, 2.3 -0.2 C 2.6 -1.4, 1.9 -2.2, 0.9 -2.1 C -0.1 -2.0, -1.0 -1.3, -1.6 -0.6 Z" />
      </g>`;
    const drawNatural = (x, y) => `
      <g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(0.68)" fill="${inkCol}">
        <rect x="-2.8" y="-12" width="1.3" height="16.5" rx="0.3" />
        <rect x="1.6" y="-4.5" width="1.3" height="16.5" rx="0.3" />
        <path d="M -2.8 -4.2 L 2.9 -5.8 L 2.9 -3.3 L -2.8 -1.7 Z" />
        <path d="M -2.8 2.2 L 2.9 0.6 L 2.9 3.1 L -2.8 4.7 Z" />
      </g>`;

    let systemsSvg = '';
    for (let r = 0; r < totalRows; r++) {
      const yBase = r * rowH;
      const g4Y = yBase + 98; // Line 2 (G4 = step 4) — ample headroom for high ledger notes + chord symbols
      const stepToY = (st) => g4Y - (st - 4) * stepH;
      const topLineY = stepToY(10);
      const botLineY = stepToY(2);
      const rowBars = bars.slice(r * barsPerRow, (r + 1) * barsPerRow);
      const rowEndX = clefPad + rowBars.length * barW;

      // 5 staff lines
      [2, 4, 6, 8, 10].forEach(st => {
        const ly = stepToY(st);
        systemsSvg += `<line x1="12" y1="${ly.toFixed(1)}" x2="${rowEndX.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${lineCol}" stroke-width="1" />`;
      });
      // Left barline + Treble Clef
      systemsSvg += `<line x1="12" y1="${topLineY.toFixed(1)}" x2="12" y2="${botLineY.toFixed(1)}" stroke="${inkCol}" stroke-width="1.4" />`;
      systemsSvg += `
        <g transform="translate(30, ${g4Y.toFixed(1)}) scale(0.76)">
          <path fill="none" stroke="${inkCol}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" d="M -1.5 -17.5 C -3.8 -27, -2.5 -39, 1.8 -44.5 C 4.8 -41.5, 5.5 -32, 0.8 -21 L -1.5 -17.5" />
          <path fill="${inkCol}" d="M 1.4 -45.2 C 5.8 -42.5, 6.8 -33.5, 3.2 -24.5 C 1.8 -21.0, -0.5 -17.5, -2.2 -15.5 C -0.2 -20.5, 2.5 -26.5, 3.2 -33.5 C 3.8 -39.0, 2.6 -43.0, 1.4 -45.2 Z" />
          <path fill="none" stroke="${inkCol}" stroke-width="1.65" stroke-linecap="round" d="M -1.6 -32.5 L 2.2 17.0 C 2.7 22.8, -2.0 25.0, -5.6 22.8 C -8.0 21.2, -7.8 17.5, -4.6 17.2" />
          <circle cx="-4.8" cy="19.6" r="2.85" fill="${inkCol}" />
          <path fill="none" stroke="${inkCol}" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round" d="M -1.5 -17.5 C -8.8 -10.5, -11.5 -1.5, -8.5 5.2 C -5.5 11.2, 3.2 11.8, 7.6 6.5 C 11.2 2.2, 10.2 -5.8, 4.2 -8.2 C -1.2 -10.2, -6.2 -5.8, -5.2 -0.2 C -4.4 3.8, -0.6 5.2, 2.0 3.0" />
        </g>`;
      if (r === 0) {
        if (ts.isCut) {
          // Cut time (2/2 — compás partido): crisp 2/2 with alla breve slash
          systemsSvg += `<text x="52" y="${(topLineY + 15).toFixed(1)}" text-anchor="middle" font-size="15.5" font-weight="800" font-family="Georgia, serif" fill="${inkCol}">2</text>`;
          systemsSvg += `<text x="52" y="${(botLineY - 2).toFixed(1)}" text-anchor="middle" font-size="15.5" font-weight="800" font-family="Georgia, serif" fill="${inkCol}">2</text>`;
        } else {
          const tsFs = (ts.num >= 10 || ts.den >= 10) ? 13.5 : 15.5;
          systemsSvg += `<text x="52" y="${(topLineY + 15).toFixed(1)}" text-anchor="middle" font-size="${tsFs}" font-weight="800" font-family="Georgia, serif" fill="${inkCol}">${ts.num}</text>`;
          systemsSvg += `<text x="52" y="${(botLineY - 2).toFixed(1)}" text-anchor="middle" font-size="${tsFs}" font-weight="800" font-family="Georgia, serif" fill="${inkCol}">${ts.den}</text>`;
        }
      }

      rowBars.forEach((bar, localIdx) => {
        const barIdx = r * barsPerRow + localIdx;
        const bx = clefPad + localIdx * barW;
        const innerPadL = 18;
        const innerW = barW - innerPadL - 10;
        const isLastBar = (barIdx === bars.length - 1);

        // Clickable bar highlight box + geometry for live beat playhead guide
        systemsSvg += `<rect data-ls-bar="${barIdx}" data-ls-geom="${bx.toFixed(1)},${innerPadL},${innerW.toFixed(1)},${(yBase + 26).toFixed(1)},${(botLineY + 14).toFixed(1)}" x="${bx.toFixed(1)}" y="${(yBase + 14).toFixed(1)}" width="${barW.toFixed(1)}" height="${(rowH - 20).toFixed(1)}" rx="6" fill="${hlCol}" fill-opacity="${barIdx === state.selectedBarIdx ? '0.16' : '0'}" class="cursor-pointer transition-opacity" />`;

        // Bar number + optional Volta Bracket (1. / 2.) + form/navigation tag
        const vNum = (bar[0] && bar[0].voltaNum) ? bar[0].voltaNum : 0;
        const vStart = Boolean(bar[0] && bar[0].voltaStart);
        const vEndHook = Boolean(bar[0] && bar[0].repeatEnd && vNum === 1);
        const navTag = (bar[0] && bar[0].navTag) ? bar[0].navTag : '';
        if (vNum) {
          const vCol = vNum === 1 ? '#d97706' : '#059669';
          const vy = yBase + 3;
          systemsSvg += `<line x1="${(bx + 1).toFixed(1)}" y1="${vy.toFixed(1)}" x2="${(bx + barW - 1).toFixed(1)}" y2="${vy.toFixed(1)}" stroke="${vCol}" stroke-width="1.8" />`;
          if (vStart) {
            systemsSvg += `<line x1="${(bx + 1).toFixed(1)}" y1="${vy.toFixed(1)}" x2="${(bx + 1).toFixed(1)}" y2="${(vy + 13).toFixed(1)}" stroke="${vCol}" stroke-width="1.8" />`;
            systemsSvg += `<text x="${(bx + 6).toFixed(1)}" y="${(vy + 11).toFixed(1)}" font-size="10" font-weight="800" font-family="JetBrains Mono, monospace" fill="${vCol}">${vNum}.</text>`;
          }
          if (vEndHook) {
            systemsSvg += `<line x1="${(bx + barW - 1).toFixed(1)}" y1="${vy.toFixed(1)}" x2="${(bx + barW - 1).toFixed(1)}" y2="${(vy + 13).toFixed(1)}" stroke="${vCol}" stroke-width="1.8" />`;
          }
        }
        const barNumX = vStart ? (bx + 22) : (bx + 5);
        systemsSvg += `<text x="${barNumX.toFixed(1)}" y="${(yBase + 15).toFixed(1)}" font-size="9" font-weight="700" font-family="JetBrains Mono, monospace" fill="${subCol}">${barIdx + 1}</text>`;
        if (navTag && !(vStart && (navTag === '1.' || navTag === '2.'))) {
          systemsSvg += `<text x="${(bx + barW - 6).toFixed(1)}" y="${(yBase + 15).toFixed(1)}" text-anchor="end" font-size="9" font-weight="800" font-family="JetBrains Mono, monospace" fill="${hlCol}">${navTag}</text>`;
        }

        // Chord symbols above staff (cleanly separated above high ledger notes)
        bar.forEach(ch => {
          const cx = bx + innerPadL + (ch.startBeat / 4) * innerW;
          const displaySym = (state.instrument === 'requinto' && ch.requintoSymbol) ? ch.requintoSymbol : ch.symbol;
          const fSize = bar.length >= 4 ? 9.5 : (bar.length >= 3 ? 11 : 12.5);
          systemsSvg += `<text x="${cx.toFixed(1)}" y="${(yBase + 28).toFixed(1)}" font-size="${fSize}" font-weight="800" font-family="JetBrains Mono, monospace" fill="${chordCol}">${displaySym}</text>`;
        });

        // Melody notes in this bar (proportionally spaced to active meter's quartersPerBar)
        const evs = planBars[barIdx] || [];
        const barSpanQ = hasCustomMel ? ts.quartersPerBar : 4;
        const barAccState = {}; // track accidental per letterIdx+oct within the bar
        evs.forEach(ev => {
          const info = spelledMidiInfo(ev.midi, ev.spell);
          const nx = bx + innerPadL + (ev.startBeat / barSpanQ) * innerW + 8;
          const ny = stepToY(info.step);
          const nCol = ev.isApproach ? aprCol : noteCol;
          systemsSvg += `<g data-ls-note="${barIdx}" data-ls-beat="${ev.startBeat.toFixed(2)}">`;

          // Ledger lines
          if (info.step <= 0) {
            for (let st = 0; st >= info.step; st -= 2) {
              const ly = stepToY(st);
              systemsSvg += `<line x1="${(nx - 9).toFixed(1)}" y1="${ly.toFixed(1)}" x2="${(nx + 9).toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${lineCol}" stroke-width="1" />`;
            }
          } else if (info.step >= 12) {
            for (let st = 12; st <= info.step; st += 2) {
              const ly = stepToY(st);
              systemsSvg += `<line x1="${(nx - 9).toFixed(1)}" y1="${ly.toFixed(1)}" x2="${(nx + 9).toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${lineCol}" stroke-width="1" />`;
            }
          }

          // Accidentals (# / b / natural cancellation within same bar)
          const accKey = `${info.letterIdx}_${info.oct}`;
          const prevAcc = barAccState[accKey] || '';
          if (info.acc !== prevAcc) {
            const ax = nx - 12;
            if (info.acc === '#') systemsSvg += drawSharp(ax, ny);
            else if (info.acc === 'b') systemsSvg += drawFlat(ax, ny);
            else if (prevAcc) systemsSvg += drawNatural(ax, ny);
            barAccState[accKey] = info.acc;
          }

          // Notehead + Stem + Flag based on duration
          const isWhole = ev.durBeats >= 3.5;
          const isHalf = !isWhole && ev.durBeats >= 1.75;
          const isEighth = ev.durBeats < 0.75;
          const isDotted = Math.abs(ev.durBeats - 1.5) < 0.05 || Math.abs(ev.durBeats - 3) < 0.05;

          if (isWhole) {
            systemsSvg += `<ellipse cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" rx="6.2" ry="4.1" fill="none" stroke="${nCol}" stroke-width="2" />`;
          } else if (isHalf) {
            systemsSvg += `<ellipse cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" rx="5.5" ry="3.8" transform="rotate(-18 ${nx.toFixed(1)} ${ny.toFixed(1)})" fill="${isDark ? '#0f172a' : '#ffffff'}" stroke="${nCol}" stroke-width="1.9" />`;
          } else {
            systemsSvg += `<ellipse cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" rx="5.2" ry="3.6" transform="rotate(-18 ${nx.toFixed(1)} ${ny.toFixed(1)})" fill="${nCol}" />`;
          }

          if (!isWhole) {
            const stemUp = info.step < 6;
            const sx = stemUp ? nx + 4.8 : nx - 4.8;
            const sy2 = stemUp ? ny - 26 : ny + 26;
            systemsSvg += `<line x1="${sx.toFixed(1)}" y1="${ny.toFixed(1)}" x2="${sx.toFixed(1)}" y2="${sy2.toFixed(1)}" stroke="${nCol}" stroke-width="1.35" />`;
            if (isEighth) {
              const flagPath = stemUp
                ? `M ${sx.toFixed(1)} ${sy2.toFixed(1)} C ${(sx + 6).toFixed(1)} ${(sy2 + 4).toFixed(1)}, ${(sx + 8).toFixed(1)} ${(sy2 + 11).toFixed(1)}, ${(sx + 4).toFixed(1)} ${(sy2 + 15).toFixed(1)}`
                : `M ${sx.toFixed(1)} ${sy2.toFixed(1)} C ${(sx + 6).toFixed(1)} ${(sy2 - 4).toFixed(1)}, ${(sx + 8).toFixed(1)} ${(sy2 - 11).toFixed(1)}, ${(sx + 4).toFixed(1)} ${(sy2 - 15).toFixed(1)}`;
              systemsSvg += `<path d="${flagPath}" fill="none" stroke="${nCol}" stroke-width="1.6" stroke-linecap="round" />`;
            }
          }
          if (isDotted) {
            systemsSvg += `<circle cx="${(nx + 9).toFixed(1)}" cy="${(ny - 1).toFixed(1)}" r="1.7" fill="${nCol}" />`;
          }

          // Chord-coherent note & degree caption below staff
          if (hasCustomMel || mode === 'guide_tones' || !ev.isApproach) {
            const lblY = botLineY + 26;
            const caption = (!hasCustomMel && mode === 'guide_tones' && ev.deg) ? `${info.spell} (${ev.deg})` : info.spell;
            systemsSvg += `<text x="${nx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" font-size="${mode === 'guide_tones' ? 9.5 : 8.5}" font-weight="700" font-family="JetBrains Mono, monospace" fill="${mode === 'guide_tones' ? nCol : subCol}">${caption}</text>`;
          }
          systemsSvg += `</g>`;
        });

        // Breathing half-rest visual cue on Phrase Bar 4 (beats 3-4)
        if (mode === 'phrasing' && barIdx % 4 === 3 && evs.length <= 2) {
          const rx = bx + innerPadL + 0.56 * innerW;
          const ry = stepToY(6) - 3.5; // sits on B4 line (half rest)
          systemsSvg += `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="9" height="3.8" fill="${subCol}" rx="0.5" />`;
        }

        // Engraved start-repeat barline (|:) on bar start
        if (bar[0] && bar[0].repeatStart) {
          const rx = bx + 2;
          systemsSvg += `<line x1="${rx.toFixed(1)}" y1="${topLineY.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${botLineY.toFixed(1)}" stroke="${inkCol}" stroke-width="3.2" />`;
          systemsSvg += `<line x1="${(rx + 4.5).toFixed(1)}" y1="${topLineY.toFixed(1)}" x2="${(rx + 4.5).toFixed(1)}" y2="${botLineY.toFixed(1)}" stroke="${inkCol}" stroke-width="1.2" />`;
          systemsSvg += `<circle cx="${(rx + 9).toFixed(1)}" cy="${stepToY(7).toFixed(1)}" r="1.9" fill="${inkCol}" />`;
          systemsSvg += `<circle cx="${(rx + 9).toFixed(1)}" cy="${stepToY(5).toFixed(1)}" r="1.9" fill="${inkCol}" />`;
        }

        // Right barline (end-repeat :|, double final barline, or normal barline)
        const endX = bx + barW;
        if (bar[0] && bar[0].repeatEnd) {
          systemsSvg += `<circle cx="${(endX - 9.5).toFixed(1)}" cy="${stepToY(7).toFixed(1)}" r="1.9" fill="${inkCol}" />`;
          systemsSvg += `<circle cx="${(endX - 9.5).toFixed(1)}" cy="${stepToY(5).toFixed(1)}" r="1.9" fill="${inkCol}" />`;
          systemsSvg += `<line x1="${(endX - 4.8).toFixed(1)}" y1="${topLineY.toFixed(1)}" x2="${(endX - 4.8).toFixed(1)}" y2="${botLineY.toFixed(1)}" stroke="${inkCol}" stroke-width="1.2" />`;
          systemsSvg += `<line x1="${endX.toFixed(1)}" y1="${topLineY.toFixed(1)}" x2="${endX.toFixed(1)}" y2="${botLineY.toFixed(1)}" stroke="${inkCol}" stroke-width="3.2" />`;
        } else if (isLastBar) {
          systemsSvg += `<line x1="${(endX - 4.5).toFixed(1)}" y1="${topLineY.toFixed(1)}" x2="${(endX - 4.5).toFixed(1)}" y2="${botLineY.toFixed(1)}" stroke="${inkCol}" stroke-width="1.2" />`;
          systemsSvg += `<line x1="${endX.toFixed(1)}" y1="${topLineY.toFixed(1)}" x2="${endX.toFixed(1)}" y2="${botLineY.toFixed(1)}" stroke="${inkCol}" stroke-width="3.2" />`;
        } else {
          systemsSvg += `<line x1="${endX.toFixed(1)}" y1="${topLineY.toFixed(1)}" x2="${endX.toFixed(1)}" y2="${botLineY.toFixed(1)}" stroke="${lineCol}" stroke-width="1.2" />`;
        }
      });
    }

    const totalH = totalRows * rowH + 10;
    const isGuide = mode === 'guide_tones';
    const actBtn = 'bg-violet-600 text-white font-bold shadow-sm';
    const inactBtn = 'text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800';
    const devActBtn = 'bg-amber-500 text-white dark:text-slate-950 font-bold shadow-sm';

    const isFocus = Boolean(state.leadSheetFocusOnly);
    if (els.barsGrid) els.barsGrid.classList.toggle('hidden', state.showLeadSheet && isFocus);

    els.leadSheetPanel.innerHTML = `
      <div class="space-y-2 pb-2.5 border-b border-violet-200/80 dark:border-violet-500/30">
        <!-- Fila 1: Título, Tonalidad y Vista Foco / Cerrar -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2 min-w-0">
            <span class="px-2 py-0.5 rounded-md bg-violet-600 text-white font-extrabold text-[10px] uppercase tracking-wider shrink-0">📄 Lead Sheet</span>
            <h3 class="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">${model.title}</h3>
            <span class="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0">(${noteName(model.keyPc)} · ${ts.label} · ${bars.length}c)</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" id="btnLsFocusToggle" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${isFocus ? 'bg-violet-600 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'}" title="Ocultar tarjetas de acordes para leer solo la partitura Lead Sheet">${isFocus ? '📋 Mostrar Tarjetas' : '⛶ Solo Partitura'}</button>
            <button type="button" id="btnCloseLeadSheet" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition" title="Cerrar Lead Sheet">✕</button>
          </div>
        </div>
        <!-- Fila 2: Controles agrupados (Melodía | Armonía | Archivo) -->
        <div class="flex flex-wrap items-center gap-2 text-xs">
          ${!hasCustomMel ? `
          <div class="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button type="button" data-ls-mode="guide_tones" class="px-2.5 py-1 rounded-md text-[11px] transition ${isGuide ? actBtn : inactBtn}">🎯 Notas Guía</button>
            <button type="button" data-ls-mode="phrasing" class="px-2.5 py-1 rounded-md text-[11px] transition ${!isGuide ? actBtn : inactBtn}">🎷 Fraseo</button>
          </div>` : ''}
          ${(!hasCustomMel && isGuide) ? `
          <select id="lsGuideStartSelect" class="bg-white dark:bg-slate-800 border border-violet-300 dark:border-violet-500/40 rounded-lg px-2 py-1 text-[11px] font-bold text-violet-900 dark:text-violet-100 cursor-pointer">
            <option value="3" ${startNote === '3' ? 'selected' : ''}>Inicio: 3ª</option>
            <option value="7" ${startNote === '7' ? 'selected' : ''}>Inicio: 7ª</option>
            <option value="5" ${startNote === '5' ? 'selected' : ''}>Inicio: 5ª</option>
            <option value="9" ${startNote === '9' ? 'selected' : ''}>Inicio: 9ª</option>
            <option value="R" ${startNote === 'R' ? 'selected' : ''}>Inicio: R</option>
          </select>` : ''}
          <div class="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-amber-300/70 dark:border-amber-500/40" title="Activar o desactivar el desarrollo de acordes en el Lead Sheet">
            <button type="button" data-ls-dev="original" class="px-2.5 py-1 rounded-md text-[11px] transition ${!isDev ? devActBtn : inactBtn}">Sin Desarrollo</button>
            <button type="button" data-ls-dev="developed" class="px-2.5 py-1 rounded-md text-[11px] transition ${isDev ? devActBtn : inactBtn}">Con Desarrollo</button>
          </div>
          <button type="button" id="btnLsEditToggle" class="px-2.5 py-1 rounded-lg font-bold text-[11px] transition ${state.leadSheetEditMode ? 'bg-amber-500 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'}" title="Haz clic en cualquier compás del Lead Sheet para editar acordes, repeticiones o casillas 1./2.">${state.leadSheetEditMode ? '✓ Editando Compases' : '✎ Editar'}</button>
          <button type="button" id="btnLsPrintRealBook" class="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 text-emerald-900 dark:text-emerald-200 font-bold text-[11px] transition" title="Imprimir o guardar PDF limpio estilo Real Book (1–2 páginas)">🖨 PDF Real Book</button>
          <button type="button" id="btnLsExportXml" class="px-2.5 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 dark:bg-sky-500/20 dark:hover:bg-sky-500/30 text-sky-900 dark:text-sky-200 font-bold text-[11px] transition" title="Exportar Lead Sheet actual a MusicXML (.musicxml) con acordes, melodía y casillas">⬇ .musicxml</button>
          <button type="button" id="btnLsImportFile" class="px-2.5 py-1 rounded-lg bg-violet-100 hover:bg-violet-200 dark:bg-violet-500/20 dark:hover:bg-violet-500/30 text-violet-900 dark:text-violet-200 font-bold text-[11px] transition" title="Importar Lead Sheet (.xml, .musicxml o .mid) para cargar melodía + desarrollos de acordes">📂 Importar .xml/.mid</button>
          ${hasCustomMel ? `<button type="button" id="btnLsClearImport" class="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold text-[11px] transition" title="Quitar archivo importado (${state.customMelodyName})">✕ ${state.customMelodyName.slice(0, 14)}</button>` : ''}
        </div>
      </div>
      <div id="lsSvgScroller" class="w-full ${isFocus ? '' : 'max-h-[52vh] overflow-y-auto pr-1'}">
        <svg viewBox="0 0 ${W} ${totalH}" class="w-full h-auto select-none" role="img" aria-label="Partitura Lead Sheet con línea melódica y cifrado de acordes">
          ${systemsSvg}
          <line id="lsPlayhead" x1="0" y1="0" x2="0" y2="0" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round" opacity="0" />
          <circle id="lsPlayheadDot" cx="0" cy="0" r="4" fill="#f59e0b" opacity="0" />
        </svg>
      </div>
    `;
    els.leadSheetPanel.classList.remove('hidden');
    updateLeadSheetPlayhead(state.selectedBarIdx, state.isPlaying ? playBeatInBar : 0);

    const btnFocusLs = els.leadSheetPanel.querySelector('#btnLsFocusToggle');
    if (btnFocusLs) {
      btnFocusLs.addEventListener('click', () => {
        state.leadSheetFocusOnly = !state.leadSheetFocusOnly;
        renderLeadSheet();
      });
    }

    // Bind inline Lead Sheet controls
    els.leadSheetPanel.querySelectorAll('[data-ls-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.melodyMode = btn.dataset.lsMode === 'phrasing' ? 'phrasing' : 'guide_tones';
        invalidateMelodyPlanCache();
        syncControlsFromState();
        saveConfig();
        renderLeadSheet();
      });
    });
    const lsStartSel = els.leadSheetPanel.querySelector('#lsGuideStartSelect');
    if (lsStartSel) {
      lsStartSel.addEventListener('change', () => {
        state.guideStartNote = lsStartSel.value;
        invalidateMelodyPlanCache();
        syncControlsFromState();
        saveConfig();
        renderLeadSheet();
      });
    }
    els.leadSheetPanel.querySelectorAll('[data-ls-dev]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.audioVersion = btn.dataset.lsDev === 'original' ? 'original' : 'developed';
        state.selectedChordIdx = 0;
        invalidateMelodyPlanCache();
        updateAudioABButtons();
        saveConfig();
        renderBarsGrid();
        renderInspector();
      });
    });
    const btnLsEdit = els.leadSheetPanel.querySelector('#btnLsEditToggle');
    if (btnLsEdit) {
      btnLsEdit.addEventListener('click', () => {
        state.leadSheetEditMode = !state.leadSheetEditMode;
        renderLeadSheet();
      });
    }
    const btnLsPrintRb = els.leadSheetPanel.querySelector('#btnLsPrintRealBook');
    if (btnLsPrintRb) {
      btnLsPrintRb.addEventListener('click', printRealBookLeadSheet);
    }
    const btnLsExpXml = els.leadSheetPanel.querySelector('#btnLsExportXml');
    if (btnLsExpXml) {
      btnLsExpXml.addEventListener('click', exportLeadSheetMusicXml);
    }
    const btnLsImport = els.leadSheetPanel.querySelector('#btnLsImportFile');
    if (btnLsImport && els.inputLoadMelodyMidi) {
      btnLsImport.addEventListener('click', () => els.inputLoadMelodyMidi.click());
    }
    const btnLsClear = els.leadSheetPanel.querySelector('#btnLsClearImport');
    if (btnLsClear) {
      btnLsClear.addEventListener('click', () => {
        state.customMelodyNotes = null;
        state.customMelodyName = '';
        invalidateMelodyPlanCache();
        syncControlsFromState();
        renderLeadSheet();
      });
    }
    const btnCloseLs = els.leadSheetPanel.querySelector('#btnCloseLeadSheet');
    if (btnCloseLs) {
      btnCloseLs.addEventListener('click', () => {
        state.showLeadSheet = false;
        state.leadSheetFocusOnly = false;
        if (els.barsGrid) els.barsGrid.classList.remove('hidden');
        syncControlsFromState();
        saveConfig();
        renderLeadSheet();
      });
    }
    els.leadSheetPanel.querySelectorAll('[data-ls-bar]').forEach(rect => {
      rect.addEventListener('click', () => {
        const bIdx = Number(rect.dataset.lsBar);
        if (Number.isInteger(bIdx) && bIdx >= 0 && bIdx < bars.length) {
          state.selectedBarIdx = bIdx;
          state.selectedChordIdx = 0;
          highlightActiveChordButton();
          renderInspector();
          if (state.leadSheetEditMode) openLsBarEditor(bIdx);
        }
      });
    });
  }

  function scrollActiveChordIntoView(force = false) {
    if (!state.isPlaying && !force) return;
    const headerEl = document.querySelector('header');
    const headerH = headerEl ? headerEl.getBoundingClientRect().height : 64;
    const safeTop = headerH + 12;
    const safeBottom = window.innerHeight - 16;

    if (state.showLeadSheet && els.leadSheetPanel && !els.leadSheetPanel.classList.contains('hidden')) {
      const activeLsBar = els.leadSheetPanel.querySelector(`[data-ls-bar="${state.selectedBarIdx}"]`);
      const lsScroller = els.leadSheetPanel.querySelector('#lsSvgScroller');
      if (state.leadSheetFocusOnly) {
        // Solo Partitura: scroll the main window directly to the active Lead Sheet system
        const targetEl = activeLsBar || els.leadSheetPanel;
        const r = targetEl.getBoundingClientRect();
        if (force || r.top < safeTop || r.bottom > safeBottom) {
          const desiredTop = Math.max(0, window.scrollY + r.top - safeTop - 24);
          window.scrollTo({ top: desiredTop, behavior: 'smooth' });
        }
        return;
      }
      // Both Lead Sheet + Progression visible: scroll Lead Sheet internally to the active system AND continue below to advance the progression grid too!
      if (activeLsBar && lsScroller) {
        const scRect = lsScroller.getBoundingClientRect();
        const bRect = activeLsBar.getBoundingClientRect();
        if (force || bRect.top < scRect.top + 8 || bRect.bottom > scRect.bottom - 8) {
          const nextScrollTop = Math.max(0, lsScroller.scrollTop + (bRect.top - scRect.top) - Math.max(12, (scRect.height - bRect.height) * 0.35));
          lsScroller.scrollTo({ top: nextScrollTop, behavior: 'smooth' });
        }
      }
    }

    if (state.atrilMode && els.atrilPanel && !els.atrilPanel.classList.contains('hidden')) {
      const r = els.atrilPanel.getBoundingClientRect();
      if (force || r.top < safeTop - 4 || r.bottom > safeBottom + 4) {
        const targetY = Math.max(0, window.scrollY + r.top - safeTop);
        window.scrollTo({ top: targetY, behavior: 'smooth' });
      }
      return;
    }

    const activeBtn = els.barsGrid ? els.barsGrid.querySelector('.active-chord') : null;
    if (!activeBtn) return;
    const barCard = activeBtn.closest('[data-bar-card]') || activeBtn;
    const isSmallScreen = window.innerWidth < 1024;
    const targetEl = (isSmallScreen && state.cardVisualMode !== 'none') ? activeBtn : barCard;
    const rect = targetEl.getBoundingClientRect();
    const outOfView = rect.top < safeTop || rect.bottom > safeBottom;

    if (force || outOfView) {
      const desiredTop = Math.max(0, window.scrollY + rect.top - safeTop - (isSmallScreen ? 6 : 16));
      window.scrollTo({ top: desiredTop, behavior: 'smooth' });
    }
  }

  function renderBarsGrid() {
    const model = state.activeModel;
    if (!model) return;

    els.gridTitle.textContent = model.title;
    els.badgeRhythm.textContent = model.rhythmBadge;
    els.badgeActiveLevel.textContent = model.motionBadge;
    renderLeadSheet();

    if (!model.devBars.length) {
      els.barsGrid.innerHTML = '<div class="col-span-full text-center py-8 text-sm text-slate-400">Agrega acordes o elige una plantilla rápida para comenzar.</div>';
      return;
    }

    const isOrigMode = state.audioVersion === 'original';
    const flat = getFlatDevChords();
    const totalBars = model.devBars.length;

    const hasVoltas = model.devBars.some(b => b[0] && b[0].voltaNum === 1);
    const getSectionBadge = (idx) => {
      if (totalBars === 24 && !hasVoltas) {
        if (idx === 0) return '|: Sección A (×2)';
        if (idx === 7) return ':|';
        if (idx === 8) return 'Puente B';
        if (idx === 16) return 'Final A/C';
      } else if (totalBars === 32) {
        if (idx === 0) return 'Sección A';
        if (idx === 8) return 'Sección A2';
        if (idx === 16) return 'Puente B';
        if (idx === 24) return 'Sección A3';
      } else if (totalBars === 40) {
        if (idx === 0) return 'Sección A';
        if (idx === 8) return 'Sección A2';
        if (idx === 16) return 'Puente B (16c)';
        if (idx === 32) return 'Sección A3';
      } else if (totalBars === 16) {
        if (idx === 0) return 'Sección A';
        if (idx === 8) return 'Sección B';
      }
      return '';
    };

    // Quick Section Loop Bar on 16/32/40-bar full forms
    if (els.sectionLoopBar) {
      let sections = [];
      if (totalBars === 26) {
        sections = [
          { label: '|: Sección A + 1./2. (1–10)', start: 0, end: 9 },
          { label: 'Puente B (11–18)', start: 10, end: 17 },
          { label: 'Final A (19–26)', start: 18, end: 25 }
        ];
      } else if (totalBars === 34) {
        sections = [
          { label: '|: Sección A + 1./2. (1–10)', start: 0, end: 9 },
          { label: 'Puente B (11–26)', start: 10, end: 25 },
          { label: 'Final A (27–34)', start: 26, end: 33 }
        ];
      } else if (totalBars === 24) {
        const hasVoltas24 = model.devBars.some(b => b[0] && b[0].voltaNum === 1);
        sections = hasVoltas24 ? [
          { label: '|: Sección A (1–8)', start: 0, end: 7 },
          { label: '1. Casilla 1 (9–16) :|', start: 8, end: 15 },
          { label: '2. Casilla 2 (17–24)', start: 16, end: 23 }
        ] : [
          { label: '|: Sección A (1–8 · ×2) :|', start: 0, end: 7 },
          { label: 'Puente B (9–16)', start: 8, end: 15 },
          { label: 'Final A/C (17–24)', start: 16, end: 23 }
        ];
      } else if (totalBars === 32) {
        sections = [
          { label: 'Sección A (1–8)', start: 0, end: 7 },
          { label: 'Sección A2 (9–16)', start: 8, end: 15 },
          { label: 'Puente B (17–24)', start: 16, end: 23 },
          { label: 'Sección A3 (25–32)', start: 24, end: 31 }
        ];
      } else if (totalBars === 48) {
        sections = [
          { label: 'Tonos 1–4 (C.1–16)', start: 0, end: 15 },
          { label: 'Tonos 5–8 (C.17–32)', start: 16, end: 31 },
          { label: 'Tonos 9–12 (C.33–48)', start: 32, end: 47 }
        ];
      } else if (totalBars === 40) {
        sections = [
          { label: 'Sección A (1–8)', start: 0, end: 7 },
          { label: 'Sección A2 (9–16)', start: 8, end: 15 },
          { label: 'Puente B (17–32)', start: 16, end: 31 },
          { label: 'Sección A3 (33–40)', start: 32, end: 39 }
        ];
      } else if (totalBars === 16) {
        sections = [
          { label: 'Sección A (1–8)', start: 0, end: 7 },
          { label: 'Sección B (9–16)', start: 8, end: 15 }
        ];
      }
      if (sections.length) {
        els.sectionLoopBar.classList.remove('hidden');
        const filterOn = Boolean(state.loopEnabled && state.filterLoopBarsOnly);
        els.sectionLoopBar.innerHTML = `<span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">Sección:</span>` +
          `<button type="button" data-sec-all="1" class="sec-loop-btn shrink-0 px-2.5 py-1 rounded-lg font-bold transition ${!state.loopEnabled ? 'bg-indigo-600 text-white' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}">Tema Completo</button>` +
          sections.map(s => {
            const active = state.loopEnabled && state.loopStart === s.start && state.loopEnd === s.end;
            return `<button type="button" data-sec-start="${s.start}" data-sec-end="${s.end}" class="sec-loop-btn shrink-0 px-2.5 py-1 rounded-lg font-bold transition ${active ? 'bg-indigo-600 text-white' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}">${s.label}</button>`;
          }).join('') +
          (state.loopEnabled ? `<button type="button" data-sec-filter="1" class="sec-loop-btn shrink-0 px-2.5 py-1 rounded-lg font-bold transition ${filterOn ? 'bg-violet-600 text-white shadow-sm' : 'bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-200'}" title="Mostrar solo los compases de esta sección para evitar scroll largo">${filterOn ? '👁 Solo Sección' : '👁 Filtrar Vista'}</button>` : '');

        els.sectionLoopBar.querySelectorAll('.sec-loop-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            if (btn.dataset.secFilter) {
              state.filterLoopBarsOnly = !state.filterLoopBarsOnly;
            } else if (btn.dataset.secAll) {
              state.loopEnabled = false;
              state.filterLoopBarsOnly = false;
            } else {
              state.loopEnabled = true;
              state.loopStart = Number(btn.dataset.secStart);
              state.loopEnd = Number(btn.dataset.secEnd);
              // On mobile/tablet, automatically focus view on the chosen section to eliminate endless scrolling!
              if (window.innerWidth < 1024) state.filterLoopBarsOnly = true;
              if (state.selectedBarIdx < state.loopStart || state.selectedBarIdx > state.loopEnd) {
                state.selectedBarIdx = state.loopStart;
                state.selectedChordIdx = 0;
              }
            }
            syncControlsFromState();
            populateLoopSelectors();
            saveConfig();
            renderBarsGrid();
          });
        });
      } else {
        els.sectionLoopBar.classList.add('hidden');
        els.sectionLoopBar.innerHTML = '';
      }
    }

    const barOvMap = getBarOverridesMap();
    const getOptionsForRhythm = (rhTag, runLen) => {
      if (runLen >= 2) {
        return [
          ['auto', 'Auto (8t)'],
          ['off', 'Original'],
          ['scale', '8t: Escala Armonizada'],
          ['desc', '8t: Descenso Completo'],
          ['asc', '8t: Inversiones Asc.'],
          ['inv1', '8t: Desde 1ª Inv'],
          ['inv2', '8t: Desde 2ª Inv'],
          ['lvl1', '8t: Inversiones Suaves']
        ];
      }
      if (rhTag === '2t') {
        return [
          ['auto', 'Auto (2t)'],
          ['off', 'Original'],
          ['sub7', '2t: Anticipación Sub7'],
          ['dim7', '2t: Poliacorde + °7'],
          ['guides', '2t: Notas Guía'],
          ['subv7', 'Rearm: SubV7 Tritonal'],
          ['backdoor', 'Rearm: Backdoor (IVm7–bVII7)'],
          ['modal', 'Rearm: Intercambio Modal']
        ];
      }
      return [
        ['auto', 'Auto (4t)'],
        ['off', 'Original'],
        ['asc', '4t: Ascendente (Fund→1ª)'],
        ['desc', '4t: Descendente (Fund→2ª)'],
        ['desc2', '4t: Descendente (4º→1º)'],
        ['sub7', '4t: Enlace Sub7'],
        ['dim7', '4t: °7 Sensible'],
        ['inv1', '4t: Desde 1ª Inv'],
        ['inv2', '4t: Desde 2ª Inv'],
        ['inv3', '4t: Desde 3ª Inv'],
        ['subv7', 'Rearm: SubV7 Tritonal'],
        ['backdoor', 'Rearm: Backdoor (IVm7–bVII7)'],
        ['modal', 'Rearm: Intercambio Modal']
      ];
    };

    const visMode = state.cardVisualMode || 'none';
    const hasInlineVis = visMode !== 'none';
    if (visMode === 'both') {
      els.barsGrid.className = 'bars-with-visuals grid grid-cols-1 gap-2.5 sm:gap-4';
    } else if (hasInlineVis) {
      els.barsGrid.className = 'bars-with-visuals grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-2 gap-2.5 sm:gap-3.5';
    } else {
      els.barsGrid.className = 'grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5';
    }

    const filterToLoop = Boolean(state.loopEnabled && state.filterLoopBarsOnly);
    els.barsGrid.innerHTML = model.devBars.map((devBar, barIdx) => {
      if (filterToLoop && (barIdx < state.loopStart || barIdx > state.loopEnd)) return '';
      const baseBar = model.baseBars[barIdx] || [];
      const inLoop = state.loopEnabled && barIdx >= state.loopStart && barIdx <= state.loopEnd;
      const devOff = isBarDevDisabled(barIdx);
      const hasRepStart = Boolean(devBar[0] && devBar[0].repeatStart);
      const hasRepEnd = Boolean(devBar[0] && devBar[0].repeatEnd);
      const voltaNum = (devBar[0] && devBar[0].voltaNum) ? devBar[0].voltaNum : 0;
      const secBadge = (devBar[0] && devBar[0].navTag ? devBar[0].navTag : '') || getSectionBadge(barIdx) || (devBar[0] && devBar[0].keyRowBadge ? devBar[0].keyRowBadge : '');
      const runLen = (devBar[0] && devBar[0].runLen) ? devBar[0].runLen : 1;
      const rhTag = devBar[0] && devBar[0].rhythmTag ? devBar[0].rhythmTag : (baseBar.length > 1 ? '2t' : '4t');
      const curOv = barOvMap[barIdx] || (devOff ? 'off' : 'auto');
      const ovOptions = getOptionsForRhythm(rhTag, runLen);

      const isReqMode = state.instrument === 'requinto';
      const baseHtml = baseBar.map((c, cIdx) => {
        const isActiveOrig = isOrigMode && barIdx === state.selectedBarIdx && cIdx === state.selectedChordIdx;
        const primaryOrig = (isReqMode && c.requintoSymbol) ? c.requintoSymbol : c.symbol;
        const subOrig = (isReqMode && c.requintoSymbol) ? ` <span class="text-[10px] font-semibold text-rose-700 dark:text-rose-300">(Real: ${c.symbol})</span>` : '';
        return `
          <button type="button" data-orig-bar="${barIdx}" data-orig-chord="${cIdx}"
            class="orig-chord-pill ${isActiveOrig ? 'active-chord' : ''} px-1.5 py-1.5 rounded-lg ${isOrigMode ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40' : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 opacity-75'} border text-center transition hover:border-amber-400"
            style="flex:${c.beats}">
            <span class="orig-symbol-text font-mono font-extrabold ${isOrigMode ? 'text-amber-950 dark:text-amber-200' : 'text-slate-700 dark:text-slate-300'}">${primaryOrig}${subOrig}</span>
          </button>
        `;
      }).join('');

      const devHtml = devBar.map((c, chordIdx) => {
        const flatIdx = flat.findIndex(x => x.barIdx === barIdx && x.chordIdx === chordIdx);
        const nextC = flat[(flatIdx + 1) % flat.length];
        const step = nextC ? formatBassStep(c.bassPc, nextC.bassPc) : null;
        const isActive = (!isOrigMode && barIdx === state.selectedBarIdx && chordIdx === state.selectedChordIdx);

        let inlineVisHtml = '';
        if (hasInlineVis && c.voicing) {
          const showDiag = visMode === 'diagram' || visMode === 'both';
          const showStaff = visMode === 'staff' || visMode === 'both';
          const sideCls = visMode === 'both'
            ? (devBar.length === 1 ? 'inline-both-single' : (devBar.length === 2 ? 'inline-both-wide' : ''))
            : '';
          inlineVisHtml = `
            <div class="inline-chord-visuals ${sideCls}">
              ${showDiag ? `<div class="inline-visual-box">${renderChordBox(c.voicing, null, true, c, model.keyPc)}</div>` : ''}
              ${showStaff ? `<div class="inline-visual-box inline-visual-staff">${renderTrebleStaff(c.voicing, model.keyPc, c, null)}</div>` : ''}
            </div>
          `;
        }

        return `
          <button type="button" data-bar="${barIdx}" data-chord="${chordIdx}"
            class="chord-btn ${isActive ? 'active-chord' : ''} ${isOrigMode ? 'opacity-45' : ''} flex flex-col items-center justify-start ${hasInlineVis ? 'px-1.5 py-2' : 'px-0.5 py-1.5'} rounded-lg border ${devOff ? 'border-dashed border-slate-300 dark:border-slate-600 bg-slate-100/80 dark:bg-slate-800/50' : 'border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-amber-50/70 dark:bg-slate-900/80 dark:hover:bg-slate-800'} transition text-center min-w-0"
            ${hasInlineVis ? '' : `style="flex:${c.beats}"`}>
            <span class="chord-symbol-text font-mono font-extrabold text-slate-900 dark:text-white truncate max-w-full">${isReqMode && c.requintoSymbol ? c.requintoSymbol : c.symbol}</span>
            ${isReqMode && c.requintoSymbol ? `<span class="text-[10px] font-mono font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 px-1.5 py-0.2 rounded truncate max-w-full">Real: ${c.symbol}</span>` : ''}
            <span class="chord-tag-text text-[9px] font-semibold ${devOff ? 'text-slate-500 dark:text-slate-400' : 'text-amber-700 dark:text-amber-400'} truncate max-w-full leading-tight mt-0.5">${devOff ? 'Orig' : (c.tag || '')}</span>
            <span class="chord-step-text text-[8px] font-mono text-slate-400 leading-tight">${step ? step.label : ''}</span>
            ${inlineVisHtml}
          </button>
        `;
      }).join('');

      const devContainerCls = !hasInlineVis
        ? 'flex gap-1'
        : (devBar.length === 1
            ? 'grid grid-cols-1 gap-1.5'
            : (devBar.length === 2
                ? 'grid grid-cols-2 gap-1.5'
                : 'grid grid-cols-2 sm:grid-cols-4 gap-1.5'));

      const isPickupBar = Boolean(devBar[0] && devBar[0].isPickup);
      const barControlHtml = isPickupBar
        ? `<span class="px-1.5 py-0.5 rounded-md bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 text-[9px] font-bold">Anacrusa</span>`
        : ((state.mode === 'repertoire' || state.mode === 'custom')
          ? `<select data-bar-resource="${barIdx}" class="bar-resource-select bg-slate-100 dark:bg-slate-800 border ${curOv !== 'auto' ? 'border-amber-400 text-amber-800 dark:text-amber-300' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'} rounded-md px-1 py-0.5 text-[9px] font-bold focus:outline-none max-w-[92px]">
              ${ovOptions.map(([val, lbl]) => `<option value="${val}" ${val === curOv ? 'selected' : ''}>${lbl}</option>`).join('')}
            </select>`
          : `<button type="button" data-toggle-bar-dev="${barIdx}" class="toggle-bar-dev-btn px-1.5 py-0.5 rounded-md text-[9px] font-bold transition ${devOff ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300' : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 hover:bg-amber-200'}" title="Activar o desactivar desarrollo en este compás">
              ${devOff ? '○ Orig' : '✓ Des'}
            </button>`);

      const repBorderCls = `${hasRepStart ? 'border-l-4 border-l-violet-600 dark:border-l-violet-400' : ''} ${hasRepEnd ? 'border-r-4 border-r-violet-600 dark:border-r-violet-400' : ''} ${voltaNum === 1 ? 'border-t-4 border-t-amber-500' : (voltaNum === 2 ? 'border-t-4 border-t-emerald-500' : '')}`;
      const voltaPillHtml = voltaNum === 1
        ? `<span class="px-1.5 py-0.5 rounded bg-amber-500 text-white font-mono font-extrabold text-[9px]" title="Casilla 1 (primera vuelta antes de repetir)">1.</span>`
        : (voltaNum === 2 ? `<span class="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-mono font-extrabold text-[9px]" title="Casilla 2 (segunda vuelta hacia el puente/final)">2.</span>` : '');
      const showSecBadge = secBadge && !(voltaNum && (secBadge === '1.' || secBadge === '2.'));
      const sameAsOriginal = !isOrigMode && devBar.length === baseBar.length && devBar.every((c, idx) => baseBar[idx] && c.symbol === baseBar[idx].symbol);
      return `
        <div data-bar-card="${barIdx}" class="rounded-xl border ${inLoop ? 'border-indigo-400 dark:border-indigo-500 ring-1 ring-indigo-400/40' : 'border-slate-200 dark:border-jazz-border'} ${repBorderCls} bg-white dark:bg-jazz-card p-1.5 sm:p-2 space-y-1 sm:space-y-1.5 shadow-sm">
          <div class="flex items-center justify-between gap-1 text-[10px]">
            <div class="flex flex-wrap items-center gap-1 min-w-0">
              ${hasRepStart ? `<span class="px-1 py-0.5 rounded bg-violet-600 text-white font-mono font-extrabold text-[9px]" title="Inicio de repetición">|:</span>` : ''}
              ${voltaPillHtml}
              <span class="font-mono font-extrabold text-slate-500 dark:text-slate-400">C.${barIdx + 1}</span>
              <span class="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[8px] font-bold text-slate-500 dark:text-slate-400">${rhTag}</span>
              ${showSecBadge ? `<span class="px-1 py-0.5 rounded ${hasRepStart || hasRepEnd || voltaNum ? 'bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300' : 'bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300'} font-bold text-[9px]">${secBadge}</span>` : ''}
              ${hasRepEnd ? `<span class="px-1 py-0.5 rounded bg-violet-600 text-white font-mono font-extrabold text-[9px]" title="Fin de repetición (vuelve al inicio)">:|</span>` : ''}
            </div>
            ${barControlHtml}
          </div>
          ${sameAsOriginal ? '' : `<div class="flex gap-1 hide-in-practice">${baseHtml}</div>`}
          <div class="${devContainerCls}">${devHtml}</div>
        </div>
      `;
    }).join('');

    els.barsGrid.querySelectorAll('.orig-chord-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        state.audioVersion = 'original';
        updateAudioABButtons();
        state.selectedBarIdx = Number(btn.dataset.origBar);
        state.selectedChordIdx = Number(btn.dataset.origChord);
        saveConfig();
        renderBarsGrid();
        renderInspector();
        const chord = state.activeModel.baseBars[state.selectedBarIdx]?.[state.selectedChordIdx];
        if (chord) auditionChord(chord);
      });
    });

    els.barsGrid.querySelectorAll('.chord-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.audioVersion === 'original') {
          state.audioVersion = 'developed';
          updateAudioABButtons();
          saveConfig();
        }
        state.selectedBarIdx = Number(btn.dataset.bar);
        state.selectedChordIdx = Number(btn.dataset.chord);
        renderBarsGrid();
        renderInspector();
        const chord = state.activeModel.devBars[state.selectedBarIdx]?.[state.selectedChordIdx];
        if (chord) auditionChord(chord);
      });
    });

    els.barsGrid.querySelectorAll('.toggle-bar-dev-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        toggleBarDev(Number(btn.dataset.toggleBarDev));
      });
    });

    els.barsGrid.querySelectorAll('.bar-resource-select').forEach(sel => {
      sel.addEventListener('change', (e) => {
        setBarOverride(Number(sel.dataset.barResource), e.target.value);
      });
    });
  }

  function populateLoopSelectors() {
    const barCount = Math.max(1, state.activeModel ? state.activeModel.devBars.length : 1);
    const makeOptions = (selected) => Array.from({ length: barCount }, (_, i) =>
      `<option value="${i}" ${i === selected ? 'selected' : ''}>C.${i + 1}</option>`
    ).join('');
    els.loopStartSelect.innerHTML = makeOptions(state.loopStart);
    els.loopEndSelect.innerHTML = makeOptions(state.loopEnd);
  }

  function populateRepStyleControls() {
    if (els.selectRepStyleGroup) {
      els.selectRepStyleGroup.innerHTML = STYLE_GROUP_ORDER.map(grp =>
        `<option value="${grp.key}" ${grp.key === state.repStyleGroup ? 'selected' : ''}>${grp.key}</option>`
      ).join('');
    }
    if (els.repStylePills) {
      els.repStylePills.innerHTML = STYLE_GROUP_ORDER.map(grp => {
        const active = grp.key === state.repStyleGroup;
        return `<button type="button" data-style-group="${grp.key}" class="rep-style-pill px-3 py-1.5 rounded-xl text-xs font-bold transition ${active ? 'bg-amber-500 text-white dark:text-slate-950 shadow-sm' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'}">${grp.key}</button>`;
      }).join('');

      els.repStylePills.querySelectorAll('.rep-style-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          selectRepStyleGroup(btn.dataset.styleGroup);
        });
      });
    }
  }

  function applyStandardDefaults(progId) {
    const prog = PROGRESSIONS[progId];
    if (!prog) return;
    state.repId = progId;
    state.repStyleGroup = prog.styleGroup;
    state.keyRep = prog.defaultKey;
    state.style = prog.defaultStyle;
    state.bpm = prog.defaultBpm;
    els.selectKeyRep.value = String(state.keyRep);
    els.selectStyle.value = state.style;
    els.bpmSlider.value = String(state.bpm);
    els.bpmValue.textContent = String(state.bpm);
  }

  function selectRepStyleGroup(groupKey) {
    state.repStyleGroup = groupKey;
    state.searchQuery = '';
    if (els.searchStandard) els.searchStandard.value = '';
    const items = Object.entries(PROGRESSIONS).filter(([, p]) => p.styleGroup === groupKey);
    if (items.length && !items.some(([id]) => id === state.repId)) {
      applyStandardDefaults(items[0][0]);
    }
    state.selectedBarIdx = 0;
    state.selectedChordIdx = 0;
    populateRepStyleControls();
    populateProgressionSelect();
    saveConfig();
    renderAll();
  }

  function populateProgressionSelect() {
    if (!els.selectProgression) return;
    const q = (state.searchQuery || '').trim().toLowerCase();
    let items = Object.entries(PROGRESSIONS).filter(([, p]) => p.styleGroup === state.repStyleGroup);
    if (q) {
      items = items.filter(([, p]) => {
        const keyStr = (p.keyLabel || noteName(p.defaultKey)).toLowerCase();
        return p.name.toLowerCase().includes(q) || keyStr.includes(q);
      });
    }
    if (!items.length) {
      els.selectProgression.innerHTML = `<option value="">Sin coincidencias en ${state.repStyleGroup}</option>`;
      return;
    }
    if (!items.some(([id]) => id === state.repId)) {
      applyStandardDefaults(items[0][0]);
    }
    els.selectProgression.innerHTML = items.map(([id, p], idx) => {
      const keyStr = p.keyLabel || noteName(p.defaultKey);
      return `<option value="${id}" ${id === state.repId ? 'selected' : ''}>${idx + 1}. ${p.name} (${keyStr} · ${p.defaultBpm} BPM)</option>`;
    }).join('');
  }

  function formatTransposedVariantName(variant, keyPc) {
    const colonIdx = variant.name.indexOf(':');
    const prefix = colonIdx > 0 ? variant.name.slice(0, colonIdx).trim() : variant.name.split('(')[0].trim();
    const preview = variant.bars.map(bar =>
      bar.map(c => formatChordSymbol(mod12(keyPc + c.rel), c.type, keyPc, Boolean(c.preferSharp))).join(' → ')
    ).join(' | ');
    return `${prefix}: ${preview}`;
  }

  function populateWalkingSubOptions() {
    let options = [];
    const kName = noteName(state.keyWalking);
    if (state.walkingTopic.startsWith('chord:')) {
      options = [
        `Ascendente en ${kName} (4 Movimientos Completos)`,
        `Descendente en ${kName} (Fund→2ª Inv y 4º→1º)`,
        `Posición Fundamental → 1ª Inversión (${kName} Asc.)`,
        `1ª Inversión → 2ª Inversión (${kName} Asc.)`,
        `2ª Inversión → 3ª Inversión (${kName} Asc.)`,
        `3ª Inversión → Fundamental (${kName} Asc.)`,
        `Descendente: Fundamental → 2ª Inversión (${kName})`,
        `Descendente: 2ª Inversión → Fundamental (${kName} 4º→1º)`
      ];
    } else {
      const mov = LAB_MOVEMENTS[state.walkingTopic] || LAB_MOVEMENTS.walk_4_asc4;
      options = mov.variants.map(v => formatTransposedVariantName(v, state.keyWalking));
    }
    if (state.walkingSubIdx >= options.length) state.walkingSubIdx = 0;

    els.selectWalkingSub.innerHTML = options.map((label, idx) =>
      `<option value="${idx}" ${idx === state.walkingSubIdx ? 'selected' : ''}>${label}</option>`
    ).join('');

    // Quick variant pills
    if (state.mode === 'walking' && options.length > 1) {
      els.variantPillsBar.classList.remove('hidden');
      els.variantPillsBar.innerHTML = `<span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Variantes (${kName}):</span>` +
        options.map((label, idx) => {
          const shortLabel = label.length > 42 ? label.slice(0, 42) + '…' : label;
          const active = idx === state.walkingSubIdx;
          return `<button type="button" data-sub="${idx}" class="sub-pill px-2.5 py-1 rounded-lg text-xs font-bold transition ${active ? 'bg-amber-500 text-white dark:text-slate-950' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'}">${shortLabel}</button>`;
        }).join('');

      els.variantPillsBar.querySelectorAll('.sub-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          state.walkingSubIdx = Number(btn.dataset.sub);
          els.selectWalkingSub.value = String(state.walkingSubIdx);
          state.selectedBarIdx = 0;
          state.selectedChordIdx = 0;
          saveConfig();
          renderAll();
        });
      });
    } else {
      els.variantPillsBar.classList.add('hidden');
      els.variantPillsBar.innerHTML = '';
    }
  }

  function renderCustomChips() {
    if (!state.customChords.length) {
      els.customChipsContainer.innerHTML = '<span class="text-xs text-slate-400 italic">Tu progresión está vacía. Agrega acordes arriba o usa una plantilla rápida.</span>';
      return;
    }
    els.customChipsContainer.innerHTML = state.customChords.map((ch, idx) => {
      const info = QUALITY_TO_CATALOG[ch.quality] || QUALITY_TO_CATALOG['7'];
      const sym = formatChordSymbol(ch.root, info.baseType, ch.root, false);
      return `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs font-mono font-bold text-amber-900 dark:text-amber-200">
          <span>${sym}</span>
          <span class="text-[10px] font-sans font-semibold text-amber-700 dark:text-amber-400">(${ch.beats}t)</span>
          <button type="button" data-remove="${idx}" class="remove-chip ml-0.5 text-rose-500 hover:text-rose-700 font-sans font-extrabold" title="Eliminar acorde">×</button>
        </span>
      `;
    }).join('');

    els.customChipsContainer.querySelectorAll('.remove-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        state.customChords.splice(Number(btn.dataset.remove), 1);
        saveConfig();
        renderAll();
      });
    });
    renderSavedCustomProgs();
  }

  function renderSavedCustomProgs() {
    if (!els.savedCustomProgsBar) return;
    if (!state.savedCustomProgs.length) {
      els.savedCustomProgsBar.classList.add('hidden');
      els.savedCustomProgsBar.innerHTML = '';
      return;
    }
    els.savedCustomProgsBar.classList.remove('hidden');
    els.savedCustomProgsBar.innerHTML = `<span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Guardadas:</span>` +
      state.savedCustomProgs.map((item, idx) => `
        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          <button type="button" data-load-prog="${idx}" class="load-saved-prog hover:underline">${item.name}</button>
          <button type="button" data-del-prog="${idx}" class="del-saved-prog text-rose-500 hover:text-rose-700 font-bold ml-0.5" title="Borrar">×</button>
        </span>
      `).join('');

    els.savedCustomProgsBar.querySelectorAll('.load-saved-prog').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = state.savedCustomProgs[Number(btn.dataset.loadProg)];
        if (item) {
          state.customChords = item.chords.map(c => ({ ...c }));
          state.customStrategy = item.strategy || 'auto';
          els.customGlobalStrategy.value = state.customStrategy;
          saveConfig();
          renderAll();
        }
      });
    });
    els.savedCustomProgsBar.querySelectorAll('.del-saved-prog').forEach(btn => {
      btn.addEventListener('click', () => {
        state.savedCustomProgs.splice(Number(btn.dataset.delProg), 1);
        saveConfig();
        renderSavedCustomProgs();
      });
    });
  }

  function copyChartToClipboard() {
    const model = state.activeModel;
    if (!model || !model.devBars.length) return;
    const origLine = model.baseBars.map(b => b.map(c => c.symbol).join(' ')).join(' | ');
    const devLine = model.devBars.map(b => b.map(c => c.symbol).join(' → ')).join(' | ');
    const text = `Desarrollo de Acordes — ${model.title} (${noteName(model.keyPc)})\nOriginal: | ${origLine} |\nDesarrollo: | ${devLine} |`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        const prev = els.btnCopyChart.textContent;
        els.btnCopyChart.textContent = '✓ Copiado';
        setTimeout(() => { els.btnCopyChart.textContent = prev; }, 1400);
      }).catch(() => {});
    }
  }

  function updateModeUI() {
    const activeTabCls = ['bg-amber-500', 'text-white', 'dark:text-slate-950', 'font-bold', 'shadow-sm'];
    const inactiveTabCls = ['text-slate-600', 'hover:text-slate-900', 'dark:text-slate-400', 'dark:hover:text-white', 'font-semibold'];

    const tabs = [
      { el: els.tabWalking, mode: 'walking', row: els.walkingControlsRow },
      { el: els.tabRepertoire, mode: 'repertoire', row: els.repControlsRow },
      { el: els.tabCustom, mode: 'custom', row: els.customControlsRow }
    ];

    tabs.forEach(t => {
      const isAct = state.mode === t.mode;
      t.row.classList.toggle('hidden', !isAct);
      t.el.classList.remove(...(isAct ? inactiveTabCls : activeTabCls));
      t.el.classList.add(...(isAct ? activeTabCls : inactiveTabCls));
    });
  }

  function renderAll() {
    updateModeUI();
    populateWalkingSubOptions();
    if (state.mode === 'custom') renderCustomChips();
    rebuildActiveModel();
    populateLoopSelectors();
    renderBarsGrid();
    renderInspector();
  }

  /* =====================================================================
     10. PRINTABLE STUDY SHEET (PDF)
  ===================================================================== */
  function buildAndPrintSheet() {
    const model = state.activeModel;
    if (!model || !model.devBars.length) return;

    const uniqueMap = new Map();
    model.devBars.forEach(bar => bar.forEach(c => {
      const key = `${c.symbol}|${c.voicing.tabString}`;
      if (!uniqueMap.has(key)) uniqueMap.set(key, c);
    }));

    const barsHtml = model.devBars.map((bar, idx) => {
      const orig = (model.baseBars[idx] || []).map(c => c.symbol).join(' · ');
      const dev = bar.map(c => c.symbol).join(' → ');
      return `
        <div class="print-break-avoid" style="border:1px solid #cbd5e1; border-radius:8px; padding:8px;">
          <div style="font-size:10px; font-weight:700; color:#64748b;">COMPÁS ${idx + 1}</div>
          <div style="font-size:11px; color:#475569; margin-top:2px;">Original: <strong>${orig}</strong></div>
          <div style="font-size:13px; font-weight:800; color:#0f172a; margin-top:3px;">${dev}</div>
        </div>
      `;
    }).join('');

    const diagramsHtml = Array.from(uniqueMap.values()).map(c => `
      <div class="print-break-avoid" style="border:1px solid #e2e8f0; border-radius:8px; padding:8px; text-align:center;">
        <div style="font-family:'JetBrains Mono',monospace; font-weight:800; font-size:13px;">${c.symbol}</div>
        <div style="font-size:10px; color:#64748b; margin-bottom:4px;">${c.voicing.caged}</div>
        <div style="display:flex; justify-content:center; align-items:center; gap:4px;">
          <div style="width:48%;">${renderChordBox(c.voicing, null, true, c, model.keyPc, true)}</div>
          <div style="width:52%;">${renderTrebleStaff(c.voicing, model.keyPc, c, null)}</div>
        </div>
        <div style="font-family:'JetBrains Mono',monospace; font-size:10px; color:#334155; margin-top:2px;">TAB: ${c.voicing.tabString}</div>
      </div>
    `).join('');

    els.printSheet.innerHTML = `
      <div style="border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:14px;">
        <h1 style="font-size:20px; font-weight:800; margin:0;">Desarrollo de Acordes — Hoja de Estudio</h1>
        <p style="font-size:12px; color:#475569; margin:4px 0 0;">
          <strong>${model.title}</strong> · Tonalidad: <strong>${noteName(model.keyPc)}</strong> · ${model.rhythmBadge} · ${model.motionBadge}
        </p>
      </div>
      <h2 style="font-size:13px; font-weight:800; text-transform:uppercase; margin:0 0 8px;">Progresión (Original vs Desarrollo)</h2>
      <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:8px; margin-bottom:18px;">${barsHtml}</div>
      <h2 style="font-size:13px; font-weight:800; text-transform:uppercase; margin:0 0 8px;">Diagramas de Acordes (Set ${state.stringSet === 'auto' ? 'Auto' : state.stringSet})</h2>
      <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:8px;">${diagramsHtml}</div>
    `;

    window.print();
  }

  /* =====================================================================
     11. THEME, CONFIG PERSISTENCE, SPLASH SCREEN & INTERACTIVE TUTORIAL
  ===================================================================== */
  const CONFIG_STORAGE_KEY = 'jcl-config-v1';
  const PROFILES_STORAGE_KEY = 'jcl-profiles-v1';

  function loadProfilesStore() {
    try {
      const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  }

  function saveProfilesStore(store) {
    try {
      localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(store));
    } catch (_) {}
  }

  function syncActiveProfileToStore() {
    if (!state.activeProfileId) return;
    const store = loadProfilesStore();
    const cleanName = (state.userProfile.name || '').trim() || 'Estudiante';
    store[state.activeProfileId] = {
      id: state.activeProfileId,
      name: cleanName,
      userProfile: { ...state.userProfile, name: cleanName },
      studyProgress: { ...state.studyProgress },
      selfEvaluations: Array.isArray(state.selfEvaluations) ? [...state.selfEvaluations] : [],
      earErrorBank: { ...(state.earErrorBank || {}) },
      savedCustomProgs: Array.isArray(state.savedCustomProgs) ? [...state.savedCustomProgs] : [],
      updatedAt: new Date().toISOString()
    };
    saveProfilesStore(store);
  }

  function populateWelcomeProfileSelect() {
    if (!els.welcomeProfileSelect) return;
    const store = loadProfilesStore();
    const list = Object.values(store)
      .filter(p => p && p.id && p.name)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));

    els.welcomeProfileSelect.innerHTML = '<option value="" selected>-- Cargar Perfil --</option>' +
      list.map(p => `<option value="${p.id}">${p.name}</option>`).join('');

    if (els.btnWelcomeDeleteProfile) {
      els.btnWelcomeDeleteProfile.disabled = !els.welcomeProfileSelect.value;
    }
  }

  function openWelcomeProfileModal() {
    if (!els.welcomeProfileModal) return;
    populateWelcomeProfileSelect();
    if (els.welcomeNewProfileName) els.welcomeNewProfileName.value = '';
    if (els.welcomeProfileError) {
      els.welcomeProfileError.textContent = '';
      els.welcomeProfileError.classList.add('hidden');
    }
    els.welcomeProfileModal.classList.remove('hidden');
  }

  function openTutorialPromptModal(userName) {
    if (!els.tutorialPromptModal) {
      openTutorial(0);
      return;
    }
    if (els.tutorialPromptTitle) {
      els.tutorialPromptTitle.textContent = userName ? `¡Bienvenido, ${userName}!` : '¡Bienvenido!';
    }
    els.tutorialPromptModal.classList.remove('hidden');
  }

  function closeTutorialPromptModal() {
    if (els.tutorialPromptModal) {
      els.tutorialPromptModal.classList.add('hidden');
    }
  }

  function openStudyModeChoiceModal(userName) {
    if (!els.studyModeChoiceModal) return;
    const rec = getRecommendedStudyStep();
    const totalMods = STUDY_MODULES.length;
    const totalLessons = STUDY_MODULES.reduce((sum, m) => sum + m.criteria.length, 0);
    const displayName = (userName || (state.userProfile && state.userProfile.name) || '').trim();
    if (els.studyChoiceTitle) {
      els.studyChoiceTitle.textContent = displayName && displayName !== 'Invitado'
        ? `¿Cómo deseas practicar hoy, ${displayName}?`
        : '¿Cómo deseas practicar hoy?';
    }
    if (els.studyChoiceSubtitle) {
      els.studyChoiceSubtitle.textContent = rec.allDone
        ? `¡Has completado los ${totalMods} módulos (${totalLessons} variantes) del Plan de Estudio! Puedes repasar Nivel 4 o practicar libremente.`
        : `Siguiente paso automático — Módulo ${rec.mod.num}/${totalMods}: ${rec.mod.title} (${rec.score}%). ${rec.nextActionText}`;
    }
    if (els.studyChoiceNextModHint) {
      if (rec.allDone) {
        els.studyChoiceNextModHint.textContent = 'Repasar Maestría Nivel 4';
      } else if (rec.nextCheckIdx >= 0) {
        els.studyChoiceNextModHint.textContent = `Módulo ${rec.mod.num}/${totalMods} · Lección ${rec.nextCheckIdx + 1}/${rec.mod.criteria.length} · ${rec.mod.targetBpm} BPM`;
      } else {
        els.studyChoiceNextModHint.textContent = `Módulo ${rec.mod.num}/${totalMods} · Evaluar a ${rec.mod.targetBpm} BPM`;
      }
    }
    els.studyModeChoiceModal.classList.remove('hidden');
  }

  function closeStudyModeChoiceModal() {
    if (els.studyModeChoiceModal) {
      els.studyModeChoiceModal.classList.add('hidden');
    }
  }

  function closeWelcomeProfileModal() {
    if (els.welcomeProfileModal) {
      els.welcomeProfileModal.classList.add('hidden');
    }
  }

  function activateProfileById(profileId) {
    const store = loadProfilesStore();
    const prof = store[profileId];
    if (!prof) return;
    state.activeProfileId = prof.id;
    state.userProfile = {
      name: prof.name,
      level: (prof.userProfile && prof.userProfile.level) || 'Intermedio',
      goalMin: (prof.userProfile && prof.userProfile.goalMin) || 30,
      focus: (prof.userProfile && prof.userProfile.focus) || 'Guitarra Jazz (Solo / Walking)',
      sessions: ((prof.userProfile && prof.userProfile.sessions) || 0) + 1,
      streakDays: (prof.userProfile && prof.userProfile.streakDays) || 0,
      totalMinutes: (prof.userProfile && prof.userProfile.totalMinutes) || 0,
      earBestCorrect: (prof.userProfile && prof.userProfile.earBestCorrect) || 0,
      lastSessionDate: (prof.userProfile && prof.userProfile.lastSessionDate) || ''
    };
    state.studyProgress = (prof.studyProgress && typeof prof.studyProgress === 'object') ? { ...prof.studyProgress } : {};
    state.selfEvaluations = Array.isArray(prof.selfEvaluations) ? [...prof.selfEvaluations] : [];
    state.earErrorBank = (prof.earErrorBank && typeof prof.earErrorBank === 'object') ? { ...prof.earErrorBank } : {};
    if (Array.isArray(prof.savedCustomProgs)) {
      state.savedCustomProgs = [...prof.savedCustomProgs];
    }
    syncControlsFromState();
    saveConfig();
    renderAll();
    closeWelcomeProfileModal();
    setTimeout(() => openStudyModeChoiceModal(prof.name), 180);
  }

  function createAndActivateProfile(rawName) {
    const cleanName = (rawName || '').trim();
    if (!cleanName) return;
    const store = loadProfilesStore();
    const match = Object.values(store).find(p => p && p.name && p.name.toLowerCase() === cleanName.toLowerCase());
    if (match) {
      activateProfileById(match.id);
      return;
    }
    const id = 'prof_' + Date.now();
    state.activeProfileId = id;
    state.userProfile = {
      name: cleanName,
      level: 'Intermedio',
      goalMin: 30,
      focus: 'Guitarra Jazz (Solo / Walking)',
      sessions: 1,
      lastSessionDate: new Date().toISOString().slice(0, 10),
      tutorialSeen: false
    };
    state.studyProgress = {};
    state.selfEvaluations = [];
    syncControlsFromState();
    saveConfig();
    renderAll();
    closeWelcomeProfileModal();
    // Al crear un usuario nuevo, ofrecer la opción de recorrer el tutorial u omitirlo
    setTimeout(() => {
      openTutorialPromptModal(cleanName);
    }, 200);
  }

  function enterAsGuest() {
    state.activeProfileId = null;
    state.userProfile = {
      name: 'Invitado',
      level: 'Intermedio',
      goalMin: 30,
      focus: 'Guitarra Jazz (Solo / Walking)',
      sessions: 0,
      lastSessionDate: ''
    };
    syncControlsFromState();
    saveConfig();
    closeWelcomeProfileModal();
    setTimeout(() => openStudyModeChoiceModal(''), 180);
  }

  function switchUserSession() {
    if (state.isPlaying) stopPlayback();
    saveConfig();
    closeStudyPlanModal();
    closeTutorialPromptModal();
    openWelcomeProfileModal();
  }

  function resetCurrentStudyProgress() {
    const name = (state.userProfile && state.userProfile.name) || 'este perfil';
    const ok = window.confirm(`¿Seguro que deseas reiniciar TODO el progreso del Plan de Estudio (módulos, evaluaciones, racha y estadísticas) para "${name}"? Esta acción no se puede deshacer.`);
    if (!ok) return;
    if (state.isPlaying) stopPlayback();
    state.studyProgress = {};
    state.selfEvaluations = [];
    state.earErrorBank = {};
    state.activeGuidedModId = null;
    state.activeGuidedStepIdx = -1;
    state.guidedLessonKeys = [];
    state.guidedKeyStepIdx = 0;
    if (state.userProfile) {
      state.userProfile.sessions = 0;
      state.userProfile.streakDays = 0;
      state.userProfile.totalMinutes = 0;
      state.userProfile.earBestCorrect = 0;
      state.userProfile.lastSessionDate = '';
    }
    syncControlsFromState();
    saveConfig();
    renderGuidedStudyBanner();
    renderStudyPlanModal();
  }

  function deleteCurrentStudentProfile() {
    const name = (state.userProfile && state.userProfile.name) || 'Invitado';
    const ok = window.confirm(`¿Seguro que deseas ELIMINAR POR COMPLETO el perfil de "${name}" junto con todo su progreso y evaluaciones? Esta acción no se puede deshacer.`);
    if (!ok) return;
    if (state.isPlaying) stopPlayback();
    if (state.activeProfileId) {
      const store = loadProfilesStore();
      delete store[state.activeProfileId];
      saveProfilesStore(store);
    }
    state.activeProfileId = null;
    state.userProfile = {
      name: '',
      level: 'Intermedio',
      goalMin: 30,
      focus: 'Guitarra Jazz (Solo / Walking)',
      sessions: 0,
      streakDays: 0,
      totalMinutes: 0,
      earBestCorrect: 0,
      lastSessionDate: ''
    };
    state.studyProgress = {};
    state.selfEvaluations = [];
    state.earErrorBank = {};
    state.savedCustomProgs = [];
    state.activeGuidedModId = null;
    state.activeGuidedStepIdx = -1;
    state.guidedLessonKeys = [];
    state.guidedKeyStepIdx = 0;
    renderGuidedStudyBanner();
    syncControlsFromState();
    saveConfig();
    closeStudyPlanModal();
    closeTutorialPromptModal();
    if (els.lessonCompleteModal) els.lessonCompleteModal.classList.add('hidden');
    openWelcomeProfileModal();
  }

  function logoutCurrentUser() {
    if (state.isPlaying) stopPlayback();
    // Guardar primero el progreso del perfil activo antes de cerrar sesión
    syncActiveProfileToStore();
    state.activeProfileId = null;
    state.userProfile = {
      name: '',
      level: 'Intermedio',
      goalMin: 30,
      focus: 'Guitarra Jazz (Solo / Walking)',
      sessions: 0,
      lastSessionDate: ''
    };
    state.studyProgress = {};
    state.selfEvaluations = [];
    state.activeGuidedModId = null;
    state.activeGuidedStepIdx = -1;
    renderGuidedStudyBanner();
    syncControlsFromState();
    saveConfig();
    closeStudyPlanModal();
    closeTutorialPromptModal();
    if (els.lessonCompleteModal) els.lessonCompleteModal.classList.add('hidden');
    openWelcomeProfileModal();
  }

  function saveConfig() {
    syncActiveProfileToStore();
    const payload = {
      theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
      activeProfileId: state.activeProfileId,
      mode: state.mode,
      walkingTopic: state.walkingTopic,
      walkingSubIdx: state.walkingSubIdx,
      keyWalking: state.keyWalking,
      repStyleGroup: state.repStyleGroup,
      repId: state.repId,
      repLevel: state.repLevel,
      chordPosition: state.chordPosition,
      keyRep: state.keyRep,
      style: state.style,
      stringSet: state.stringSet,
      instrument: state.instrument || 'guitar',
      requintoStaffMode: state.requintoStaffMode || 'concert',
      diagramLabelMode: state.diagramLabelMode,
      showNoteNames: state.showNoteNames,
      showScaleOverlay: state.showScaleOverlay,
      showWalkingLine: state.showWalkingLine,
      showVoiceArrows: state.showVoiceArrows,
      chordMelodyMode: state.chordMelodyMode,
      compingMode: state.compingMode || 'comping',
      keyMastery: state.keyMastery || {},
      leftHanded: state.leftHanded,
      chordZoom: state.chordZoom,
      cardVisualMode: state.cardVisualMode,
      atrilMode: state.atrilMode,
      showLeadSheet: state.showLeadSheet,
      audioVersion: state.audioVersion,
      bpm: state.bpm,
      guitarTone: state.guitarTone,
      tracks: { ...state.tracks },
      volumes: { ...state.volumes },
      melodyMode: state.melodyMode || 'guide_tones',
      guideStartNote: state.guideStartNote || '3',
      swingFeel: state.swingFeel,
      countIn: state.countIn,
      autoTempo: state.autoTempo,
      circle4ths: state.circle4ths,
      loopEnabled: state.loopEnabled,
      loopStart: state.loopStart,
      loopEnd: state.loopEnd,
      practiceMode: state.practiceMode,
      customChords: state.customChords,
      customDevLevel: state.customDevLevel,
      customStrategy: state.customStrategy,
      savedCustomProgs: state.savedCustomProgs,
      disabledDevBars: state.disabledDevBars,
      barOverrides: state.barOverrides,
      userProfile: { ...state.userProfile },
      studyProgress: state.studyProgress,
      selfEvaluations: Array.isArray(state.selfEvaluations) ? state.selfEvaluations : [],
      earErrorBank: state.earErrorBank || {}
    };
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function loadConfig() {
    let saved = null;
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (_) {}
    if (!saved || typeof saved !== 'object') return false;

    if (['walking', 'repertoire', 'custom'].includes(saved.mode)) state.mode = saved.mode;
    if (typeof saved.walkingTopic === 'string') state.walkingTopic = saved.walkingTopic;
    if (Number.isInteger(saved.walkingSubIdx) && saved.walkingSubIdx >= 0) state.walkingSubIdx = saved.walkingSubIdx;
    if (Number.isInteger(saved.keyWalking) && saved.keyWalking >= 0 && saved.keyWalking <= 11) state.keyWalking = saved.keyWalking;
    if (typeof saved.repStyleGroup === 'string' && STYLE_GROUP_ORDER.some(g => g.key === saved.repStyleGroup)) state.repStyleGroup = saved.repStyleGroup;
    if (typeof saved.repId === 'string' && PROGRESSIONS[saved.repId]) {
      state.repId = saved.repId;
      state.repStyleGroup = PROGRESSIONS[saved.repId].styleGroup;
    }
    if (Number.isInteger(saved.repLevel) && saved.repLevel >= 0 && saved.repLevel <= 4) state.repLevel = saved.repLevel;
    if (['auto', 'root_asc', 'root_desc', 'inv1', 'inv2_asc', 'inv2_desc', 'inv3'].includes(saved.chordPosition)) state.chordPosition = saved.chordPosition;
    if (Number.isInteger(saved.keyRep) && saved.keyRep >= 0 && saved.keyRep <= 11) state.keyRep = saved.keyRep;
    if (['swing', 'bossa', 'bebop', 'ballad'].includes(saved.style)) state.style = saved.style;
    if (VALID_STRING_SETS.includes(saved.stringSet)) state.stringSet = saved.stringSet;
    if (saved.instrument === 'guitar' || saved.instrument === 'requinto') {
      state.instrument = saved.instrument;
      applyInstrumentTuning(state.instrument);
    }
    if (saved.requintoStaffMode === 'concert' || saved.requintoStaffMode === 'transposed') {
      state.requintoStaffMode = saved.requintoStaffMode;
    }
    if (['fingers', 'notes', 'intervals'].includes(saved.diagramLabelMode)) state.diagramLabelMode = saved.diagramLabelMode;
    else if (typeof saved.showNoteNames === 'boolean') state.diagramLabelMode = saved.showNoteNames ? 'notes' : 'fingers';
    if (typeof saved.showNoteNames === 'boolean') state.showNoteNames = saved.showNoteNames;
    if (typeof saved.showScaleOverlay === 'boolean') state.showScaleOverlay = saved.showScaleOverlay;
    if (typeof saved.showWalkingLine === 'boolean') state.showWalkingLine = saved.showWalkingLine;
    if (typeof saved.showVoiceArrows === 'boolean') state.showVoiceArrows = saved.showVoiceArrows;
    if (typeof saved.chordMelodyMode === 'boolean') state.chordMelodyMode = saved.chordMelodyMode;
    if (saved.compingMode === 'comping' || saved.compingMode === 'block') state.compingMode = saved.compingMode;
    if (saved.keyMastery && typeof saved.keyMastery === 'object') state.keyMastery = { ...saved.keyMastery };
    if (typeof saved.leftHanded === 'boolean') state.leftHanded = saved.leftHanded;
    if (typeof saved.chordZoom === 'number' && saved.chordZoom >= 0.8 && saved.chordZoom <= 1.7) state.chordZoom = saved.chordZoom;
    if (['none', 'diagram', 'staff', 'both'].includes(saved.cardVisualMode)) state.cardVisualMode = saved.cardVisualMode;
    if (typeof saved.atrilMode === 'boolean') state.atrilMode = saved.atrilMode;
    if (typeof saved.showLeadSheet === 'boolean') state.showLeadSheet = saved.showLeadSheet;
    if (['original', 'developed'].includes(saved.audioVersion)) state.audioVersion = saved.audioVersion;
    if (typeof saved.bpm === 'number' && saved.bpm >= 50 && saved.bpm <= 260) state.bpm = saved.bpm;
    if (typeof saved.guitarTone === 'number' && saved.guitarTone >= 700 && saved.guitarTone <= 2600) state.guitarTone = saved.guitarTone;
    if (saved.tracks && typeof saved.tracks === 'object') {
      if (typeof saved.tracks.guitar === 'boolean') state.tracks.guitar = saved.tracks.guitar;
      if (typeof saved.tracks.melody === 'boolean') state.tracks.melody = saved.tracks.melody;
      if (typeof saved.tracks.bass === 'boolean') state.tracks.bass = saved.tracks.bass;
      if (typeof saved.tracks.drums === 'boolean') state.tracks.drums = saved.tracks.drums;
    }
    if (saved.volumes && typeof saved.volumes === 'object') {
      if (typeof saved.volumes.guitar === 'number') state.volumes.guitar = saved.volumes.guitar;
      if (typeof saved.volumes.melody === 'number') state.volumes.melody = saved.volumes.melody;
      if (typeof saved.volumes.bass === 'number') state.volumes.bass = saved.volumes.bass;
      if (typeof saved.volumes.drums === 'number') state.volumes.drums = saved.volumes.drums;
    }
    if (saved.melodyMode === 'guide_tones' || saved.melodyMode === 'phrasing') state.melodyMode = saved.melodyMode;
    if (['3', '7', '5', '9', 'R'].includes(saved.guideStartNote)) state.guideStartNote = saved.guideStartNote;
    if (typeof saved.swingFeel === 'number') state.swingFeel = saved.swingFeel;
    if (typeof saved.countIn === 'boolean') state.countIn = saved.countIn;
    if (typeof saved.autoTempo === 'boolean') state.autoTempo = saved.autoTempo;
    if (typeof saved.circle4ths === 'boolean') state.circle4ths = saved.circle4ths;
    if (typeof saved.loopEnabled === 'boolean') state.loopEnabled = saved.loopEnabled;
    if (Number.isInteger(saved.loopStart) && saved.loopStart >= 0) state.loopStart = saved.loopStart;
    if (Number.isInteger(saved.loopEnd) && saved.loopEnd >= 0) state.loopEnd = saved.loopEnd;
    if (typeof saved.practiceMode === 'boolean') state.practiceMode = saved.practiceMode;
    if (Array.isArray(saved.customChords)) state.customChords = saved.customChords;
    if (Number.isInteger(saved.customDevLevel) && saved.customDevLevel >= 0 && saved.customDevLevel <= 4) state.customDevLevel = saved.customDevLevel;
    if (['auto', 'root_asc', 'root_desc', 'inv1', 'inv2_asc', 'inv2_desc', 'inv3', 'asc1', 'desc1', 'desc2', 'none'].includes(saved.customStrategy)) state.customStrategy = saved.customStrategy;
    if (Array.isArray(saved.savedCustomProgs)) state.savedCustomProgs = saved.savedCustomProgs;
    if (saved.disabledDevBars && typeof saved.disabledDevBars === 'object') state.disabledDevBars = saved.disabledDevBars;
    if (saved.barOverrides && typeof saved.barOverrides === 'object') state.barOverrides = saved.barOverrides;
    if (typeof saved.activeProfileId === 'string' && saved.activeProfileId) {
      state.activeProfileId = saved.activeProfileId;
    }
    if (saved.userProfile && typeof saved.userProfile === 'object') {
      state.userProfile = { ...state.userProfile, ...saved.userProfile };
    }
    if (saved.studyProgress && typeof saved.studyProgress === 'object') {
      state.studyProgress = saved.studyProgress;
    }
    if (Array.isArray(saved.selfEvaluations)) {
      state.selfEvaluations = saved.selfEvaluations;
    }
    if (saved.earErrorBank && typeof saved.earErrorBank === 'object') {
      state.earErrorBank = saved.earErrorBank;
    }

    return saved.theme === 'dark';
  }

  function syncControlsFromState() {
    els.selectWalkingTopic.value = state.walkingTopic;
    els.selectKeyWalking.value = String(state.keyWalking);
    els.selectStringSetWalking.value = state.stringSet;
    els.selectStringSetGlobal.value = state.stringSet;
    els.selectRepStyleGroup.value = state.repStyleGroup;
    els.selectProgression.value = state.repId;
    els.selectLevel.value = String(state.repLevel);
    els.selectChordPosition.value = state.chordPosition;
    els.selectKeyRep.value = String(state.keyRep);
    els.selectStyle.value = state.style;
    if (els.customDevLevel) els.customDevLevel.value = String(Number.isInteger(state.customDevLevel) ? state.customDevLevel : 2);
    els.customGlobalStrategy.value = state.customStrategy;

    els.bpmSlider.value = String(state.bpm);
    els.bpmValue.textContent = String(state.bpm);
    els.volGuitar.value = String(Math.round(state.volumes.guitar * 100));
    if (els.volMelody) els.volMelody.value = String(Math.round((state.volumes.melody ?? 0.82) * 100));
    els.volBass.value = String(Math.round(state.volumes.bass * 100));
    els.volDrums.value = String(Math.round(state.volumes.drums * 100));
    els.toneSlider.value = String(state.guitarTone);
    els.selectSwingFeel.value = String(state.swingFeel);
    els.chkCountIn.checked = state.countIn;

    updateTrackBtn(els.toggleGuitar, state.tracks.guitar, 'bg-amber-500');
    if (els.toggleMelody) updateTrackBtn(els.toggleMelody, Boolean(state.tracks.melody), 'bg-violet-600');
    updateTrackBtn(els.toggleBass, state.tracks.bass, 'bg-emerald-600');
    updateTrackBtn(els.toggleDrums, state.tracks.drums, 'bg-sky-600');
    if (els.btnListenHarmony && els.btnListenMelody && els.btnListenBoth) {
      const mOn = Boolean(state.tracks.melody);
      const gOn = Boolean(state.tracks.guitar);
      const setListen = (el, active) => {
        el.classList.toggle('bg-violet-600', active);
        el.classList.toggle('text-white', active);
      };
      setListen(els.btnListenHarmony, gOn && !mOn);
      setListen(els.btnListenMelody, !gOn && mOn);
      setListen(els.btnListenBoth, gOn && mOn);
    }
    if (els.btnClearMelodyMidi && els.melodySourceLabel) {
      const hasMid = hasActiveCustomMelody();
      els.btnClearMelodyMidi.classList.toggle('hidden', !hasMid);
      els.melodySourceLabel.classList.toggle('hidden', !hasMid);
      els.melodySourceLabel.textContent = hasMid ? `Lead Sheet: ${state.customMelodyName}` : '';
    }
    if (els.melodyOptionsRibbon) {
      const mOn = Boolean(state.tracks.melody);
      const hasMid = hasActiveCustomMelody();
      els.melodyOptionsRibbon.classList.toggle('hidden', !mOn);
      if (els.selectMelodyMode) els.selectMelodyMode.value = state.melodyMode || 'guide_tones';
      if (els.selectGuideStartNote) els.selectGuideStartNote.value = state.guideStartNote || '3';
      const isGuide = (state.melodyMode || 'guide_tones') === 'guide_tones';
      if (els.guideStartNoteWrap) els.guideStartNoteWrap.classList.toggle('hidden', !isGuide || hasMid);
      if (els.melodyModeHint) {
        els.melodyModeHint.textContent = hasMid
          ? `Reproduciendo archivo MIDI importado: ${state.customMelodyName}`
          : (isGuide
            ? 'Enlace estricto por mínima distancia (3ª ↔ 7ª / 5ª ↔ 9ª)'
            : 'Frases de 4 compases con pregunta, respuesta, bordaduras y respiración');
      }
      if (!mOn) updateMelodyLiveBadge('');
    }
    const setToggleBtnVisual = (el, active, activeBg, inactiveText = 'text-slate-700', inactiveDarkText = 'dark:text-slate-200') => {
      if (!el) return;
      el.classList.remove('bg-white', 'bg-slate-100', 'bg-slate-200', 'dark:bg-slate-800', 'text-slate-700', 'dark:text-slate-200', 'text-violet-800', 'dark:text-violet-200', 'text-white', 'shadow-sm', activeBg);
      if (active) {
        el.classList.add(activeBg, 'text-white', 'shadow-sm');
      } else {
        el.classList.add('bg-white', 'dark:bg-slate-800', inactiveText, inactiveDarkText);
      }
    };
    if (els.btnLeadSheetMode && els.leadSheetModeLabel) {
      const lsOn = Boolean(state.showLeadSheet);
      els.leadSheetModeLabel.textContent = lsOn ? 'Lead Sheet: On' : 'Lead Sheet: Off';
      setToggleBtnVisual(els.btnLeadSheetMode, lsOn, 'bg-violet-600');
      els.btnLeadSheetMode.classList.toggle('border-violet-600', lsOn);
    }
    if (els.btnToggleLeadSheetRibbon && els.leadSheetRibbonLabel) {
      const lsOn = Boolean(state.showLeadSheet);
      els.leadSheetRibbonLabel.textContent = lsOn ? 'Ocultar Lead Sheet' : 'Ver Lead Sheet';
      setToggleBtnVisual(els.btnToggleLeadSheetRibbon, lsOn, 'bg-violet-600', 'text-violet-800', 'dark:text-violet-200');
    }
    const isPlayAlong = !state.tracks.guitar && state.tracks.bass && state.tracks.drums;
    setToggleBtnVisual(els.btnPlayAlong, isPlayAlong, 'bg-emerald-600');
    if (els.btnAtrilMode) setToggleBtnVisual(els.btnAtrilMode, Boolean(state.atrilMode), 'bg-sky-600');
    if (els.btnChordMelody && els.chordMelodyLabel) {
      const cmOn = Boolean(state.chordMelodyMode);
      els.chordMelodyLabel.textContent = cmOn ? 'Chord-Melody: On' : 'Chord-Melody: Off';
      setToggleBtnVisual(els.btnChordMelody, cmOn, 'bg-fuchsia-600');
    }
    if (els.selectCompingMode) els.selectCompingMode.value = state.compingMode || 'comping';
    if (els.btnToggleVoiceArrows) {
      els.btnToggleVoiceArrows.textContent = state.showVoiceArrows ? '🔀 Enlaces: On' : '🔀 Enlaces: Off';
      setToggleBtnVisual(els.btnToggleVoiceArrows, Boolean(state.showVoiceArrows), 'bg-emerald-600');
    }
    if (els.btnCircle4ths) setToggleBtnVisual(els.btnCircle4ths, Boolean(state.circle4ths), 'bg-amber-500');
    if (els.btnAutoTempo) setToggleBtnVisual(els.btnAutoTempo, Boolean(state.autoTempo), 'bg-emerald-600');
    if (els.btnLoopToggle) setToggleBtnVisual(els.btnLoopToggle, Boolean(state.loopEnabled), 'bg-indigo-600');

    const lblNames = { fingers: 'Ver: Dedos', notes: 'Ver: Notas', intervals: 'Ver: Intervalos' };
    els.btnToggleNoteNames.textContent = lblNames[state.diagramLabelMode] || 'Ver: Dedos';
    if (els.selectDiagramLabelMode) {
      els.selectDiagramLabelMode.value = state.diagramLabelMode || 'fingers';
    }
    const togglePillStyle = (el, active, activeBg) => {
      if (!el) return;
      el.classList.toggle(activeBg, active);
      el.classList.toggle('text-white', active);
      el.classList.toggle('bg-slate-100', !active);
      el.classList.toggle('dark:bg-slate-800', !active);
      el.classList.toggle('text-slate-700', !active);
      el.classList.toggle('dark:text-slate-200', !active);
    };
    els.btnToggleScaleOverlay.textContent = state.showScaleOverlay ? '🎸 Escala: On' : '🎸 Escala: Off';
    togglePillStyle(els.btnToggleScaleOverlay, state.showScaleOverlay, 'bg-sky-600');

    els.btnToggleWalkingLine.textContent = state.showWalkingLine ? '👣 Walking: On' : '👣 Walking: Off';
    togglePillStyle(els.btnToggleWalkingLine, state.showWalkingLine, 'bg-emerald-600');

    togglePillStyle(els.btnToggleLeftHanded, state.leftHanded, 'bg-amber-500');

    if (els.headerUserName) {
      els.headerUserName.textContent = (state.userProfile && state.userProfile.name) ? state.userProfile.name.split(' ')[0] : 'Plan';
    }
    if (els.selectCardVisualMode) {
      els.selectCardVisualMode.value = state.cardVisualMode || 'none';
    }
    if (els.selectInstrument) {
      els.selectInstrument.value = state.instrument || 'guitar';
    }
    if (els.btnRequintoStaffMode) {
      const isReq = state.instrument === 'requinto';
      els.btnRequintoStaffMode.classList.toggle('hidden', !isReq);
      els.btnRequintoStaffMode.textContent = state.requintoStaffMode === 'transposed' ? '🎼 Transpositor' : '🎼 Nota Real';
    }
    applyChordZoom();

    if (els.atrilModeLabel && els.btnAtrilMode) {
      els.atrilModeLabel.textContent = state.atrilMode ? 'Atril: On' : 'Atril: Off';
      els.btnAtrilMode.classList.toggle('bg-sky-600', state.atrilMode);
      els.btnAtrilMode.classList.toggle('text-white', state.atrilMode);
    }

    els.circle4thsLabel.textContent = state.circle4ths ? 'Círculo 4ªs: On' : 'Círculo 4ªs: Off';
    els.btnCircle4ths.classList.toggle('bg-amber-500', state.circle4ths);
    els.btnCircle4ths.classList.toggle('text-white', state.circle4ths);

    els.autoTempoLabel.textContent = state.autoTempo ? '+5 BPM: On' : '+5 BPM: Off';
    els.btnAutoTempo.classList.toggle('bg-emerald-600', state.autoTempo);
    els.btnAutoTempo.classList.toggle('text-white', state.autoTempo);

    els.loopLabel.textContent = state.loopEnabled ? 'Bucle: On' : 'Bucle: Off';
    els.btnLoopToggle.classList.toggle('bg-indigo-600', state.loopEnabled);
    els.btnLoopToggle.classList.toggle('text-white', state.loopEnabled);

    document.body.classList.toggle('practice-mode', state.practiceMode);
    els.practiceText.textContent = state.practiceMode ? 'Salir' : 'Práctica';
    updateAudioABButtons();
  }

  function applyChordZoom() {
    document.documentElement.style.setProperty('--chord-zoom', String(state.chordZoom));
    if (els.zoomValueLabel) {
      els.zoomValueLabel.textContent = `${Math.round(state.chordZoom * 100)}%`;
    }
  }

  function applyTheme(isDark, persist = true) {
    document.documentElement.classList.toggle('dark', isDark);
    els.themeIcon.textContent = isDark ? '☀️' : '🌙';
    els.themeText.textContent = isDark ? 'Claro' : 'Oscuro';
    if (persist) saveConfig();
    if (state.activeModel) {
      if (state.cardVisualMode && state.cardVisualMode !== 'none') renderBarsGrid();
      renderInspector();
    }
  }

  function updateTrackBtn(btn, active, activeBg) {
    btn.classList.toggle('opacity-40', !active);
    btn.classList.toggle('line-through', !active);
    if (active) {
      btn.classList.add(activeBg);
    }
  }

  function updateAudioABButtons() {
    const isDev = state.audioVersion === 'developed';
    const act = ['bg-amber-500', 'text-white', 'dark:text-slate-950', 'font-bold', 'shadow-sm', 'ab-btn-active'];
    const inact = ['text-slate-600', 'dark:text-slate-400', 'font-semibold'];

    els.btnAudioDeveloped.classList.remove(...(isDev ? inact : act));
    els.btnAudioDeveloped.classList.add(...(isDev ? act : inact));
    els.btnAudioOriginal.classList.remove(...(isDev ? act : inact));
    els.btnAudioOriginal.classList.add(...(isDev ? inact : act));
  }

  /* ── 5-SECOND CINEMATIC SPLASH SCREEN ── */
  let splashTimer = null;
  function hideSplash() {
    if (splashTimer) {
      clearTimeout(splashTimer);
      splashTimer = null;
    }
    if (els.splashScreen) {
      els.splashScreen.classList.add('splash-hidden');
    }
    openWelcomeProfileModal();
  }

  function initSplash() {
    if (!els.splashScreen) return;
    // 5.2 seconds so the user can enjoy the full presentation comfortably (4–6s)
    splashTimer = setTimeout(hideSplash, 5200);
  }

  /* ── INTERACTIVE TUTORIAL (9 STEPS — ALL TOOLS) ── */
  let tutorialStepIdx = 0;
  let lastSpotlightEl = null;

  const TUTORIAL_STEPS = [
    {
      title: '¿Qué es el Desarrollo de Acordes y cómo empezar?',
      target: null,
      body: `
        <p>El <strong>Desarrollo de Acordes</strong> es una técnica esencial del jazz y la guitarra moderna que consiste en <strong>transformar acordes estáticos de 1 o varios compases en líneas armónicas en movimiento</strong>.</p>
        <div class="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-1.5">
          <p class="font-bold text-amber-900 dark:text-amber-200">Dos formas de estudiar al iniciar sesión:</p>
          <ul class="list-disc pl-4 space-y-1">
            <li><strong>🧭 Plan de Estudio Guiado (18 Módulos · 96 Lecciones):</strong> Te orienta automáticamente paso a paso por <strong>todos los voicings</strong> (Shell, Drop 2, Drop 3, Drop 2&amp;4, Drop 2&amp;3, Doble Drop y Rootless Tipos 1–4), todas las variantes, inversiones, II–V–I en 12 tonos y estándares.</li>
            <li><strong>🎸 Práctica Libre:</strong> Explora a tu ritmo los <strong>80 estándares</strong>, el Laboratorio de Walking Bass y el constructor <strong>Mi Progresión</strong>.</li>
            <li><strong>Conducción de Voces y Walking Bass:</strong> Enlaza cada acorde mediante inversiones, °7 de paso, IIm7 del destino y sustitutos tritonales (Sub7).</li>
          </ul>
        </div>
      `,
      tryLabel: null
    },
    {
      title: 'Modo 1: Walking Bass, Desarrollo y II–V–I en Círculo de 4ªs',
      target: () => els.walkingControlsRow,
      body: `
        <p>En <strong>1. Walking Bass y Desarrollo</strong> tienes todos los recursos clasificados por tipo y disponibles en las <strong>12 tonalidades</strong>:</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>II–V–I Mayor y Menor (48 compases):</strong> Toda la progresión en <strong>Círculo de 4ªs</strong> (12 filas × 4 compases) con sus 10 variantes de desarrollo y ortografía exacta por tonalidad.</li>
          <li><strong>Movimientos de fundamentales:</strong> Ritmo a 2 tiempos (Sub7), enlaces a 4ª y 5ª justa ascendente/descendente y escalas armonizadas de 2 compases.</li>
          <li><strong>10 Modos por inversiones:</strong> Jónico, Lidio, Mixolidio, <strong>Mixolidio #4</strong>, <strong>Mixolidio b2 b6</strong>, Dórico, Menor Melódico, Eólico, Armónico y Locrio.</li>
        </ul>
      `,
      tryLabel: 'Ver II–V–I en 12 Tonos',
      onTry: () => { state.mode = 'walking'; state.walkingTopic = 'iivi_lab_major'; state.walkingSubIdx = 0; state.keyWalking = 0; syncControlsFromState(); renderAll(); }
    },
    {
      title: 'Modo 2: 80 Estándares por Estilo, Niveles (0–4) y Posición',
      target: () => els.repControlsRow,
      body: `
        <p>En <strong>2. Estándares</strong> tienes <strong>4 estilos separados</strong> (<em>Swing & Blues</em>, <em>Bebop</em>, <em>Bossa Nova</em> y <em>Ballad & Menor</em>) con 20 temas completos por estilo en su <strong>tono y BPM originales</strong>.</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>Niveles 0 a 4:</strong> Desde básico hasta <strong>Nivel 4 Combinado</strong> (mezcla inversiones, escalas, °7 y Sub7).</li>
          <li><strong>Sensible al ritmo armónico:</strong> Aplica automáticamente recursos distintos para acordes de <strong>2t, 4t u 8t</strong>, y en cada compás puedes elegir el recurso puntual o dejarlo en <em>Original</em>.</li>
          <li><strong>Conducción por Posición:</strong> Practica partiendo desde Fundamental, 1ª, 2ª o 3ª inversión.</li>
        </ul>
      `,
      tryLabel: 'Abrir Estándares',
      onTry: () => { state.mode = 'repertoire'; populateRepStyleControls(); populateProgressionSelect(); renderAll(); }
    },
    {
      title: 'Modo 3: Mi Progresión, Nivel (0–4), Audio A/B y Compartir (🔗)',
      target: () => els.timelineSection,
      body: `
        <p>En <strong>3. Mi Progresión</strong> puedes construir tus propias progresiones o importar un tema en <strong>MusicXML (.xml/.musicxml) o MIDI (.mid)</strong> con el mismo motor de desarrollo completo que los Estándares:</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>Nivel de Desarrollo (0–4) y Posición:</strong> Elige globalmente desde inversiones básicas hasta Nivel 4 Combinado, y en <strong>cada compás</strong> selecciona individualmente qué recurso aplicar o déjalo en <em>Original</em>.</li>
          <li><strong>Audio A/B (Original / Desarrollada):</strong> Cambia en vivo mientras suena la pista para comparar los acordes estáticos frente al desarrollo.</li>
          <li><strong>🔗 Compartir:</strong> Copia un enlace directo con tu progresión, tono, nivel y BPM para enviarlo a alumnos o colegas.</li>
        </ul>
      `,
      tryLabel: 'Escuchar acorde actual',
      onTry: () => {
        const c = state.activeModel?.devBars[state.selectedBarIdx]?.[state.selectedChordIdx];
        if (c) auditionChord(c);
      }
    },
    {
      title: '🎵 Melodía (Notas Guía / Fraseo), 📄 Lead Sheet e Importación XML/MIDI',
      target: () => els.toggleMelody,
      body: `
        <p>Activa <strong>🎵 Melodía</strong> en la barra superior o abre <strong>📄 Lead Sheet</strong> para estudiar la relación entre melodía y armonía:</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>🎯 Notas Guía Enlazadas:</strong> Elige con qué grado iniciar (<strong>3ª, 7ª, 5ª, 9ª o R</strong>) y escucha un enlace estricto por mínima distancia con <strong>ortografía coherente con cada acorde</strong> (ej. en <code>B7</code>: <code>3ª = D#</code>, <code>9ª = C#</code>).</li>
          <li><strong>🎷 Fraseo Jazzístico:</strong> Frases de 4 compases con pregunta, respuesta, bordaduras cromáticas y respiración, adaptadas a Swing, Bebop, Bossa y Balada.</li>
          <li><strong>📄 Lead Sheet Responsivo + 📂 .xml/.mid:</strong> Se adapta automáticamente a <strong>2 compases en celular</strong>, 3 en tablet y 4 en PC, con guía de pulso en vivo, botón <strong>⛶ Solo Partitura</strong>, alternador <strong>Sin Desarrollo / Con Desarrollo</strong> e importación de MusicXML (con <strong>anacrusa, repeticiones, casillas, Segno y Coda</strong>).</li>
        </ul>
      `,
      tryLabel: 'Probar Lead Sheet y Melodía',
      onTry: () => {
        state.tracks.melody = true;
        state.showLeadSheet = true;
        syncControlsFromState();
        renderLeadSheet();
      }
    },
    {
      title: '🎸 Requinto Puntero (A–D–G–C–E–A) y Transposición Automática',
      target: () => els.practiceToolbar,
      body: `
        <p>Si tocas <strong>Requinto Puntero</strong> (afinación <code>A–D–G–C–E–A</code>, una 4ª justa más aguda que la guitarra), selecciónalo en el menú <strong>Inst:</strong> de la barra de práctica:</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>Cifrado Dual Inteligente:</strong> Muestra en grande la posición/cifrado que tocas en el requinto y debajo la equivalencia de sonido real (<strong>Real:</strong>) con ortografía exacta.</li>
          <li><strong>🎼 Nota Real / Transpositor:</strong> Alterna el pentagrama entre altura real de concierto y escritura transpositora para requinto, y el audio suena siempre en la afinación real del instrumento.</li>
        </ul>
      `,
      tryLabel: 'Probar Modo Requinto',
      onTry: () => {
        state.instrument = 'requinto';
        applyInstrumentTuning('requinto');
        syncControlsFromState();
        renderAll();
      }
    },
    {
      title: 'Gráficos Grandes, Auto-Scroll al Reproducir y Modo Atril (🎼)',
      target: () => els.practiceToolbar,
      body: `
        <p>Personaliza la lectura en celular, tablet o computador desde la barra de práctica:</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>Gráficos bajo el Cifrado (🎸 Esquema / 🎼 Partitura / 🎸+🎼 Ambos):</strong> Muestra el diagrama de guitarra y/o el pentagrama en Clave de Sol en tamaño grande y proporcional al cifrado, optimizado tanto en escritorio como en móvil.</li>
          <li><strong>Seguimiento Automático (Auto-Scroll):</strong> Al dar <strong>Play</strong>, la pantalla se desplaza suavemente siguiendo el acorde activo para que el cifrado, diagrama y partitura siempre permanezcan visibles.</li>
          <li><strong>Zoom (A- / A+) y 🎼 Modo Atril:</strong> Ajusta el tamaño a tu gusto o activa el Atril para ver en grande el acorde <strong>▶ Ahora</strong> y el <strong>⏭ Siguiente</strong>.</li>
        </ul>
      `,
      tryLabel: 'Probar Modo Atril',
      onTry: () => { state.atrilMode = true; syncControlsFromState(); renderInspector(); }
    },
    {
      title: 'Diapasón, Estructuras (Drops, Shell, Rootless) y Etiquetas',
      target: () => els.fretboardSection,
      body: `
        <p>El inspector muestra el <strong>diapasón interactivo (trastes 0–15)</strong>, el <strong>diagrama vertical</strong> y el <strong>pentagrama en Clave de Sol</strong> con ortografía exacta por acorde (ej. <code>A7 = A C# E G</code>).</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>Todas las estructuras de acordes:</strong> Alterna entre <em>Auto</em>, <strong>Drop 2</strong> (6ª, 5ª, 4ª), <strong>Drop 3</strong> (6ª, 5ª), <strong>Drop 2 &amp; 4</strong>, <strong>Drop 2 &amp; 3</strong>, <strong>Doble Drop 2 &amp; 3</strong>, <strong>Shell Voicings (1-3-7)</strong> y <strong>Rootless Tipos 1–4</strong> (sin fundamental).</li>
          <li><strong>Ver (✋ Dedos / 🎵 Notas / 📐 Intervalos):</strong> Cambia al instante las etiquetas dentro de todos los diagramas y del diapasón.</li>
          <li><strong>🎵 Arpegiar, 🎸 Escala, 👣 Walking y ✋ Zurdo:</strong> Escucha cada nota, visualiza la escala del acorde y traza la línea del bajo sobre el mástil.</li>
        </ul>
      `,
      tryLabel: 'Arpegiar y ver Escala',
      onTry: () => {
        state.showScaleOverlay = true;
        syncControlsFromState();
        renderInspector();
        const c = state.activeModel?.devBars[state.selectedBarIdx]?.[state.selectedChordIdx];
        if (c) arpeggiateChord(c);
      }
    },
    {
      title: 'Conducción de Voces (4 Líneas) y Lógica Armónica',
      target: () => els.logicSection,
      body: `
        <p>El visor de <strong>Conducción de Voces</strong> analiza cuerda por cuerda cómo se mueve cada voz hacia el acorde siguiente: <span class="text-emerald-600 font-bold">Nota común</span>, <span class="text-amber-600 font-bold">Grado conjunto (½-1T)</span> o Salto.</p>
        <p>El panel de <strong>Lógica Armónica</strong> explica cada recurso y aplica la regla guitarrística del sustituto tritonal: <strong>6ª cuerda = X7(b5)</strong> y <strong>5ª cuerda = X7(9)</strong>.</p>
      `,
      tryLabel: null
    },
    {
      title: 'Entrenador de Oído (🎧) y Banco de Errores',
      target: () => els.btnOpenEarQuiz,
      body: `
        <p>Abre <strong>🎧 Oído</strong> en la barra superior para entrenar tu audición armónica en las 12 tonalidades:</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>Niveles por categoría:</strong> Todos los retos, Inversiones, Sub7 y Enlaces (4ª/5ª) o Cadencias II–V–I y Modos.</li>
          <li><strong>🔁 Repasar mis Errores:</strong> Los enlaces fallados se guardan automáticamente en tu perfil para practicarlos hasta dominarlos.</li>
        </ul>
      `,
      tryLabel: 'Abrir Entrenador de Oído',
      onTry: () => { closeTutorial(); openEarQuiz(); }
    },
    {
      title: 'Plan Guiado (18 Módulos · 96 Lecciones), Evaluaciones y Exportación',
      target: () => els.btnOpenStudyPlan,
      body: `
        <p>En <strong>🎓 Plan / Perfil</strong> llevas el control total de tu avance (y puedes <strong>🔄 Cambiar Usuario</strong> o <strong>🚪 Cerrar Sesión</strong> desde la barra superior):</p>
        <ul class="list-disc pl-4 space-y-1">
          <li><strong>Plan Automático (18 Módulos · 96 Lecciones):</strong> Selecciona automáticamente tanto la variante como el <strong>tipo de voicing</strong> (Shell 6ª/5ª, Drop 2, Drop 3, Drop 2&amp;4, Drop 2&amp;3, Doble Drop y Rootless 1–4) con su objetivo y forma sugerida de trabajo.</li>
          <li><strong>Autoevaluación, Co-evaluación y Docente:</strong> Al terminar cada lección se abre el modal evaluativo y actualiza el <strong>gráfico estadístico</strong> (exportable a <strong>CSV</strong>).</li>
          <li><strong>🎚️ Mezcla y Exportación:</strong> Ajusta volúmenes (Gtr/Bajo/Ritmo), Tono Archtop, Swing, cuenta atrás 1-2-3-4, <strong>Play-Along</strong>, <strong>Bucle</strong>, <strong>+5 BPM</strong>, y exporta <strong>MIDI (.mid)</strong>, <strong>Hoja PDF</strong> o respaldo <strong>.json</strong>.</li>
        </ul>
        <p class="text-[11px] font-semibold text-amber-700 dark:text-amber-400">Atajos en PC: <kbd class="px-1 rounded bg-slate-200 dark:bg-slate-800">Espacio</kbd> Play · <kbd class="px-1 rounded bg-slate-200 dark:bg-slate-800">←/→</kbd> Acorde · <kbd class="px-1 rounded bg-slate-200 dark:bg-slate-800">A/B</kbd> Audio · <kbd class="px-1 rounded bg-slate-200 dark:bg-slate-800">L</kbd> Bucle.</p>
      `,
      tryLabel: 'Cerrar y empezar',
      onTry: () => closeTutorial()
    }
  ];

  function clearTutorialSpotlight() {
    if (lastSpotlightEl) {
      lastSpotlightEl.classList.remove('tutorial-spotlight');
      lastSpotlightEl = null;
    }
  }

  function renderTutorialStep() {
    const step = TUTORIAL_STEPS[tutorialStepIdx];
    if (!step) return;
    clearTutorialSpotlight();

    els.tutorialStepBadge.textContent = `Paso ${tutorialStepIdx + 1} de ${TUTORIAL_STEPS.length}`;
    els.tutorialTitle.textContent = step.title;
    els.tutorialBody.innerHTML = step.body;

    els.tutorialDots.innerHTML = TUTORIAL_STEPS.map((_, idx) =>
      `<button type="button" data-tstep="${idx}" class="w-2.5 h-2.5 rounded-full transition ${idx === tutorialStepIdx ? 'bg-amber-500 scale-110' : 'bg-slate-300 dark:bg-slate-700'}"></button>`
    ).join('');
    els.tutorialDots.querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        tutorialStepIdx = Number(b.dataset.tstep);
        renderTutorialStep();
      });
    });

    els.btnTutorialPrev.disabled = tutorialStepIdx === 0;
    els.btnTutorialPrev.classList.toggle('opacity-40', tutorialStepIdx === 0);
    els.btnTutorialNext.textContent = tutorialStepIdx === TUTORIAL_STEPS.length - 1 ? 'Finalizar ✓' : 'Siguiente →';

    if (step.tryLabel && step.onTry) {
      els.btnTutorialTry.classList.remove('hidden');
      els.btnTutorialTry.textContent = `▶ ${step.tryLabel}`;
    } else {
      els.btnTutorialTry.classList.add('hidden');
    }

    if (step.target) {
      const el = step.target();
      if (el && !el.classList.contains('hidden')) {
        el.classList.add('tutorial-spotlight');
        lastSpotlightEl = el;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  function openTutorial(step = 0) {
    tutorialStepIdx = step;
    els.tutorialModal.classList.remove('hidden');
    renderTutorialStep();
  }

  function closeTutorial() {
    clearTutorialSpotlight();
    els.tutorialModal.classList.add('hidden');
    if (state.userProfile && state.userProfile.tutorialSeen === false) {
      state.userProfile.tutorialSeen = true;
      saveConfig();
      setTimeout(() => openStudyModeChoiceModal(), 180);
    }
  }

  function navigateChordByDelta(delta) {
    const flat = getFlatDevChords();
    if (!flat.length) return;
    const curIdx = flat.findIndex(c => c.barIdx === state.selectedBarIdx && c.chordIdx === state.selectedChordIdx);
    const nextIdx = (curIdx + delta + flat.length) % flat.length;
    const target = flat[nextIdx];
    state.selectedBarIdx = target.barIdx;
    state.selectedChordIdx = target.chordIdx;
    highlightActiveChordButton();
    renderInspector();
    auditionChord(target);
  }

  function bindEvents() {
    // Tabs
    els.tabWalking.addEventListener('click', () => {
      state.mode = 'walking';
      state.selectedBarIdx = 0;
      state.selectedChordIdx = 0;
      saveConfig();
      renderAll();
    });
    els.tabRepertoire.addEventListener('click', () => {
      state.mode = 'repertoire';
      state.selectedBarIdx = 0;
      state.selectedChordIdx = 0;
      populateRepStyleControls();
      populateProgressionSelect();
      applyStandardDefaults(state.repId);
      saveConfig();
      renderAll();
    });
    els.tabCustom.addEventListener('click', () => {
      state.mode = 'custom';
      state.selectedBarIdx = 0;
      state.selectedChordIdx = 0;
      saveConfig();
      renderAll();
    });

    // Walking controls
    els.selectWalkingTopic.addEventListener('change', (e) => {
      state.walkingTopic = e.target.value;
      state.walkingSubIdx = 0;
      state.selectedBarIdx = 0;
      state.selectedChordIdx = 0;
      saveConfig();
      renderAll();
    });
    els.selectWalkingSub.addEventListener('change', (e) => {
      state.walkingSubIdx = Number(e.target.value);
      state.selectedBarIdx = 0;
      state.selectedChordIdx = 0;
      saveConfig();
      renderAll();
    });
    els.selectKeyWalking.addEventListener('change', (e) => {
      state.keyWalking = Number(e.target.value);
      saveConfig();
      renderAll();
    });

    // String Set sync
    const onStringSetChange = (val) => {
      state.stringSet = val;
      els.selectStringSetWalking.value = val;
      els.selectStringSetGlobal.value = val;
      saveConfig();
      renderAll();
    };
    els.selectStringSetWalking.addEventListener('change', (e) => onStringSetChange(e.target.value));
    els.selectStringSetGlobal.addEventListener('change', (e) => onStringSetChange(e.target.value));

    // Repertoire controls (separated Style + Theme list)
    els.selectRepStyleGroup.addEventListener('change', (e) => {
      selectRepStyleGroup(e.target.value);
    });
    els.searchStandard.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      populateProgressionSelect();
      renderAll();
    });
    els.btnResetStandardOrigin.addEventListener('click', () => {
      applyStandardDefaults(state.repId);
      saveConfig();
      renderAll();
    });
    els.selectProgression.addEventListener('change', (e) => {
      if (!e.target.value) return;
      state.selectedBarIdx = 0;
      state.selectedChordIdx = 0;
      applyStandardDefaults(e.target.value);
      saveConfig();
      renderAll();
    });
    els.selectLevel.addEventListener('change', (e) => {
      state.repLevel = Number(e.target.value);
      state.selectedChordIdx = 0;
      saveConfig();
      renderAll();
    });
    els.selectChordPosition.addEventListener('change', (e) => {
      state.chordPosition = e.target.value;
      state.selectedChordIdx = 0;
      saveConfig();
      renderAll();
    });
    els.selectKeyRep.addEventListener('change', (e) => {
      state.keyRep = Number(e.target.value);
      saveConfig();
      renderAll();
    });
    els.selectStyle.addEventListener('change', (e) => {
      state.style = e.target.value;
      saveConfig();
    });

    // Custom progression builder & library
    els.btnAddCustomChord.addEventListener('click', () => {
      state.customChords.push({
        root: Number(els.customRoot.value),
        quality: els.customQuality.value,
        beats: Number(els.customBeats.value)
      });
      saveConfig();
      renderAll();
    });
    if (els.customDevLevel) {
      els.customDevLevel.addEventListener('change', (e) => {
        state.customDevLevel = Number(e.target.value);
        if (state.customStrategy === 'none' && state.customDevLevel > 0) {
          state.customStrategy = 'auto';
          els.customGlobalStrategy.value = 'auto';
        }
        saveConfig();
        renderAll();
      });
    }
    els.customGlobalStrategy.addEventListener('change', (e) => {
      state.customStrategy = e.target.value;
      saveConfig();
      renderAll();
    });
    els.btnSaveCustomProg.addEventListener('click', () => {
      if (!state.customChords.length) return;
      const name = (els.customSaveName.value || '').trim() || `Mi Progresión ${state.savedCustomProgs.length + 1}`;
      state.savedCustomProgs.push({
        name,
        strategy: state.customStrategy,
        chords: state.customChords.map(c => ({ ...c }))
      });
      els.customSaveName.value = '';
      saveConfig();
      renderSavedCustomProgs();
    });
    els.btnCopyChart.addEventListener('click', copyChartToClipboard);
    els.btnClearCustom.addEventListener('click', () => {
      state.customChords = [];
      if (state.isPlaying) stopPlayback();
      saveConfig();
      renderAll();
    });
    document.querySelectorAll('.preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = CUSTOM_PRESETS[btn.dataset.preset];
        if (preset) {
          state.customChords = preset.map(c => ({ ...c }));
          state.selectedBarIdx = 0;
          state.selectedChordIdx = 0;
          saveConfig();
          renderAll();
        }
      });
    });

    // Transport, Mixer & Audio
    els.btnPlayToggle.addEventListener('click', () => {
      if (state.isPlaying) stopPlayback();
      else startPlayback();
    });
    els.bpmSlider.addEventListener('input', (e) => {
      state.bpm = Number(e.target.value);
      els.bpmValue.textContent = String(state.bpm);
      saveConfig();
    });
    els.toggleGuitar.addEventListener('click', () => {
      state.tracks.guitar = !state.tracks.guitar;
      syncControlsFromState();
      saveConfig();
    });
    if (els.toggleMelody) {
      els.toggleMelody.addEventListener('click', () => {
        state.tracks.melody = !state.tracks.melody;
        invalidateMelodyPlanCache();
        syncControlsFromState();
        saveConfig();
      });
    }
    if (els.selectMelodyMode) {
      els.selectMelodyMode.addEventListener('change', () => {
        state.melodyMode = els.selectMelodyMode.value === 'phrasing' ? 'phrasing' : 'guide_tones';
        invalidateMelodyPlanCache();
        syncControlsFromState();
        saveConfig();
        renderLeadSheet();
      });
    }
    if (els.selectGuideStartNote) {
      els.selectGuideStartNote.addEventListener('change', () => {
        const v = els.selectGuideStartNote.value;
        state.guideStartNote = ['3', '7', '5', '9', 'R'].includes(v) ? v : '3';
        invalidateMelodyPlanCache();
        syncControlsFromState();
        saveConfig();
        renderLeadSheet();
      });
    }
    const toggleLeadSheet = () => {
      state.showLeadSheet = !state.showLeadSheet;
      if (!state.showLeadSheet) {
        state.leadSheetFocusOnly = false;
        if (els.barsGrid) els.barsGrid.classList.remove('hidden');
      }
      syncControlsFromState();
      saveConfig();
      renderLeadSheet();
    };
    if (els.btnLeadSheetMode) els.btnLeadSheetMode.addEventListener('click', toggleLeadSheet);
    if (els.btnToggleLeadSheetRibbon) els.btnToggleLeadSheetRibbon.addEventListener('click', toggleLeadSheet);
    let lsResizeTimer = null;
    window.addEventListener('resize', () => {
      if (!state.showLeadSheet) return;
      if (lsResizeTimer) clearTimeout(lsResizeTimer);
      lsResizeTimer = setTimeout(() => renderLeadSheet(), 180);
    });
    if (els.btnListenHarmony) {
      els.btnListenHarmony.addEventListener('click', () => {
        state.tracks.guitar = true;
        state.tracks.melody = false;
        syncControlsFromState();
        saveConfig();
      });
    }
    if (els.btnListenMelody) {
      els.btnListenMelody.addEventListener('click', () => {
        state.tracks.guitar = false;
        state.tracks.melody = true;
        syncControlsFromState();
        saveConfig();
      });
    }
    if (els.btnListenBoth) {
      els.btnListenBoth.addEventListener('click', () => {
        state.tracks.guitar = true;
        state.tracks.melody = true;
        syncControlsFromState();
        saveConfig();
      });
    }
    if (els.btnLoadMelodyMidi && els.inputLoadMelodyMidi) {
      els.btnLoadMelodyMidi.addEventListener('click', () => els.inputLoadMelodyMidi.click());
      els.inputLoadMelodyMidi.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        handleLeadSheetFileUpload(file);
        e.target.value = '';
      });
    }
    if (els.btnClearMelodyMidi) {
      els.btnClearMelodyMidi.addEventListener('click', () => {
        state.customMelodyNotes = null;
        state.customMelodyName = '';
        invalidateMelodyPlanCache();
        syncControlsFromState();
        renderLeadSheet();
      });
    }
    els.toggleBass.addEventListener('click', () => {
      state.tracks.bass = !state.tracks.bass;
      syncControlsFromState();
      saveConfig();
    });
    els.toggleDrums.addEventListener('click', () => {
      state.tracks.drums = !state.tracks.drums;
      syncControlsFromState();
      saveConfig();
    });
    els.btnPlayAlong.addEventListener('click', () => {
      const currentlyPlayAlong = !state.tracks.guitar && state.tracks.bass && state.tracks.drums;
      if (currentlyPlayAlong) {
        state.tracks.guitar = true;
      } else {
        state.tracks.guitar = false;
        state.tracks.bass = true;
        state.tracks.drums = true;
      }
      syncControlsFromState();
      saveConfig();
    });
    els.btnMixerToggle.addEventListener('click', () => {
      els.mixerPanel.classList.toggle('hidden');
    });
    els.volGuitar.addEventListener('input', (e) => { state.volumes.guitar = Number(e.target.value) / 100; saveConfig(); });
    if (els.volMelody) els.volMelody.addEventListener('input', (e) => { state.volumes.melody = Number(e.target.value) / 100; saveConfig(); });
    els.volBass.addEventListener('input', (e) => { state.volumes.bass = Number(e.target.value) / 100; saveConfig(); });
    els.volDrums.addEventListener('input', (e) => { state.volumes.drums = Number(e.target.value) / 100; saveConfig(); });
    els.toneSlider.addEventListener('input', (e) => { state.guitarTone = Number(e.target.value); saveConfig(); });
    els.selectSwingFeel.addEventListener('change', (e) => { state.swingFeel = Number(e.target.value); saveConfig(); });
    els.chkCountIn.addEventListener('change', (e) => { state.countIn = e.target.checked; saveConfig(); });
    if (els.selectInstrument) {
      els.selectInstrument.addEventListener('change', (e) => {
        state.instrument = e.target.value === 'requinto' ? 'requinto' : 'guitar';
        applyInstrumentTuning(state.instrument);
        syncControlsFromState();
        saveConfig();
        renderAll();
      });
    }
    if (els.btnRequintoStaffMode) {
      els.btnRequintoStaffMode.addEventListener('click', () => {
        state.requintoStaffMode = (state.requintoStaffMode === 'transposed') ? 'concert' : 'transposed';
        syncControlsFromState();
        saveConfig();
        renderBarsGrid();
        renderInspector();
      });
    }
    if (els.selectCardVisualMode) {
      els.selectCardVisualMode.addEventListener('change', (e) => {
        state.cardVisualMode = e.target.value;
        saveConfig();
        renderBarsGrid();
      });
    }
    if (els.selectDiagramLabelMode) {
      els.selectDiagramLabelMode.addEventListener('change', (e) => {
        state.diagramLabelMode = e.target.value;
        syncControlsFromState();
        saveConfig();
        renderBarsGrid();
        renderInspector();
      });
    }
    if (els.btnAtrilMode) {
      els.btnAtrilMode.addEventListener('click', () => {
        state.atrilMode = !state.atrilMode;
        syncControlsFromState();
        saveConfig();
        renderInspector();
      });
    }
    if (els.btnShareProg) {
      els.btnShareProg.addEventListener('click', shareProgressionUrl);
    }
    if (els.btnCancelEval) {
      els.btnCancelEval.addEventListener('click', cancelModuleEvaluation);
    }
    if (els.btnGuidedCompleteStep) {
      els.btnGuidedCompleteStep.addEventListener('click', advanceGuidedStudyStep);
    }
    if (els.btnGuidedEval) {
      els.btnGuidedEval.addEventListener('click', () => {
        if (state.activeGuidedModId) startModuleEvaluation(state.activeGuidedModId);
      });
    }
    if (els.btnGuidedClose) {
      els.btnGuidedClose.addEventListener('click', () => {
        state.activeGuidedModId = null;
        renderGuidedStudyBanner();
      });
    }

    // MIDI & JSON Backup
    els.btnExportMidi.addEventListener('click', exportMidiFile);
    els.btnExportJson.addEventListener('click', exportJsonBackup);
    els.btnImportJson.addEventListener('click', () => els.inputImportJson.click());
    els.inputImportJson.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        importJsonBackup(e.target.files[0]);
        e.target.value = '';
      }
    });

    // Bulk bar development ON/OFF
    els.btnAllBarsDevOn.addEventListener('click', () => setAllBarsDev(true));
    els.btnAllBarsDevOff.addEventListener('click', () => setAllBarsDev(false));

    // Audio A/B
    els.btnAudioOriginal.addEventListener('click', () => {
      state.audioVersion = 'original';
      state.selectedChordIdx = 0;
      updateAudioABButtons();
      saveConfig();
      renderBarsGrid();
      renderInspector();
    });
    els.btnAudioDeveloped.addEventListener('click', () => {
      state.audioVersion = 'developed';
      state.selectedChordIdx = 0;
      updateAudioABButtons();
      saveConfig();
      renderBarsGrid();
      renderInspector();
    });

    // Chord Symbol Zoom (Mobile & Desktop)
    els.btnZoomOut.addEventListener('click', () => {
      state.chordZoom = Math.max(0.85, Math.round((state.chordZoom - 0.1) * 100) / 100);
      applyChordZoom();
      saveConfig();
    });
    els.btnZoomIn.addEventListener('click', () => {
      state.chordZoom = Math.min(1.65, Math.round((state.chordZoom + 0.1) * 100) / 100);
      applyChordZoom();
      saveConfig();
    });

    // Practice toolbar: Circle of 4ths, Auto-Tempo, Loop
    els.btnCircle4ths.addEventListener('click', () => {
      state.circle4ths = !state.circle4ths;
      els.circle4thsLabel.textContent = state.circle4ths ? 'Círculo 4ªs: On' : 'Círculo 4ªs: Off';
      syncControlsFromState();
      saveConfig();
    });
    els.btnAutoTempo.addEventListener('click', () => {
      state.autoTempo = !state.autoTempo;
      els.autoTempoLabel.textContent = state.autoTempo ? '+5 BPM: On' : '+5 BPM: Off';
      syncControlsFromState();
      saveConfig();
    });
    els.btnLoopToggle.addEventListener('click', () => {
      state.loopEnabled = !state.loopEnabled;
      els.loopLabel.textContent = state.loopEnabled ? 'Bucle: On' : 'Bucle: Off';
      syncControlsFromState();
      saveConfig();
      renderBarsGrid();
    });
    els.loopStartSelect.addEventListener('change', (e) => {
      state.loopStart = Number(e.target.value);
      if (state.loopEnd < state.loopStart) {
        state.loopEnd = state.loopStart;
        els.loopEndSelect.value = String(state.loopEnd);
      }
      saveConfig();
      renderBarsGrid();
    });
    els.loopEndSelect.addEventListener('change', (e) => {
      state.loopEnd = Number(e.target.value);
      if (state.loopStart > state.loopEnd) {
        state.loopStart = state.loopEnd;
        els.loopStartSelect.value = String(state.loopStart);
      }
      saveConfig();
      renderBarsGrid();
    });

    // Fretboard actions
    els.btnAuditionChord.addEventListener('click', () => {
      const chord = state.activeModel?.devBars[state.selectedBarIdx]?.[state.selectedChordIdx];
      if (chord) auditionChord(chord);
    });
    els.btnArpeggiateChord.addEventListener('click', () => {
      const chord = state.activeModel?.devBars[state.selectedBarIdx]?.[state.selectedChordIdx];
      if (chord) arpeggiateChord(chord);
    });
    els.btnToggleScaleOverlay.addEventListener('click', () => {
      state.showScaleOverlay = !state.showScaleOverlay;
      syncControlsFromState();
      saveConfig();
      renderInspector();
    });
    els.btnToggleWalkingLine.addEventListener('click', () => {
      state.showWalkingLine = !state.showWalkingLine;
      syncControlsFromState();
      saveConfig();
      renderInspector();
    });
    els.btnToggleLeftHanded.addEventListener('click', () => {
      state.leftHanded = !state.leftHanded;
      syncControlsFromState();
      saveConfig();
      renderInspector();
    });
    els.btnToggleNoteNames.addEventListener('click', () => {
      const order = ['fingers', 'notes', 'intervals'];
      const nextIdx = (order.indexOf(state.diagramLabelMode || 'fingers') + 1) % order.length;
      state.diagramLabelMode = order[nextIdx];
      syncControlsFromState();
      saveConfig();
      renderBarsGrid();
      renderInspector();
    });

    // Ear Training Quiz modal
    els.btnOpenEarQuiz.addEventListener('click', openEarQuiz);
    els.btnEarQuizClose.addEventListener('click', closeEarQuiz);
    if (els.earQuizModeSelect) {
      els.earQuizModeSelect.addEventListener('change', () => {
        stopEarQuizAudio();
        nextEarQuizQuestion();
      });
    }
    els.earQuizModal.addEventListener('click', (e) => {
      if (e.target === els.earQuizModal) closeEarQuiz();
    });
    els.btnEarQuizPlay.addEventListener('click', playEarQuizAudio);
    els.btnEarQuizNext.addEventListener('click', nextEarQuizQuestion);

    // Startup Welcome User Profile modal
    if (els.welcomeProfileSelect) {
      els.welcomeProfileSelect.addEventListener('change', () => {
        if (els.btnWelcomeDeleteProfile) {
          els.btnWelcomeDeleteProfile.disabled = !els.welcomeProfileSelect.value;
        }
        if (els.welcomeProfileError) els.welcomeProfileError.classList.add('hidden');
      });
    }
    if (els.btnWelcomeDeleteProfile) {
      els.btnWelcomeDeleteProfile.addEventListener('click', () => {
        const id = els.welcomeProfileSelect.value;
        if (!id) return;
        const store = loadProfilesStore();
        const prof = store[id];
        if (!prof) return;
        if (!window.confirm(`¿Eliminar el perfil "${prof.name}" y su progreso guardado?`)) return;
        delete store[id];
        saveProfilesStore(store);
        if (state.activeProfileId === id) state.activeProfileId = null;
        populateWelcomeProfileSelect();
      });
    }
    if (els.btnWelcomeStartSession) {
      els.btnWelcomeStartSession.addEventListener('click', () => {
        const newName = (els.welcomeNewProfileName ? els.welcomeNewProfileName.value : '').trim();
        const selectedId = els.welcomeProfileSelect ? els.welcomeProfileSelect.value : '';
        if (newName) {
          createAndActivateProfile(newName);
        } else if (selectedId) {
          activateProfileById(selectedId);
        } else if (els.welcomeProfileError) {
          els.welcomeProfileError.textContent = 'Selecciona un perfil guardado, escribe un nombre nuevo o entra como Invitado.';
          els.welcomeProfileError.classList.remove('hidden');
        }
      });
    }
    if (els.welcomeNewProfileName) {
      els.welcomeNewProfileName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          els.btnWelcomeStartSession.click();
        }
      });
    }
    if (els.btnWelcomeGuest) {
      els.btnWelcomeGuest.addEventListener('click', enterAsGuest);
    }
    if (els.btnPromptStartTutorial) {
      els.btnPromptStartTutorial.addEventListener('click', () => {
        closeTutorialPromptModal();
        openTutorial(0);
      });
    }
    if (els.btnPromptSkipTutorial) {
      els.btnPromptSkipTutorial.addEventListener('click', () => {
        if (state.userProfile) {
          state.userProfile.tutorialSeen = true;
          saveConfig();
        }
        closeTutorialPromptModal();
        setTimeout(() => openStudyModeChoiceModal(), 160);
      });
    }
    if (els.btnChoiceFollowPlan) {
      els.btnChoiceFollowPlan.addEventListener('click', () => {
        closeStudyModeChoiceModal();
        startGuidedStudyStep();
      });
    }
    if (els.btnChoiceFreeMode) {
      els.btnChoiceFreeMode.addEventListener('click', () => {
        state.activeGuidedModId = null;
        renderGuidedStudyBanner();
        closeStudyModeChoiceModal();
      });
    }
    if (els.btnHeaderSwitchUser) {
      els.btnHeaderSwitchUser.addEventListener('click', switchUserSession);
    }
    if (els.btnHeaderLogout) {
      els.btnHeaderLogout.addEventListener('click', logoutCurrentUser);
    }
    if (els.btnSwitchUserProfile) {
      els.btnSwitchUserProfile.addEventListener('click', switchUserSession);
    }
    if (els.btnLogoutUser) {
      els.btnLogoutUser.addEventListener('click', logoutCurrentUser);
    }

    // Lesson Complete & Self-Evaluation modal
    if (els.btnStartSelfEval) els.btnStartSelfEval.addEventListener('click', showSelfEvalStep);
    if (els.btnSkipSelfEval) els.btnSkipSelfEval.addEventListener('click', () => {
      markCurrentLessonDoneOnly();
      showPostEvalStep('✓ Lección marcada como completada (sin autoevaluación)');
    });
    if (els.btnCancelSelfEval) els.btnCancelSelfEval.addEventListener('click', () => {
      if (els.lessonCompleteStep1 && els.lessonCompleteStep2) {
        els.lessonCompleteStep2.classList.add('hidden');
        els.lessonCompleteStep1.classList.remove('hidden');
      }
    });
    if (els.btnSubmitSelfEval) els.btnSubmitSelfEval.addEventListener('click', submitSelfEvaluation);
    document.querySelectorAll('.eval-kind-btn').forEach(btn => {
      btn.addEventListener('click', () => setEvalKind(btn.dataset.evalKind));
    });
    if (els.btnPostEvalNextLesson) els.btnPostEvalNextLesson.addEventListener('click', goToNextLessonAfterEval);
    if (els.btnPostEvalRepeatLesson) els.btnPostEvalRepeatLesson.addEventListener('click', () => {
      closeLessonCompleteModal();
      const targetModId = selfEvalDraft.modId || state.activeGuidedModId;
      const targetStepIdx = Number.isInteger(selfEvalDraft.stepIdx) ? selfEvalDraft.stepIdx : 0;
      startGuidedStudyStep(targetModId, targetStepIdx);
    });
    if (els.btnPostEvalFreeMode) els.btnPostEvalFreeMode.addEventListener('click', () => {
      closeLessonCompleteModal();
      state.activeGuidedModId = null;
      state.activeGuidedStepIdx = -1;
      renderGuidedStudyBanner();
    });
    if (els.btnPostEvalLogout) els.btnPostEvalLogout.addEventListener('click', () => {
      closeLessonCompleteModal();
      logoutCurrentUser();
    });
    if (els.lessonCompleteModal) {
      els.lessonCompleteModal.addEventListener('click', (e) => {
        if (e.target === els.lessonCompleteModal) closeLessonCompleteModal();
      });
    }

    // User Profile & Evaluative Study Plan modal
    els.btnOpenStudyPlan.addEventListener('click', () => openStudyPlanModal('plan'));
    els.btnStudyPlanClose.addEventListener('click', closeStudyPlanModal);
    els.studyPlanModal.addEventListener('click', (e) => {
      if (e.target === els.studyPlanModal) closeStudyPlanModal();
    });
    els.tabModalPlan.addEventListener('click', () => switchStudyModalTab('plan'));
    els.tabModalProfile.addEventListener('click', () => switchStudyModalTab('profile'));
    els.btnSaveUserProfile.addEventListener('click', () => {
      const cleanName = (els.userProfileName.value || '').trim();
      state.userProfile.name = cleanName;
      state.userProfile.level = els.userProfileLevel.value;
      state.userProfile.goalMin = Math.max(10, Math.min(240, Number(els.userProfileGoalMin.value) || 30));
      state.userProfile.focus = els.userProfileInstrument.value;
      if (cleanName && cleanName.toLowerCase() !== 'invitado' && !state.activeProfileId) {
        state.activeProfileId = 'prof_' + Date.now();
      }
      syncControlsFromState();
      saveConfig();
      renderStudyPlanModal();
      els.userProfileSavedMsg.classList.remove('hidden');
      setTimeout(() => els.userProfileSavedMsg.classList.add('hidden'), 1800);
    });
    els.btnLogPracticeSession.addEventListener('click', () => {
      recordPracticeActivity(state.userProfile.goalMin || 15);
      renderStudyPlanModal();
    });
    els.btnModalExportJson.addEventListener('click', exportJsonBackup);
    els.btnModalImportJson.addEventListener('click', () => els.inputImportJson.click());
    if (els.btnResetStudyProgress) els.btnResetStudyProgress.addEventListener('click', resetCurrentStudyProgress);
    if (els.btnDeleteCurrentProfile) els.btnDeleteCurrentProfile.addEventListener('click', deleteCurrentStudentProfile);

    // Tutorial modal
    els.btnOpenTutorial.addEventListener('click', () => openTutorial(0));
    els.btnTutorialClose.addEventListener('click', closeTutorial);
    els.tutorialModal.addEventListener('click', (e) => {
      if (e.target === els.tutorialModal) closeTutorial();
    });
    els.btnTutorialPrev.addEventListener('click', () => {
      if (tutorialStepIdx > 0) {
        tutorialStepIdx--;
        renderTutorialStep();
      }
    });
    els.btnTutorialNext.addEventListener('click', () => {
      if (tutorialStepIdx < TUTORIAL_STEPS.length - 1) {
        tutorialStepIdx++;
        renderTutorialStep();
      } else {
        closeTutorial();
      }
    });
    els.btnTutorialTry.addEventListener('click', () => {
      const step = TUTORIAL_STEPS[tutorialStepIdx];
      if (step && step.onTry) step.onTry();
    });

    // Theme, Practice Mode & Print
    els.btnThemeToggle.addEventListener('click', () => {
      applyTheme(!document.documentElement.classList.contains('dark'), true);
    });
    els.btnPracticeMode.addEventListener('click', () => {
      state.practiceMode = !state.practiceMode;
      document.body.classList.toggle('practice-mode', state.practiceMode);
      els.practiceText.textContent = state.practiceMode ? 'Salir' : 'Práctica';
      saveConfig();
    });
    els.btnPrintPdf.addEventListener('click', buildAndPrintSheet);

    if (els.btnToggleVoiceArrows) {
      els.btnToggleVoiceArrows.addEventListener('click', () => {
        state.showVoiceArrows = !state.showVoiceArrows;
        syncControlsFromState();
        saveConfig();
        renderInspector();
      });
    }
    if (els.btnChordMelody) {
      els.btnChordMelody.addEventListener('click', () => {
        state.chordMelodyMode = !state.chordMelodyMode;
        if (state.chordMelodyMode && !state.tracks.melody) state.tracks.melody = true;
        ALGO_VOICING_CACHE.clear();
        syncControlsFromState();
        saveConfig();
        renderAll();
      });
    }
    if (els.selectCompingMode) {
      els.selectCompingMode.addEventListener('change', (e) => {
        state.compingMode = e.target.value === 'block' ? 'block' : 'comping';
        saveConfig();
      });
    }
    if (els.btnRecordPractice) {
      els.btnRecordPractice.addEventListener('click', togglePracticeRecording);
    }
    if (els.btnRecClear) {
      els.btnRecClear.addEventListener('click', clearPracticeRecording);
    }
    if (els.btnPracticeWeakestKey) {
      els.btnPracticeWeakestKey.addEventListener('click', practiceWeakestKey);
    }
    // Mobile minimalist collapsible drawers (Header Menú & Practice Herramientas)
    const setMobileTab = (tabName) => {
      const valid = ['home', 'fretboard', 'harmony', 'more'].includes(tabName) ? tabName : 'home';
      document.body.dataset.mobileTab = valid;
      const nav = $('mobileBottomNav');
      if (nav) {
        nav.querySelectorAll('[data-nav-tab]').forEach(btn => {
          const isAct = btn.dataset.navTab === valid;
          btn.classList.toggle('mobile-nav-active', isAct);
          btn.classList.toggle('text-amber-600', isAct);
          btn.classList.toggle('dark:text-amber-400', isAct);
          btn.classList.toggle('text-slate-500', !isAct);
          btn.classList.toggle('dark:text-slate-400', !isAct);
          btn.setAttribute('aria-current', isAct ? 'page' : 'false');
          const pill = btn.querySelector('.mobile-nav-pill');
          if (pill) {
            pill.classList.toggle('bg-amber-100', isAct);
            pill.classList.toggle('dark:bg-amber-500/20', isAct);
          }
          const lbl = btn.querySelector('span:last-child');
          if (lbl) {
            lbl.classList.toggle('font-extrabold', isAct);
            lbl.classList.toggle('font-bold', !isAct);
          }
        });
      }
      if (valid === 'fretboard' || valid === 'harmony') renderInspector();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const mobileBottomNav = $('mobileBottomNav');
    if (mobileBottomNav) {
      mobileBottomNav.addEventListener('click', (e) => {
        const tabBtn = e.target.closest('[data-nav-tab]');
        if (tabBtn) {
          e.preventDefault();
          setMobileTab(tabBtn.dataset.navTab);
        }
      });
    }
    const mobileMoreSection = $('mobileMoreSection');
    if (mobileMoreSection) {
      mobileMoreSection.addEventListener('click', (e) => {
        const actBtn = e.target.closest('[data-more-trigger]');
        if (!actBtn) return;
        const target = $(actBtn.dataset.moreTrigger);
        if (target) target.click();
        if (actBtn.dataset.moreScrollTop) {
          setMobileTab('home');
        }
      });
    }

    const btnMobHeader = $('btnMobileHeaderTools');
    const mobHeaderDrawer = $('headerSecondaryTools');
    const mobHeaderLbl = $('mobileHeaderToolsLabel');
    if (btnMobHeader && mobHeaderDrawer) {
      btnMobHeader.addEventListener('click', () => {
        const isHidden = mobHeaderDrawer.classList.contains('hidden');
        mobHeaderDrawer.classList.toggle('hidden', !isHidden);
        mobHeaderDrawer.classList.toggle('flex', isHidden);
        btnMobHeader.setAttribute('aria-expanded', String(isHidden));
        if (mobHeaderLbl) mobHeaderLbl.textContent = isHidden ? 'Ocultar' : 'Menú';
      });
    }
    const btnMobPrac = $('btnMobilePracticeTools');
    const mobPracDrawer = $('practiceToolbarExtra');
    const mobPracLbl = $('mobilePracticeToolsLabel');
    if (btnMobPrac && mobPracDrawer) {
      btnMobPrac.addEventListener('click', () => {
        const isHidden = mobPracDrawer.classList.contains('hidden');
        mobPracDrawer.classList.toggle('hidden', !isHidden);
        mobPracDrawer.classList.toggle('flex', isHidden);
        btnMobPrac.setAttribute('aria-expanded', String(isHidden));
        if (mobPracLbl) mobPracLbl.textContent = isHidden ? 'Ocultar' : 'Herramientas';
      });
    }
    // Delegated touch-safe handlers for Plan y Evaluación (▶ Ir, ▶ Practicar, 🎯 Evaluar, checkboxes, BPM)
    if (els.studyModulesList) {
      els.studyModulesList.addEventListener('click', (e) => {
        const stepBtn = e.target.closest('.launch-step-btn');
        if (stepBtn) {
          e.preventDefault();
          e.stopPropagation();
          startGuidedStudyStep(stepBtn.dataset.launchStepMod, Number(stepBtn.dataset.launchStepIdx));
          return;
        }
        const modBtn = e.target.closest('.launch-mod-btn');
        if (modBtn) {
          e.preventDefault();
          e.stopPropagation();
          startGuidedStudyStep(modBtn.dataset.launchMod);
          return;
        }
        const evalBtn = e.target.closest('.eval-mod-btn');
        if (evalBtn) {
          e.preventDefault();
          e.stopPropagation();
          startModuleEvaluation(evalBtn.dataset.evalMod);
        }
      });
      els.studyModulesList.addEventListener('change', (e) => {
        const chk = e.target.closest('.study-check');
        if (chk) {
          const id = chk.dataset.modId;
          const idx = Number(chk.dataset.checkIdx);
          const cur = getModuleProg(id);
          cur.checks[idx] = chk.checked;
          state.studyProgress[id] = cur;
          saveConfig();
          renderStudyPlanModal();
          return;
        }
        const inp = e.target.closest('.study-bpm-input');
        if (inp) {
          const id = inp.dataset.bpmMod;
          const cur = getModuleProg(id);
          cur.bpmAchieved = Math.max(0, Math.min(260, Number(inp.value) || 0));
          state.studyProgress[id] = cur;
          saveConfig();
          renderStudyPlanModal();
        }
      });
    }
    if (els.btnLsBarEditorClose) els.btnLsBarEditorClose.addEventListener('click', closeLsBarEditor);
    if (els.btnLsBarEditorCancel) els.btnLsBarEditorCancel.addEventListener('click', closeLsBarEditor);
    if (els.btnLsBarEditorSave) els.btnLsBarEditorSave.addEventListener('click', saveLsBarEditor);
    if (els.lsBarEditorModal) {
      els.lsBarEditorModal.addEventListener('click', (e) => {
        if (e.target === els.lsBarEditorModal) closeLsBarEditor();
      });
    }

    // Keyboard & Bluetooth Pedal Shortcuts (AirTurn / PageFlip: PageDown / PageUp / Arrows)
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Escape') {
        if (!els.tutorialModal.classList.contains('hidden')) closeTutorial();
        if (!els.earQuizModal.classList.contains('hidden')) closeEarQuiz();
        if (!els.studyPlanModal.classList.contains('hidden')) closeStudyPlanModal();
        if (els.lsBarEditorModal && !els.lsBarEditorModal.classList.contains('hidden')) closeLsBarEditor();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (state.isPlaying) stopPlayback();
        else startPlayback();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        navigateChordByDelta(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        navigateChordByDelta(-1);
      } else if (e.key === 'a' || e.key === 'A') {
        state.audioVersion = 'original';
        state.selectedChordIdx = 0;
        updateAudioABButtons();
        saveConfig();
        renderBarsGrid();
        renderInspector();
      } else if (e.key === 'b' || e.key === 'B') {
        state.audioVersion = 'developed';
        state.selectedChordIdx = 0;
        updateAudioABButtons();
        saveConfig();
        renderBarsGrid();
        renderInspector();
      } else if (e.key === 'l' || e.key === 'L') {
        els.btnLoopToggle.click();
      } else if (e.key === 'm' || e.key === 'M') {
        els.toggleMelody.click();
      } else if (e.key === 'c' || e.key === 'C') {
        if (els.btnChordMelody) els.btnChordMelody.click();
      }
    });
  }

  /* =====================================================================
     11B. MIDI EXPORT (.mid), JSON BACKUP & EAR TRAINING QUIZ
  ===================================================================== */
  function writeVLQ(num) {
    let buffer = num & 0x7F;
    const out = [];
    while ((num >>= 7) > 0) {
      buffer <<= 8;
      buffer |= ((num & 0x7F) | 0x80);
    }
    while (true) {
      out.push(buffer & 0xFF);
      if (buffer & 0x80) buffer >>= 8;
      else break;
    }
    return out;
  }

  function buildMidiTrack(events) {
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const bytes = [];
    let lastTick = 0;
    events.forEach(ev => {
      const delta = Math.max(0, ev.tick - lastTick);
      lastTick = ev.tick;
      bytes.push(...writeVLQ(delta), ...ev.data);
    });
    bytes.push(0x00, 0xFF, 0x2F, 0x00); // End of Track
    const len = bytes.length;
    return [
      0x4D, 0x54, 0x72, 0x6B,
      (len >> 24) & 0xFF, (len >> 16) & 0xFF, (len >> 8) & 0xFF, len & 0xFF,
      ...bytes
    ];
  }

  function exportMidiFile() {
    const bars = getActivePlaybackBars();
    if (!bars.length) return;
    const ppq = 480;
    const mpqn = Math.round(60000000 / state.bpm);

    // Track 1: Jazz Guitar Chords (Program 26 = Electric Guitar Jazz)
    const gtrEvents = [
      { tick: 0, order: 0, data: [0xFF, 0x51, 0x03, (mpqn >> 16) & 0xFF, (mpqn >> 8) & 0xFF, mpqn & 0xFF] },
      { tick: 0, order: 1, data: [0xC0, 26] }
    ];
    // Track 2: Acoustic Walking Bass (Program 32 = Acoustic Bass)
    const bassEvents = [
      { tick: 0, order: 1, data: [0xC1, 32] }
    ];

    let curTick = 0;
    bars.forEach(bar => {
      bar.forEach(chord => {
        const durTicks = Math.round(chord.beats * ppq);
        const noteDur = Math.max(120, durTicks - 24);
        (chord.voicing.notes || []).forEach((n, idx) => {
          gtrEvents.push({ tick: curTick + idx * 8, order: 2, data: [0x90, n.midi, 84] });
          gtrEvents.push({ tick: curTick + noteDur, order: 1, data: [0x80, n.midi, 0] });
        });

        for (let b = 0; b < chord.beats; b++) {
          let bMidi = 36 + chord.bassPc;
          if (b > 0) {
            const steps = [0, 4, 7, 11];
            bMidi = 36 + mod12(chord.rootPc + steps[b % steps.length]);
          }
          const bStart = curTick + b * ppq;
          bassEvents.push({ tick: bStart, order: 2, data: [0x91, bMidi, 96] });
          bassEvents.push({ tick: bStart + ppq - 24, order: 1, data: [0x81, bMidi, 0] });
        }
        curTick += durTicks;
      });
    });

    const header = [
      0x4D, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
      0x00, 0x01, 0x00, 0x02, (ppq >> 8) & 0xFF, ppq & 0xFF
    ];
    const midiBytes = new Uint8Array([...header, ...buildMidiTrack(gtrEvents), ...buildMidiTrack(bassEvents)]);
    const blob = new Blob([midiBytes], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = (state.activeModel?.title || 'desarrollo-acordes').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    a.href = url;
    a.download = `${safeTitle}-${noteName(state.activeModel?.keyPc || 0)}.mid`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function exportJsonBackup() {
    saveConfig();
    let raw = '{}';
    try { raw = localStorage.getItem(CONFIG_STORAGE_KEY) || '{}'; } catch (_) {}
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'desarrollo-de-acordes-respaldo.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function importJsonBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(parsed));
        const savedDark = loadConfig();
        populateRepStyleControls();
        populateProgressionSelect();
        applyTheme(savedDark, false);
        syncControlsFromState();
        renderAll();
      } catch (_) {}
    };
    reader.readAsText(file);
  }

  const EAR_QUIZ_ITEMS = [
    { id: 'asc4', cat: 'sub7', label: 'Enlace a 4ª Justa Ascendente (I7 → IIIø → IIm7 → Sub7 → IV7)', bars: () => LAB_MOVEMENTS.walk_4_asc4.variants[0].bars },
    { id: 'desc4', cat: 'sub7', label: 'Enlace a 4ª Justa Descendente (IV7 → IV7/b7 → IIm7 → Sub7 → I7)', bars: () => LAB_MOVEMENTS.walk_4_desc4.variants[0].bars },
    { id: 'asc5', cat: 'sub7', label: 'Enlace a 5ª Justa Ascendente (IMaj7 → IIIm7 → IVMaj7 → #IV°7 → V7)', bars: () => LAB_MOVEMENTS.walk_4_asc5.variants[0].bars },
    { id: 'desc5', cat: 'sub7', label: 'Enlace a 5ª Justa Descendente (V7 → V7/b7 → Relativo → V7/5 → IMaj7)', bars: () => LAB_MOVEMENTS.walk_4_desc5.variants[0].bars },
    { id: 'sub7_2t', cat: 'sub7', label: 'Walking a 2 Tiempos — Anticipación Sub7 (I - VI - II - V)', bars: () => LAB_MOVEMENTS.walk_2_sub7.variants[0].bars },
    { id: 'iivi_maj', cat: 'iivi', label: 'Cadencia II - V - I Mayor con Sub7', bars: () => LAB_MOVEMENTS.iivi_lab_major.variants[3].bars.slice(0, 3) },
    { id: 'iivi_min', cat: 'iivi', label: 'Cadencia II - V - I Menor (Locrio + Mixolidio b2 b6)', bars: () => LAB_MOVEMENTS.iivi_lab_minor.variants[2].bars.slice(0, 3) },
    { id: 'mixo_b2b6', cat: 'iivi', label: 'Dominante Mixolidio b2 b6 Descendente (7alt → °7 → aug → °7)', bars: () => [CHORD_TYPE_CATALOG.dom7_phrygian.descBars[0]] },
    { id: 'mixo_s4', cat: 'iivi', label: 'Dominante Mixolidio #4 (Lidio b7) Descendente', bars: () => [CHORD_TYPE_CATALOG.dom7_overtone.descBars[0]] },
    { id: 'inv_maj_asc', cat: 'inversions', label: 'Inversiones Ascendentes Maj7 (Fund → 1ª Inv)', bars: () => [CHORD_TYPE_CATALOG.maj7_ionian.ascBars[0]] },
    { id: 'inv_dom_desc', cat: 'inversions', label: 'Inversiones Descendentes Dom7 (Fund → 3ª → Rel → 2ª Inv)', bars: () => [CHORD_TYPE_CATALOG.dom7_mixo.descBars[0]] },
    { id: 'inv_min_asc', cat: 'inversions', label: 'Inversiones Ascendentes m7 Dórico (Fund → 1ª Inv)', bars: () => [CHORD_TYPE_CATALOG.min7_dorian.ascBars[0]] }
  ];

  const earQuiz = { current: null, keyPc: 0, correct: 0, total: 0, answered: false, activeGain: null, mode: 'all' };

  function updateEarErrorBankBadge() {
    if (!els.earErrorBankBadge) return;
    const bank = state.earErrorBank || {};
    const totalErr = Object.values(bank).reduce((a, b) => a + (Number(b) || 0), 0);
    els.earErrorBankBadge.textContent = `Errores: ${totalErr}`;
  }

  function stopEarQuizAudio() {
    if (earQuiz.activeGain) {
      try {
        earQuiz.activeGain.gain.cancelScheduledValues(0);
        earQuiz.activeGain.gain.setValueAtTime(0, audioCtx ? audioCtx.currentTime : 0);
        earQuiz.activeGain.disconnect();
      } catch (_) {}
      earQuiz.activeGain = null;
    }
  }

  function playEarQuizAudio() {
    if (!earQuiz.current) return;
    ensureAudio();
    stopEarQuizAudio();
    const quizGain = audioCtx.createGain();
    quizGain.gain.setValueAtTime(1, audioCtx.currentTime);
    quizGain.connect(masterGain);
    earQuiz.activeGain = quizGain;

    const rawBars = earQuiz.current.bars();
    const resolved = resolveBars(rawBars, earQuiz.keyPc, false);
    let t = audioCtx.currentTime + 0.05;
    const stepDur = 0.58;
    resolved.forEach(bar => {
      bar.forEach(ch => {
        playGuitarVoicing(ch.voicing, t, stepDur * ch.beats * 0.9, 0.18 * state.volumes.guitar, quizGain);
        playBassNote(36 + ch.bassPc, t, stepDur * ch.beats * 0.85, 0.34 * state.volumes.bass, quizGain);
        t += stepDur * Math.min(2, ch.beats);
      });
    });
  }

  function nextEarQuizQuestion() {
    earQuiz.answered = false;
    earQuiz.keyPc = Math.floor(Math.random() * 12);
    earQuiz.mode = els.earQuizModeSelect ? els.earQuizModeSelect.value : 'all';
    updateEarErrorBankBadge();

    let pool = EAR_QUIZ_ITEMS;
    if (earQuiz.mode === 'errors') {
      const errIds = Object.keys(state.earErrorBank || {}).filter(k => (state.earErrorBank[k] || 0) > 0);
      const errPool = EAR_QUIZ_ITEMS.filter(it => errIds.includes(it.id));
      pool = errPool.length ? errPool : EAR_QUIZ_ITEMS;
    } else if (earQuiz.mode !== 'all') {
      const catPool = EAR_QUIZ_ITEMS.filter(it => it.cat === earQuiz.mode);
      if (catPool.length) pool = catPool;
    }

    const picked = pool[Math.floor(Math.random() * pool.length)];
    earQuiz.current = picked;
    const distractors = EAR_QUIZ_ITEMS.filter(it => it.id !== picked.id).sort(() => Math.random() - 0.5).slice(0, 3);
    const choices = [picked, ...distractors].sort(() => Math.random() - 0.5);

    els.earQuizKeyBadge.textContent = `Tono: ${noteName(earQuiz.keyPc)}`;
    els.earQuizFeedback.classList.add('hidden');
    els.earQuizOptions.innerHTML = choices.map(item =>
      `<button type="button" data-quiz-id="${item.id}" class="quiz-opt-btn w-full text-left px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-amber-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200 transition">${item.label}</button>`
    ).join('');

    els.earQuizOptions.querySelectorAll('.quiz-opt-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (earQuiz.answered) return;
        earQuiz.answered = true;
        earQuiz.total++;
        const isRight = btn.dataset.quizId === earQuiz.current.id;
        if (!state.earErrorBank || typeof state.earErrorBank !== 'object') state.earErrorBank = {};
        if (isRight) {
          earQuiz.correct++;
          if (state.earErrorBank[earQuiz.current.id]) {
            state.earErrorBank[earQuiz.current.id] = Math.max(0, state.earErrorBank[earQuiz.current.id] - 1);
            if (state.earErrorBank[earQuiz.current.id] === 0) delete state.earErrorBank[earQuiz.current.id];
          }
          if (earQuiz.correct > (state.userProfile.earBestCorrect || 0)) {
            state.userProfile.earBestCorrect = earQuiz.correct;
          }
        } else {
          state.earErrorBank[earQuiz.current.id] = (state.earErrorBank[earQuiz.current.id] || 0) + 1;
        }
        updateEarErrorBankBadge();
        saveConfig();
        els.earQuizScore.textContent = `Aciertos: ${earQuiz.correct} / ${earQuiz.total}`;
        els.earQuizFeedback.classList.remove('hidden');
        els.earQuizFeedback.className = `rounded-xl p-3 text-xs font-semibold ${isRight ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-200' : 'bg-rose-100 dark:bg-rose-500/20 text-rose-900 dark:text-rose-200'}`;
        els.earQuizFeedback.textContent = isRight
          ? `✓ ¡Correcto! Era: ${earQuiz.current.label}`
          : `✗ Guardado en tu Banco de Errores. Era: ${earQuiz.current.label}`;
      });
    });

    playEarQuizAudio();
  }

  function openEarQuiz() {
    els.earQuizModal.classList.remove('hidden');
    nextEarQuizQuestion();
  }

  function closeEarQuiz() {
    stopEarQuizAudio();
    els.earQuizModal.classList.add('hidden');
  }

  /* =====================================================================
     11C. USER PROFILE, STUDY ROUTINE & EVALUATIVE PLAN (18 MODULES · ALL VOICINGS & VARIANTS)
  ===================================================================== */
  const VOICING_LABEL_MAP = {
    'auto':     'Auto (Drop 2/3 Más Cercano)',
    '6432':     'Drop 3 — Bajo 6ª (6-4-3-2)',
    'drop3_5':  'Drop 3 — Bajo 5ª (5-3-2-1)',
    'drop2_6':  'Drop 2 — Bajo 6ª (6-5-4-3)',
    '5432':     'Drop 2 — Bajo 5ª (5-4-3-2)',
    '4321':     'Drop 2 — Bajo 4ª (4-3-2-1)',
    'drop24_6': 'Drop 2 & 4 — Bajo 6ª',
    'drop24_5': 'Drop 2 & 4 — Bajo 5ª',
    'drop23_6': 'Drop 2 & 3 — Bajo 6ª',
    'drop23_5': 'Drop 2 & 3 — Bajo 5ª',
    'dd23_6':   'Doble Drop 2 & 3 — Bajo 6ª',
    'shell':    'Shell Voicing — Auto (6ª / 5ª)',
    'shell_6':  'Shell Voicing — Bajo 6ª (6-4-3)',
    'shell_5':  'Shell Voicing — Bajo 5ª (5-4-3 / 5-3-2)',
    'rl_t1':    'Rootless Tipo 1 (3-5-7 · Cdas 4-3-2)',
    'rl_t2':    'Rootless Tipo 2 (3/7 + Ext. 2ª)',
    'rl_t3':    'Rootless Tipo 3 (3-5-7 + Ext. 1ª)',
    'rl_t4':    'Rootless Tipo 4 (3/7 + Doble Ext.)'
  };

  function launchWalkLesson(topic, subIdx, keyPc = 5, bpm = 72, circle4ths = false, stringSet = 'auto') {
    state.mode = 'walking';
    state.repFocusScope = null;
    state.repFocusLabel = '';
    state.walkingTopic = topic;
    state.walkingSubIdx = subIdx;
    state.keyWalking = keyPc;
    // Moderate pedagogical practice tempo for clean mechanization first (user can accelerate with +5 BPM or slider)
    state.bpm = Math.max(58, Math.round(bpm * 0.78));
    state.circle4ths = circle4ths;
    state.stringSet = stringSet || 'auto';
    state.selectedBarIdx = 0;
    state.selectedChordIdx = 0;
  }

  function launchRepLesson(styleGroup, repId, level = 4, stringSet = 'auto', focusScope = null, focusLabel = '') {
    state.mode = 'repertoire';
    state.repStyleGroup = styleGroup;
    state.repId = repId;
    state.repLevel = level;
    state.repFocusScope = focusScope;
    state.repFocusLabel = focusLabel || '';
    state.chordPosition = 'auto';
    state.stringSet = stringSet || 'auto';
    state.audioVersion = 'developed';
    applyStandardDefaults(repId);
    // Start standards at a comfortable mechanization speed (78% of original, min 56 BPM)
    state.bpm = Math.max(56, Math.round(state.bpm * 0.78));
    state.selectedBarIdx = 0;
    state.selectedChordIdx = 0;
  }

  const STUDY_MODULES = [
    {
      id: 'mod1_shell',
      num: 1,
      title: 'Fundamentos: Shell Voicings (Bajo 6ª, 5ª y Auto)',
      targetBpm: 96,
      goal: 'Dominar los acordes esenciales de 3 notas (1-3-7 / 1-7-3) en 6ª y 5ª cuerda conduciendo las notas guía a 96 BPM.',
      routine: '10 min: Comienza aislando 6ª cuerda, luego 5ª cuerda y finalmente combina ambas en Shell Auto.',
      criteria: [
        'Shell Bajo 6ª (6-4-3) · Turnaround Mayor (I - VI7 - IIm7 - V7)',
        'Shell Bajo 5ª (5-4-3) · Turnaround Mayor (I - VI7 - IIm7 - V7)',
        'Shell Auto (6ª / 5ª) · Turnaround Menor (Im7 - VIø - IIø - V7alt)',
        'Shell Auto (6ª / 5ª) · II–V–I Mayor Base en 12 Tonalidades (48c)',
        '🎯 Repertorio Aplicado (Exclusivo M1): Autumn Leaves — Solo Shell Voicings'
      ],
      stepLaunches: [
        () => launchWalkLesson('walk_2_sub7', 0, 5, 84, false, 'shell_6'),
        () => launchWalkLesson('walk_2_sub7', 0, 5, 84, false, 'shell_5'),
        () => launchWalkLesson('walk_2_sub7', 1, 5, 84, false, 'shell'),
        () => launchWalkLesson('iivi_lab_major', 0, 0, 88, false, 'shell'),
        () => launchRepLesson('Swing & Blues', 'autumn', 0, 'shell', 'none', 'Exclusivo M1: Shell (Original)')
      ],
      launch: () => launchWalkLesson('walk_2_sub7', 0, 5, 84, false, 'shell_6')
    },
    {
      id: 'mod2_sub7_2t',
      num: 2,
      title: 'Ritmo a 2 Tiempos y Regla Sub7 (Drop 3 y Drop 2)',
      targetBpm: 100,
      goal: 'Aplicar la anticipación Sub7 (6ª X7b5 / 5ª X7(9)) en turnaround Mayor y Menor usando Drop 3 (6ª), Drop 2 (5ª) y Auto a 100 BPM.',
      routine: '10 min: Practica cada variante en negras limpias con Play-Along y luego activa Círculo de 4ªs.',
      criteria: [
        'Var. 1 · Turnaround Mayor — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 1 · Turnaround Mayor — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 2 · Turnaround Menor — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 2 · Turnaround Menor — Auto (Drop 2/3 Más Cercano)',
        '🎯 Repertorio Aplicado (Exclusivo M2): Rhythm Changes — Solo Sub7 (2t)'
      ],
      stepLaunches: [
        () => launchWalkLesson('walk_2_sub7', 0, 5, 88, false, '6432'),
        () => launchWalkLesson('walk_2_sub7', 0, 5, 88, false, '5432'),
        () => launchWalkLesson('walk_2_sub7', 1, 5, 88, false, '6432'),
        () => launchWalkLesson('walk_2_sub7', 1, 5, 88, false, 'auto'),
        () => launchRepLesson('Swing & Blues', 'rhythm', 2, 'auto', 'sub7_2t', 'Exclusivo M2: Solo Sub7 (2t)')
      ],
      launch: () => launchWalkLesson('walk_2_sub7', 0, 5, 88, false, '6432')
    },
    {
      id: 'mod3_asc4_dom',
      num: 3,
      title: '4ª Justa Ascendente — Dominantes (Drop 3 y Drop 2 · 4 Variantes)',
      targetBpm: 112,
      goal: 'Ejecutar las 4 opciones de enlace I7 → IV7 alternando Drop 3 (6ª), Drop 2 (5ª) y Auto a 112 BPM.',
      routine: '12 min: Recorre las 4 variantes de dominante ascendente alternando Audio A/B.',
      criteria: [
        'Var. 1 · Dom7 Principal — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 2 · Dom7 Var. A (#II°7) — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 3 · Dom7 Var. B (I7/3) — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 4 · Dom7 Var. C (IIm7) — Auto (Drop 2/3)',
        '🎯 Repertorio 1 (Exclusivo M3): Blues de 12c — Solo 4ª Asc. Dom7',
        '🧩 Repertorio 2 (Combinado M2–M3): Billie\'s Bounce — Sub7 2t + 4ª Asc. Dom7'
      ],
      stepLaunches: [
        () => launchWalkLesson('walk_4_asc4', 0, 5, 96, false, '6432'),
        () => launchWalkLesson('walk_4_asc4', 1, 5, 96, false, '5432'),
        () => launchWalkLesson('walk_4_asc4', 2, 5, 96, false, '6432'),
        () => launchWalkLesson('walk_4_asc4', 3, 5, 96, false, 'auto'),
        () => launchRepLesson('Swing & Blues', 'blues', 2, '6432', 'asc4_dom', 'Exclusivo M3: Solo 4ª Asc. Dom7'),
        () => launchRepLesson('Bebop', 'billies_bounce', 2, 'auto', 'cumul_m3', 'Combinado M2–M3')
      ],
      launch: () => launchWalkLesson('walk_4_asc4', 0, 5, 96, false, '6432')
    },
    {
      id: 'mod4_asc4_maj_min',
      num: 4,
      title: '4ª Justa Ascendente — Mayor, Menor y ø (Drop 3 y Drop 2 · 3 Variantes)',
      targetBpm: 112,
      goal: 'Conectar acordes Maj7, m7 y m7(b5) a una 4ª justa superior en Drop 3 (6ª), Drop 2 (5ª) y Auto a 112 BPM.',
      routine: '10 min: Practica cada cualidad cuidando el disminuido en la sensible del destino.',
      criteria: [
        'Var. 5 · Acorde Mayor (IMaj7 → IVMaj7) — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 6 · Menor Eólico a 4ª (Im7 → IVm7) — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 7 · Semidisminuido a 4ª (IIø → V7alt) — Auto (Drop 2/3)',
        '🎯 Repertorio 1 (Exclusivo M4): All The Things You Are — Solo 4ª Asc.',
        '🧩 Repertorio 2 (Combinado M2–M4): All of Me — Sub7 2t + 4ª Asc. Completo'
      ],
      stepLaunches: [
        () => launchWalkLesson('walk_4_asc4', 4, 5, 96, false, '6432'),
        () => launchWalkLesson('walk_4_asc4', 5, 5, 96, false, '5432'),
        () => launchWalkLesson('walk_4_asc4', 6, 5, 96, false, 'auto'),
        () => launchRepLesson('Swing & Blues', 'all_the_things', 2, 'auto', 'asc4_all', 'Exclusivo M4: Solo 4ª Asc.'),
        () => launchRepLesson('Swing & Blues', 'all_of_me', 2, 'auto', 'cumul_m4', 'Combinado M2–M4')
      ],
      launch: () => launchWalkLesson('walk_4_asc4', 4, 5, 96, false, '6432')
    },
    {
      id: 'mod5_desc4',
      num: 5,
      title: '4ª Justa Descendente (Drop 3 y Drop 2 · 3 Variantes)',
      targetBpm: 112,
      goal: 'Dominar el descenso IV → I en Dominante, Mayor y Menor con Drop 3, Drop 2 y Auto a 112 BPM.',
      routine: '10 min: Practica las 3 variantes en bucle de 2 compases a 112 BPM.',
      criteria: [
        'Var. 1 · Dominante 4ª Descendente — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 2 · Mayor 4ª Descendente — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 3 · Menor 4ª Descendente — Auto (Drop 2/3)',
        '🎯 Repertorio 1 (Exclusivo M5): Satin Doll — Solo 4ª Descendente',
        '🧩 Repertorio 2 (Combinado M2–M5): Fly Me to the Moon — M2 a M5'
      ],
      stepLaunches: [
        () => launchWalkLesson('walk_4_desc4', 0, 5, 96, false, '6432'),
        () => launchWalkLesson('walk_4_desc4', 1, 5, 96, false, '5432'),
        () => launchWalkLesson('walk_4_desc4', 2, 5, 96, false, 'auto'),
        () => launchRepLesson('Swing & Blues', 'satin_doll', 2, '5432', 'desc4', 'Exclusivo M5: Solo 4ª Desc.'),
        () => launchRepLesson('Swing & Blues', 'fly_me', 2, 'auto', 'cumul_m5', 'Combinado M2–M5')
      ],
      launch: () => launchWalkLesson('walk_4_desc4', 0, 5, 96, false, '6432')
    },
    {
      id: 'mod6_asc5',
      num: 6,
      title: '5ª Justa Ascendente (Drop 3 y Drop 2 · 3 Variantes)',
      targetBpm: 116,
      goal: 'Enlazar I → V en Mayor, Dominante y Menor pasando por el #IV°7 en Drop 3, Drop 2 y Auto a 116 BPM.',
      routine: '10 min: Practica las 3 variantes ascendiendo por grado conjunto hasta el #IV°7.',
      criteria: [
        'Var. 1 · Maj7 a 5ª Ascendente — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 2 · Dom7 a 5ª Ascendente — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 3 · Menor a 5ª Ascendente — Auto (Drop 2/3)',
        '🎯 Repertorio 1 (Exclusivo M6): Take the "A" Train — Solo 5ª Ascendente',
        '🧩 Repertorio 2 (Combinado M2–M6): There Will Never Be Another You — M2 a M6'
      ],
      stepLaunches: [
        () => launchWalkLesson('walk_4_asc5', 0, 5, 100, false, '6432'),
        () => launchWalkLesson('walk_4_asc5', 1, 5, 100, false, '5432'),
        () => launchWalkLesson('walk_4_asc5', 2, 5, 100, false, 'auto'),
        () => launchRepLesson('Swing & Blues', 'take_a_train', 2, '6432', 'asc5', 'Exclusivo M6: Solo 5ª Asc.'),
        () => launchRepLesson('Swing & Blues', 'there_will_never', 2, 'auto', 'cumul_m6', 'Combinado M2–M6')
      ],
      launch: () => launchWalkLesson('walk_4_asc5', 0, 5, 100, false, '6432')
    },
    {
      id: 'mod7_desc5',
      num: 7,
      title: '5ª Justa Descendente — Cadencia V → I (Drop 3 y Drop 2 · 5 Variantes)',
      targetBpm: 116,
      goal: 'Dominar las 5 soluciones cadenciales V7 → I combinando Drop 3 (6ª), Drop 2 (5ª) y Auto a 116 BPM.',
      routine: '15 min: Practica las 5 variantes en F y Bb hasta lograr 116 BPM limpios.',
      criteria: [
        'Var. 1 · Principal (V7 → V7/b7 → Rel → V7/5) — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 2 · Var. A con Disminuidos (°7) — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 3 · Var. B con Sub7 — Auto (Drop 2/3)',
        'Var. 4 · Var. C con IMaj7/3 — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 5 · Cadencia Menor (V7alt → Im7) — Auto (Drop 2/3)',
        '🎯 Repertorio 1 (Exclusivo M7): Lady Bird — Solo Cadencia 5ª Desc. (V→I)',
        '🧩 Repertorio 2 (Combinado M2–M7): Autumn Leaves — Todos los Enlaces M2–M7'
      ],
      stepLaunches: [
        () => launchWalkLesson('walk_4_desc5', 0, 5, 100, false, '6432'),
        () => launchWalkLesson('walk_4_desc5', 1, 5, 100, false, '5432'),
        () => launchWalkLesson('walk_4_desc5', 2, 5, 100, false, 'auto'),
        () => launchWalkLesson('walk_4_desc5', 3, 5, 100, false, '6432'),
        () => launchWalkLesson('walk_4_desc5', 4, 5, 100, false, 'auto'),
        () => launchRepLesson('Bebop', 'lady_bird', 2, 'auto', 'desc5', 'Exclusivo M7: Solo 5ª Desc.'),
        () => launchRepLesson('Swing & Blues', 'autumn', 2, 'auto', 'cumul_m7', 'Combinado M2–M7')
      ],
      launch: () => launchWalkLesson('walk_4_desc5', 0, 5, 100, false, '6432')
    },
    {
      id: 'mod8_scales_8t',
      num: 8,
      title: 'Escalas Armonizadas 2 Compases / 8t (Drop 2 y Drop 3 · 4 Modos)',
      targetBpm: 112,
      goal: 'Recorrer los 8 tiempos completos de Jónica, Mixolidia, Dórica y Eólica en todos los sets Drop 2/3 a 112 BPM.',
      routine: '12 min: Activa 🎸 Escala: On y practica cada modo completo en el set de cuerdas asignado.',
      criteria: [
        'Var. 1 · Escala Jónica Armonizada — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 2 · Escala Mixolidia Armonizada — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 3 · Escala Dórica Armonizada — Drop 2 Bajo 6ª (6-5-4-3)',
        'Var. 4 · Escala Eólica Armonizada — Drop 2 Bajo 4ª (4-3-2-1)',
        '🎯 Repertorio 1 (Exclusivo M8): Four (Miles Davis) — Solo Escalas 8t (2c)',
        '🧩 Repertorio 2 (Combinado M2–M8): On Green Dolphin Street — M2 a M8'
      ],
      stepLaunches: [
        () => launchWalkLesson('walk_2bars_scale', 0, 0, 100, false, '6432'),
        () => launchWalkLesson('walk_2bars_scale', 1, 0, 100, false, '5432'),
        () => launchWalkLesson('walk_2bars_scale', 2, 0, 100, false, 'drop2_6'),
        () => launchWalkLesson('walk_2bars_scale', 3, 0, 100, false, '4321'),
        () => launchRepLesson('Bebop', 'four', 2, 'auto', 'scales_8t', 'Exclusivo M8: Solo Escalas 8t'),
        () => launchRepLesson('Swing & Blues', 'on_green_dolphin', 2, 'auto', 'cumul_m8', 'Combinado M2–M8')
      ],
      launch: () => launchWalkLesson('walk_2bars_scale', 0, 0, 100, false, '6432')
    },
    {
      id: 'mod9_drop2_sets',
      num: 9,
      title: 'Voces Drop 2 en los 3 Sets de Cuerdas (6ª, 5ª y 4ª)',
      targetBpm: 108,
      goal: 'Dominar los voicings Drop 2 en los 3 bloques de cuerdas (6-5-4-3, 5-4-3-2 y 4-3-2-1) en II–V–I Mayor y Menor.',
      routine: '15 min: Estudia cada set de cuerdas por bloques de 4 tonalidades cuidando la voz superior (melodía).',
      criteria: [
        'II–V–I Mayor · Drop 2 Bajo 6ª (Cuerdas 6-5-4-3)',
        'II–V–I Mayor · Drop 2 Bajo 5ª (Cuerdas 5-4-3-2)',
        'II–V–I Mayor · Drop 2 Bajo 4ª (Cuerdas 4-3-2-1)',
        'II–V–I Menor · Drop 2 Bajo 6ª (Cuerdas 6-5-4-3)',
        'II–V–I Menor · Drop 2 Bajo 5ª (Cuerdas 5-4-3-2)',
        'II–V–I Menor · Drop 2 Bajo 4ª (Cuerdas 4-3-2-1)',
        '🎯 Repertorio 1 (Exclusivo M9): Blue Bossa — Solo Drop 2 en II–V–I',
        '🧩 Repertorio 2 (Combinado M2–M9): Desafinado — Drop 2 + Recursos M2–M8'
      ],
      stepLaunches: [
        () => launchWalkLesson('iivi_lab_major', 1, 0, 96, false, 'drop2_6'),
        () => launchWalkLesson('iivi_lab_major', 1, 0, 96, false, '5432'),
        () => launchWalkLesson('iivi_lab_major', 1, 0, 96, false, '4321'),
        () => launchWalkLesson('iivi_lab_minor', 1, 0, 96, false, 'drop2_6'),
        () => launchWalkLesson('iivi_lab_minor', 1, 0, 96, false, '5432'),
        () => launchWalkLesson('iivi_lab_minor', 1, 0, 96, false, '4321'),
        () => launchRepLesson('Bossa Nova', 'blue_bossa', 1, '5432', 'iivi_min', 'Exclusivo M9: Drop 2 II–V–I'),
        () => launchRepLesson('Bossa Nova', 'desafinado', 2, '5432', 'cumul_m9_10', 'Combinado M2–M9 (Drop 2)')
      ],
      launch: () => launchWalkLesson('iivi_lab_major', 1, 0, 96, false, 'drop2_6')
    },
    {
      id: 'mod10_drop3_sets',
      num: 10,
      title: 'Voces Drop 3 en los 2 Sets de Cuerdas (Bajo 6ª y 5ª)',
      targetBpm: 108,
      goal: 'Dominar los voicings Drop 3 en cuerdas 6-4-3-2 y 5-3-2-1 (cuerda intermedia muteada) en II–V–I Mayor y Menor.',
      routine: '15 min: Asegúrate de mutear limpiamente la 5ª (en Drop 3 6ª) o la 4ª (en Drop 3 5ª) al pulsar los acordes.',
      criteria: [
        'II–V–I Mayor · Drop 3 Bajo 6ª (Cuerdas 6-4-3-2)',
        'II–V–I Mayor · Drop 3 Bajo 5ª (Cuerdas 5-3-2-1)',
        'II–V–I Menor · Drop 3 Bajo 6ª (Cuerdas 6-4-3-2)',
        'II–V–I Menor · Drop 3 Bajo 5ª (Cuerdas 5-3-2-1)',
        '🎯 Repertorio 1 (Exclusivo M10): Wave — Solo Drop 3 en II–V–I',
        '🧩 Repertorio 2 (Combinado M2–M10): Corcovado — Drop 3 + Recursos M2–M9'
      ],
      stepLaunches: [
        () => launchWalkLesson('iivi_lab_major', 1, 0, 96, false, '6432'),
        () => launchWalkLesson('iivi_lab_major', 1, 0, 96, false, 'drop3_5'),
        () => launchWalkLesson('iivi_lab_minor', 1, 0, 96, false, '6432'),
        () => launchWalkLesson('iivi_lab_minor', 1, 0, 96, false, 'drop3_5'),
        () => launchRepLesson('Bossa Nova', 'wave', 1, '6432', 'iivi_maj', 'Exclusivo M10: Drop 3 II–V–I'),
        () => launchRepLesson('Bossa Nova', 'corcovado', 2, '6432', 'cumul_m9_10', 'Combinado M2–M10 (Drop 3)')
      ],
      launch: () => launchWalkLesson('iivi_lab_major', 1, 0, 96, false, '6432')
    },
    {
      id: 'mod11_inv_maj_dom',
      num: 11,
      title: 'Inversiones: Mayores y Dominantes (5 Modos · Drop 3 y Drop 2)',
      targetBpm: 108,
      goal: 'Ejecutar los desarrollos Ascendentes (4c) y Descendentes (2c) de los 5 modos mayores/dominantes alternando Drop 3 y Drop 2.',
      routine: '15 min: Completa el ciclo ascendente y descendente de cada modo respetando el set de cuerdas asignado.',
      criteria: [
        'Maj7 Jónico — Ascendente (4c) · Drop 3 Bajo 6ª (6-4-3-2)',
        'Maj7 Jónico — Descendente (2c) · Drop 2 Bajo 5ª (5-4-3-2)',
        'Maj7 Lidio — Ascendente (4c) · Drop 3 Bajo 5ª (5-3-2-1)',
        'Maj7 Lidio — Descendente (2c) · Drop 2 Bajo 4ª (4-3-2-1)',
        'Dom7 Mixolidio — Ascendente (4c) · Drop 3 Bajo 6ª (6-4-3-2)',
        'Dom7 Mixolidio — Descendente (2c) · Drop 2 Bajo 5ª (5-4-3-2)',
        'Dom7 Mixolidio #4 — Ascendente (4c) · Drop 3 Bajo 5ª (5-3-2-1)',
        'Dom7 Mixolidio #4 — Descendente (2c) · Drop 2 Bajo 4ª (4-3-2-1)',
        'Dom7 Mixolidio b2 b6 (7alt) — Ascendente (4c) · Drop 3 Bajo 6ª',
        'Dom7 Mixolidio b2 b6 (7alt) — Descendente (2c) · Drop 2 Bajo 5ª',
        '🎯 Repertorio 1 (Exclusivo M11): The Girl from Ipanema — Solo Inv. Maj7/Dom7',
        '🧩 Repertorio 2 (Combinado M2–M11): Days of Wine and Roses — M2 a M11'
      ],
      stepLaunches: [
        () => launchWalkLesson('chord:maj7_ionian', 0, 0, 96, false, '6432'),
        () => launchWalkLesson('chord:maj7_ionian', 1, 0, 96, false, '5432'),
        () => launchWalkLesson('chord:maj7_lydian', 0, 0, 96, false, 'drop3_5'),
        () => launchWalkLesson('chord:maj7_lydian', 1, 0, 96, false, '4321'),
        () => launchWalkLesson('chord:dom7_mixo', 0, 0, 96, false, '6432'),
        () => launchWalkLesson('chord:dom7_mixo', 1, 0, 96, false, '5432'),
        () => launchWalkLesson('chord:dom7_overtone', 0, 0, 96, false, 'drop3_5'),
        () => launchWalkLesson('chord:dom7_overtone', 1, 0, 96, false, '4321'),
        () => launchWalkLesson('chord:dom7_phrygian', 0, 0, 96, false, '6432'),
        () => launchWalkLesson('chord:dom7_phrygian', 1, 0, 96, false, '5432'),
        () => launchRepLesson('Bossa Nova', 'ipanema', 3, 'auto', 'inv_maj_dom', 'Exclusivo M11: Solo Maj7/Dom7'),
        () => launchRepLesson('Swing & Blues', 'days_of_wine', 3, 'auto', 'cumul_m11', 'Combinado M2–M11')
      ],
      launch: () => launchWalkLesson('chord:maj7_ionian', 0, 0, 96, false, '6432')
    },
    {
      id: 'mod12_inv_min_loc',
      num: 12,
      title: 'Inversiones: Menores y ø (5 Modos · Drop 3 y Drop 2)',
      targetBpm: 108,
      goal: 'Dominar Dórico, Menor Melódico, Eólico, Menor Armónico y Locrio en desarrollo Ascendente y Descendente con Drop 3 y Drop 2.',
      routine: '15 min: Practica el movimiento pendular menor y las resoluciones Locrias a ≥108 BPM.',
      criteria: [
        'm7 Dórico — Ascendente (4c) · Drop 3 Bajo 6ª (6-4-3-2)',
        'm7 Dórico — Descendente (2c) · Drop 2 Bajo 5ª (5-4-3-2)',
        'mMaj7 Menor Melódico — Ascendente (4c) · Drop 3 Bajo 5ª (5-3-2-1)',
        'mMaj7 Menor Melódico — Descendente (2c) · Drop 2 Bajo 4ª (4-3-2-1)',
        'm7 Eólico — Ascendente (4c) · Drop 3 Bajo 6ª (6-4-3-2)',
        'm7 Eólico — Descendente (2c) · Drop 2 Bajo 5ª (5-4-3-2)',
        'mMaj7 Menor Armónico — Ascendente (4c) · Drop 3 Bajo 5ª (5-3-2-1)',
        'mMaj7 Menor Armónico — Descendente (2c) · Drop 2 Bajo 4ª (4-3-2-1)',
        'm7(b5) Locrio — Ascendente (4c) · Drop 3 Bajo 6ª (6-4-3-2)',
        'm7(b5) Locrio — Descendente (2c) · Drop 2 Bajo 5ª (5-4-3-2)',
        '🎯 Repertorio 1 (Exclusivo M12): Beautiful Love — Solo Inv. Menor y ø',
        '🧩 Repertorio 2 (Combinado M2–M12): Stella by Starlight — M2 a M12'
      ],
      stepLaunches: [
        () => launchWalkLesson('chord:min7_dorian', 0, 0, 96, false, '6432'),
        () => launchWalkLesson('chord:min7_dorian', 1, 0, 96, false, '5432'),
        () => launchWalkLesson('chord:min7_melodic', 0, 0, 96, false, 'drop3_5'),
        () => launchWalkLesson('chord:min7_melodic', 1, 0, 96, false, '4321'),
        () => launchWalkLesson('chord:min7_aeolian', 0, 0, 96, false, '6432'),
        () => launchWalkLesson('chord:min7_aeolian', 1, 0, 96, false, '5432'),
        () => launchWalkLesson('chord:min7_harmonic', 0, 0, 96, false, 'drop3_5'),
        () => launchWalkLesson('chord:min7_harmonic', 1, 0, 96, false, '4321'),
        () => launchWalkLesson('chord:m7b5_locrian', 0, 0, 96, false, '6432'),
        () => launchWalkLesson('chord:m7b5_locrian', 1, 0, 96, false, '5432'),
        () => launchRepLesson('Ballad & Menor', 'beautiful_love', 3, 'auto', 'inv_min_loc', 'Exclusivo M12: Solo Menor/ø'),
        () => launchRepLesson('Swing & Blues', 'stella', 3, 'auto', 'cumul_m12_17', 'Combinado M2–M12')
      ],
      launch: () => launchWalkLesson('chord:min7_dorian', 0, 0, 96, false, '6432')
    },
    {
      id: 'mod13_drop24',
      num: 13,
      title: 'Voces Abiertas: Drop 2 & 4 (Bajo 6ª y 5ª)',
      targetBpm: 104,
      goal: 'Dominar la sonoridad abierta y orquestal de los voicings Drop 2 & 4 con bajo en 6ª y 5ª cuerda.',
      routine: '12 min: Toca lento arpegiando cada acorde (🎵 Arpegiar) para disfrutar la separación amplia entre voces.',
      criteria: [
        'II–V–I Mayor · Drop 2 & 4 — Bajo 6ª',
        'II–V–I Mayor · Drop 2 & 4 — Bajo 5ª',
        'II–V–I Menor · Drop 2 & 4 — Bajo 6ª',
        'II–V–I Menor · Drop 2 & 4 — Bajo 5ª',
        '🎯 Repertorio 1 (Exclusivo M13): Misty — Drop 2 & 4 (Armonía Base)',
        '🧩 Repertorio 2 (Combinado M2–M13): Polka Dots & Moonbeams — Drop 2 & 4 + Desarrollo'
      ],
      stepLaunches: [
        () => launchWalkLesson('iivi_lab_major', 0, 0, 88, false, 'drop24_6'),
        () => launchWalkLesson('iivi_lab_major', 0, 0, 88, false, 'drop24_5'),
        () => launchWalkLesson('iivi_lab_minor', 0, 0, 88, false, 'drop24_6'),
        () => launchWalkLesson('iivi_lab_minor', 0, 0, 88, false, 'drop24_5'),
        () => launchRepLesson('Ballad & Menor', 'misty', 0, 'drop24_6', 'none', 'Exclusivo M13: Drop 2 & 4'),
        () => launchRepLesson('Ballad & Menor', 'polka_dots', 2, 'drop24_6', 'cumul_m12_17', 'Combinado M2–M13 (Drop 2&4)')
      ],
      launch: () => launchWalkLesson('iivi_lab_major', 0, 0, 88, false, 'drop24_6')
    },
    {
      id: 'mod14_drop23_dd23',
      num: 14,
      title: 'Voces Abiertas: Drop 2 & 3 y Doble Drop 2 & 3',
      targetBpm: 100,
      goal: 'Ejecutar voicings de gran extensión (Drop 2 & 3 en 6ª/5ª y Doble Drop 2 & 3) ideales para baladas y solo guitar.',
      routine: '12 min: Relaja la mano izquierda, revisa las digitaciones en el diagrama y estudia por bloques de 4 tonalidades.',
      criteria: [
        'II–V–I Mayor · Drop 2 & 3 — Bajo 6ª',
        'II–V–I Mayor · Drop 2 & 3 — Bajo 5ª',
        'II–V–I Menor · Drop 2 & 3 — Bajo 6ª',
        'II–V–I Mayor · Doble Drop 2 & 3 — Bajo 6ª',
        '🎯 Repertorio 1 (Exclusivo M14): Body and Soul — Drop 2 & 3 (Armonía Base)',
        '🧩 Repertorio 2 (Combinado M2–M14): Blue in Green — Drop 2 & 3 + Desarrollo'
      ],
      stepLaunches: [
        () => launchWalkLesson('iivi_lab_major', 0, 0, 84, false, 'drop23_6'),
        () => launchWalkLesson('iivi_lab_major', 0, 0, 84, false, 'drop23_5'),
        () => launchWalkLesson('iivi_lab_minor', 0, 0, 84, false, 'drop23_6'),
        () => launchWalkLesson('iivi_lab_major', 0, 0, 80, false, 'dd23_6'),
        () => launchRepLesson('Ballad & Menor', 'body_and_soul', 0, 'drop23_6', 'none', 'Exclusivo M14: Drop 2 & 3'),
        () => launchRepLesson('Ballad & Menor', 'blue_in_green', 2, 'drop23_6', 'cumul_m12_17', 'Combinado M2–M14 (Drop 2&3)')
      ],
      launch: () => launchWalkLesson('iivi_lab_major', 0, 0, 84, false, 'drop23_6')
    },
    {
      id: 'mod15_rootless',
      num: 15,
      title: 'Voicings Rootless (Sin Fundamental · Tipos 1, 2, 3 y 4)',
      targetBpm: 112,
      goal: 'Acompañar en formato trío/cuarteto sin duplicar la fundamental del bajista usando los 4 tipos de Rootless.',
      routine: '15 min: Activa Bajo + Ritmo y enfócate en escuchar cómo tus notas guía (3ª/7ª) y extensiones (9ª/13ª) encajan sobre el contrabajo.',
      criteria: [
        'Rootless Tipo 1 (3-5-7 · Cdas 4-3-2) · II–V–I Mayor',
        'Rootless Tipo 2 (3/7 + Ext. 2ª · 3 notas) · II–V–I Mayor',
        'Rootless Tipo 3 (3-5-7 + Ext. 1ª · 4 notas) · II–V–I Mayor',
        'Rootless Tipo 4 (3/7 + Doble Ext. 2ª y 1ª) · II–V–I Menor',
        '🎯 Repertorio 1 (Exclusivo M15): Black Orpheus — Rootless Tipo 3 (Base)',
        '🧩 Repertorio 2 (Combinado M2–M15): Solar (Miles Davis) — Rootless + Desarrollo'
      ],
      stepLaunches: [
        () => launchWalkLesson('iivi_lab_major', 0, 0, 96, false, 'rl_t1'),
        () => launchWalkLesson('iivi_lab_major', 0, 0, 96, false, 'rl_t2'),
        () => launchWalkLesson('iivi_lab_major', 0, 0, 96, false, 'rl_t3'),
        () => launchWalkLesson('iivi_lab_minor', 0, 0, 96, false, 'rl_t4'),
        () => launchRepLesson('Bossa Nova', 'black_orpheus', 0, 'rl_t3', 'none', 'Exclusivo M15: Rootless Tipo 3'),
        () => launchRepLesson('Swing & Blues', 'solar', 2, 'rl_t3', 'cumul_m12_17', 'Combinado M2–M15 (Rootless)')
      ],
      launch: () => launchWalkLesson('iivi_lab_major', 0, 0, 96, false, 'rl_t1')
    },
    {
      id: 'mod16_iivi_maj',
      num: 16,
      title: 'II–V–I Mayor en Círculo de 4ªs (Todas las 10 Variantes)',
      targetBpm: 120,
      goal: 'Recorrer las 10 variantes desarrolladas de II–V–I Mayor en las 12 tonalidades (48 compases) a 120 BPM.',
      routine: '15 min: Practica cada variante por bloques de 4 tonalidades y luego el ciclo completo de 48 compases.',
      criteria: [
        'Var. 1 · Inversiones y Notas Guía — Auto (Drop 2/3)',
        'Var. 2 · Dórico a 4ª (°7) + Mixolidio + Jónico — Auto (Drop 2/3)',
        'Var. 3 · Enlaces con Sub7 (6ª X7b5 / 5ª X7(9)) — Auto (Drop 2/3)',
        'Var. 4 · Con Disminuidos de Paso (°7) — Auto (Drop 2/3)',
        'Var. 5 · Mixolidio #4 + Escala Lidia — Auto (Drop 2/3)',
        'Var. 6 · Mixolidio b2 b6 + Poliacordes — Auto (Drop 2/3)',
        'Var. 7 · 2 Compases en I: Jónica Armonizada — Auto (Drop 2/3)',
        'Var. 8 · Conducción desde 1ª Inversión — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 9 · Conducción desde 2ª Inversión — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 10 · Conducción desde 3ª Inversión — Drop 2 Bajo 4ª (4-3-2-1)',
        '🎯 Repertorio 1 (Exclusivo M16): Joy Spring — Solo Cadencias II–V–I Mayor',
        '🧩 Repertorio 2 (Combinado M2–M16): Confirmation — Desarrollo Completo M2–M16'
      ],
      stepLaunches: [
        () => launchWalkLesson('iivi_lab_major', 1, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_major', 2, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_major', 3, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_major', 4, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_major', 5, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_major', 6, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_major', 7, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_major', 8, 0, 108, false, '6432'),
        () => launchWalkLesson('iivi_lab_major', 9, 0, 108, false, '5432'),
        () => launchWalkLesson('iivi_lab_major', 10, 0, 108, false, '4321'),
        () => launchRepLesson('Bebop', 'joy_spring', 3, 'auto', 'iivi_maj', 'Exclusivo M16: Solo II–V–I Mayor'),
        () => launchRepLesson('Bebop', 'confirmation', 3, 'auto', 'cumul_m12_17', 'Combinado M2–M16')
      ],
      launch: () => launchWalkLesson('iivi_lab_major', 1, 0, 108, false, 'auto')
    },
    {
      id: 'mod17_iivi_min',
      num: 17,
      title: 'II–V–I Menor en Círculo de 4ªs (Todas las 10 Variantes)',
      targetBpm: 120,
      goal: 'Recorrer las 10 variantes desarrolladas de II–V–I Menor en las 12 tonalidades (48 compases) a 120 BPM.',
      routine: '15 min: Domina Locrio, Mixolidio b2 b6, Melódico, Armónico, Dórico y Eólico en los 12 tonos.',
      criteria: [
        'Var. 1 · Inversiones y Notas Guía Menor — Auto (Drop 2/3)',
        'Var. 2 · Locrio + Mixolidio b2 b6 + Eólico — Auto (Drop 2/3)',
        'Var. 3 · Enlaces Menor con Sub7 — Auto (Drop 2/3)',
        'Var. 4 · Menor Melódico en Im — Auto (Drop 2/3)',
        'Var. 5 · Menor Armónico en Im — Auto (Drop 2/3)',
        'Var. 6 · 2 Compases en Im: Dórica Armonizada — Auto (Drop 2/3)',
        'Var. 7 · 2 Compases en Im: Eólica Armonizada — Auto (Drop 2/3)',
        'Var. 8 · Conducción Menor 1ª Inv — Drop 3 Bajo 6ª (6-4-3-2)',
        'Var. 9 · Conducción Menor 2ª Inv — Drop 2 Bajo 5ª (5-4-3-2)',
        'Var. 10 · Conducción Menor 3ª Inv — Drop 2 Bajo 4ª (4-3-2-1)',
        '🎯 Repertorio 1 (Exclusivo M17): Softly, as in a Morning Sunrise — Solo II–V–I Menor',
        '🧩 Repertorio 2 (Combinado M2–M17): Alone Together — Desarrollo Completo M2–M17'
      ],
      stepLaunches: [
        () => launchWalkLesson('iivi_lab_minor', 1, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_minor', 2, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_minor', 3, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_minor', 4, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_minor', 5, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_minor', 6, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_minor', 7, 0, 108, false, 'auto'),
        () => launchWalkLesson('iivi_lab_minor', 8, 0, 108, false, '6432'),
        () => launchWalkLesson('iivi_lab_minor', 9, 0, 108, false, '5432'),
        () => launchWalkLesson('iivi_lab_minor', 10, 0, 108, false, '4321'),
        () => launchRepLesson('Ballad & Menor', 'softly_as_in_a_morning', 3, 'auto', 'iivi_min', 'Exclusivo M17: Solo II–V–I Menor'),
        () => launchRepLesson('Ballad & Menor', 'alone_together', 3, 'auto', 'cumul_m12_17', 'Combinado M2–M17')
      ],
      launch: () => launchWalkLesson('iivi_lab_minor', 1, 0, 108, false, 'auto')
    },
    {
      id: 'mod18_repertoire_lvl4',
      num: 18,
      title: 'Repertorio Completo — Nivel 4 (4 Estilos · Todos los Voicings)',
      targetBpm: 132,
      stepTargetBpms: [108, 104, 116, 62],
      goal: 'Interpretar 1 estándar completo en Nivel 4 por estilo al BPM propio de cada tema aplicando Auto Drop 2/3, Drop 2, Shell Voicings y Drop 2 & 4.',
      routine: '20 min: Practica cada estándar por secciones (A, B) y luego forma completa combinando compases originales y desarrollados.',
      criteria: [
        'Swing & Blues — Autumn Leaves (Nivel 4 · Auto Drop 2/3)',
        'Bossa Nova — Blue Bossa (Nivel 4 · Drop 2 Bajo 5ª)',
        'Bebop — Blues for Alice (Nivel 4 · Shell Auto 6ª/5ª)',
        'Ballad & Menor — Misty (Nivel 4 · Drop 2 & 4 Bajo 6ª)'
      ],
      stepLaunches: [
        () => launchRepLesson('Swing & Blues', 'autumn', 4, 'auto'),
        () => launchRepLesson('Bossa Nova', 'blue_bossa', 4, '5432'),
        () => launchRepLesson('Bebop', 'blues_for_alice', 4, 'shell'),
        () => launchRepLesson('Ballad & Menor', 'misty', 4, 'drop24_6')
      ],
      launch: () => launchRepLesson('Swing & Blues', 'autumn', 4, 'auto')
    }
  ];

  function getLessonTargetBpm(mod, stepIdx = 0) {
    if (!mod) return 84;
    if (Array.isArray(mod.stepTargetBpms) && Number.isFinite(mod.stepTargetBpms[stepIdx])) {
      return Math.max(58, Math.round(mod.stepTargetBpms[stepIdx] * 0.82));
    }
    return Math.max(72, Math.round((mod.targetBpm || 100) * 0.82));
  }

  function isMinorLesson(mod, stepIdx) {
    if (state.walkingTopic === 'iivi_lab_minor') return true;
    if (state.walkingTopic === 'iivi_lab_major') return false;
    if (state.walkingTopic.startsWith('chord:min7_') || state.walkingTopic.startsWith('chord:m7b5_')) return true;
    if (state.walkingTopic.startsWith('chord:maj7_') || state.walkingTopic.startsWith('chord:dom7_')) return false;
    const lessonTxt = (mod.criteria[stepIdx] || '').toLowerCase();
    // Explicitly check the lesson title first (never match "iim7" inside a Major turnaround!)
    if (lessonTxt.includes('mayor') || lessonTxt.includes('maj7') || lessonTxt.includes('jónica') || lessonTxt.includes('jónico') || lessonTxt.includes('mixolidia') || lessonTxt.includes('mixolidio') || lessonTxt.includes('dom7')) {
      return false;
    }
    return lessonTxt.includes('menor') || lessonTxt.includes('im7') || lessonTxt.includes('iiø') ||
      lessonTxt.includes('locrio') || lessonTxt.includes('dórica') || lessonTxt.includes('dórico') ||
      lessonTxt.includes('eólica') || lessonTxt.includes('eólico') || lessonTxt.includes('melódico') ||
      lessonTxt.includes('armónico') || lessonTxt.includes('semidisminuido');
  }

  function getAlternatingStringSetForKeyStep(baseSet, keyIdx) {
    const want6th = (Number(keyIdx) % 2 === 0); // Tono 1 y 3 -> 6ª cuerda; Tono 2 y 4 -> 5ª cuerda
    if (baseSet === 'shell' || baseSet === 'shell_6' || baseSet === 'shell_5') return want6th ? 'shell_6' : 'shell_5';
    if (baseSet === 'auto' || baseSet === '6432' || baseSet === '5432') return want6th ? '6432' : '5432';
    if (baseSet === 'drop2_6') return want6th ? 'drop2_6' : '5432';
    if (baseSet === 'drop3_5') return want6th ? '6432' : 'drop3_5';
    if (baseSet === 'drop24_6' || baseSet === 'drop24_5') return want6th ? 'drop24_6' : 'drop24_5';
    if (baseSet === 'drop23_6' || baseSet === 'drop23_5') return want6th ? 'drop23_6' : 'drop23_5';
    return baseSet;
  }

  function getStringTagForSet(setKey) {
    if (setKey === '4321') return '4ª';
    if (setKey && setKey.startsWith('rl_')) return 'Rootless';
    if (setKey === '6432' || setKey === 'drop2_6' || setKey === 'drop24_6' || setKey === 'drop23_6' || setKey === 'dd23_6' || setKey === 'shell_6') return '6ª';
    if (setKey === '5432' || setKey === 'drop3_5' || setKey === 'drop24_5' || setKey === 'drop23_5' || setKey === 'shell_5') return '5ª';
    return '6ª/5ª';
  }

  function getGuidedKeysForLesson(mod, stepIdx) {
    // 48-bar Circle of 4ths lessons already span all 12 keys natively
    const mov = LAB_MOVEMENTS[state.walkingTopic];
    if (state.mode !== 'walking' || (mov && mov.circleOf4ths12)) return [];
    const minor = isMinorLesson(mod, stepIdx);
    // For Drop 2 Bajo 4ª (4-3-2-1), pick keys whose 4th-string root sits comfortably inside frets 1..8!
    if (state.stringSet === '4321') {
      return {
        keys: minor ? [5, 7, 9, 4] : [5, 7, 3, 9], // Fm(3), Gm(5), Am(7), Em(2) | F(3), G(5), Eb(1), A(7)
        isMinor: minor
      };
    }
    const majorSets = [
      [5, 10, 0, 3],  // F (6ª tr.1), Bb (5ª tr.1), C (6ª tr.8), Eb (5ª tr.6)
      [7, 2, 8, 1],   // G (6ª tr.3), D (5ª tr.5), Ab (6ª tr.4), Db (5ª tr.4)
      [9, 4, 6, 11]   // A (6ª tr.5), E (5ª tr.7), Gb (6ª tr.2), B (5ª tr.2)
    ];
    const minorSets = [
      [7, 2, 9, 0],   // Gm (6ª tr.3), Dm (5ª tr.5), Am (6ª tr.5), Cm (5ª tr.3)
      [5, 3, 8, 4],   // Fm (6ª tr.1), Ebm (5ª tr.6), Abm (6ª tr.4), Em (5ª tr.7)
      [10, 11, 6, 1]  // Bbm (6ª tr.6), Bm (5ª tr.2), F#m (6ª tr.2), C#m (5ª tr.4)
    ];
    const sets = minor ? minorSets : majorSets;
    // Prioritize recurrent Jazz/Popular core set on early modules, rotating across all 12 keys over the plan
    const rot = (mod.num <= 4) ? 0 : ((mod.num + stepIdx) % sets.length);
    return { keys: sets[rot], isMinor: minor };
  }

  function getModuleProg(modId) {
    const p = state.studyProgress[modId];
    if (p && typeof p === 'object') {
      return {
        checks: Array.isArray(p.checks) ? p.checks : [false, false, false],
        bpmAchieved: Number(p.bpmAchieved) || 0
      };
    }
    return { checks: [false, false, false], bpmAchieved: 0 };
  }

  function computeModuleScore(mod, prog) {
    const checkedCount = prog.checks.filter(Boolean).length;
    const criteriaPct = (checkedCount / mod.criteria.length) * 70;
    const bpmPct = Math.min(1, prog.bpmAchieved / mod.targetBpm) * 30;
    return Math.round(criteriaPct + bpmPct);
  }

  function recordPracticeActivity(minutes = 10) {
    const today = new Date().toISOString().slice(0, 10);
    const prev = state.userProfile.lastSessionDate || '';
    if (prev !== today) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      state.userProfile.streakDays = (prev === yesterday) ? ((state.userProfile.streakDays || 0) + 1) : 1;
      state.userProfile.lastSessionDate = today;
    } else if (!state.userProfile.streakDays) {
      state.userProfile.streakDays = 1;
    }
    state.userProfile.sessions = (state.userProfile.sessions || 0) + 1;
    state.userProfile.totalMinutes = (state.userProfile.totalMinutes || 0) + Math.max(1, Math.round(minutes));
    saveConfig();
  }

  function shareProgressionUrl() {
    const params = new URLSearchParams();
    params.set('m', state.mode);
    if (state.mode === 'walking') {
      params.set('t', state.walkingTopic);
      params.set('s', String(state.walkingSubIdx));
      params.set('k', String(state.keyWalking));
    } else if (state.mode === 'repertoire') {
      params.set('r', state.repId);
      params.set('l', String(state.repLevel));
      params.set('p', state.chordPosition);
      params.set('k', String(state.keyRep));
    }
    params.set('b', String(state.bpm));
    params.set('st', state.style);
    const shareUrl = `${location.origin}${location.pathname}?${params.toString()}`;
    const showCopied = () => {
      if (els.shareProgLabel) {
        els.shareProgLabel.textContent = '✓ ¡Copiado!';
        setTimeout(() => { els.shareProgLabel.textContent = 'Compartir'; }, 2200);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareUrl).then(showCopied).catch(() => {
        window.prompt('Copia este enlace para compartir la progresión:', shareUrl);
      });
    } else {
      window.prompt('Copia este enlace para compartir la progresión:', shareUrl);
    }
  }

  function applySharedUrlParams() {
    const params = new URLSearchParams(location.search || '');
    const m = params.get('m');
    if (!m || !['walking', 'repertoire', 'custom'].includes(m)) return;
    state.mode = m;
    if (m === 'walking') {
      const t = params.get('t');
      const s = Number(params.get('s'));
      const k = Number(params.get('k'));
      if (t) state.walkingTopic = t;
      if (Number.isInteger(s) && s >= 0) state.walkingSubIdx = s;
      if (Number.isInteger(k) && k >= 0 && k <= 11) state.keyWalking = k;
    } else if (m === 'repertoire') {
      const r = params.get('r');
      const l = Number(params.get('l'));
      const p = params.get('p');
      const k = Number(params.get('k'));
      if (r && PROGRESSIONS[r]) {
        state.repId = r;
        state.repStyleGroup = PROGRESSIONS[r].styleGroup;
      }
      if (Number.isInteger(l) && l >= 0 && l <= 4) state.repLevel = l;
      if (p && ['auto', 'root_asc', 'root_desc', 'inv1', 'inv2_asc', 'inv2_desc', 'inv3'].includes(p)) state.chordPosition = p;
      if (Number.isInteger(k) && k >= 0 && k <= 11) state.keyRep = k;
    }
    const b = Number(params.get('b'));
    if (Number.isInteger(b) && b >= 50 && b <= 260) state.bpm = b;
    const st = params.get('st');
    if (st && ['swing', 'bossa', 'bebop', 'ballad'].includes(st)) state.style = st;
  }

  function startModuleEvaluation(modId) {
    const mod = STUDY_MODULES.find(m => m.id === modId);
    if (!mod) return;
    // Unlock Web Audio synchronously inside user tap gesture (required on iOS Safari & Android Chrome!)
    try { ensureAudio(); } catch (_) {}
    if (state.isPlaying) stopPlayback();
    closeStudyPlanModal();

    const prog = getModuleProg(mod.id);
    const activeIdx = (state.activeGuidedModId === mod.id && Number.isInteger(state.activeGuidedStepIdx) && state.activeGuidedStepIdx >= 0 && state.activeGuidedStepIdx < mod.criteria.length)
      ? state.activeGuidedStepIdx
      : Math.max(0, prog.checks.findIndex(c => !c));
    try {
      if (Array.isArray(mod.stepLaunches) && typeof mod.stepLaunches[activeIdx] === 'function') {
        mod.stepLaunches[activeIdx]();
      } else if (mod.launch) {
        mod.launch();
      }
    } catch (_) {}
    const targetBpm = getLessonTargetBpm(mod, activeIdx);
    state.bpm = targetBpm;
    state.tracks.guitar = false; // Play-Along automático para evaluar al estudiante
    state.tracks.bass = true;
    state.tracks.drums = true;
    state.countIn = true;
    state.loopEnabled = false;
    state.selectedBarIdx = 0;
    state.selectedChordIdx = 0;
    state.activeEvaluationModId = mod.id;

    populateRepStyleControls();
    populateProgressionSelect();
    syncControlsFromState();
    saveConfig();
    renderAll();

    if (els.evalChallengeBanner && els.evalChallengeText) {
      els.evalChallengeText.textContent = `🎯 Evaluación en curso — Módulo ${mod.num} (${mod.criteria[activeIdx] || mod.title}) a ${targetBpm} BPM (Play-Along). Completa 1 vuelta limpia para registrar tu resultado.`;
      els.evalChallengeBanner.classList.remove('hidden');
      setTimeout(() => {
        try { els.evalChallengeBanner.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
      }, 100);
    }
    setTimeout(() => { startPlayback(); }, 180);
  }

  function cancelModuleEvaluation() {
    state.activeEvaluationModId = null;
    if (state.isPlaying) stopPlayback();
    if (els.evalChallengeBanner) els.evalChallengeBanner.classList.add('hidden');
  }

  function completeModuleEvaluation() {
    const modId = state.activeEvaluationModId;
    state.activeEvaluationModId = null;
    if (state.isPlaying) stopPlayback();
    if (els.evalChallengeBanner) els.evalChallengeBanner.classList.add('hidden');
    const mod = STUDY_MODULES.find(m => m.id === modId);
    if (!mod) return;

    const cur = getModuleProg(mod.id);
    if (state.bpm > cur.bpmAchieved) cur.bpmAchieved = state.bpm;
    if (state.bpm >= mod.targetBpm && cur.checks.length) {
      cur.checks[cur.checks.length - 1] = true;
    }
    state.studyProgress[mod.id] = cur;
    recordPracticeActivity(5);
    openStudyPlanModal('plan');
  }

  function computeUserMedals(approvedIds, approvedCount) {
    return [
      { icon: '🔥', title: 'Racha 3 Días', desc: 'Practica 3 días seguidos', unlocked: (state.userProfile.streakDays || 0) >= 3 },
      { icon: '🎸', title: 'Walking Master', desc: 'Módulos 1 y 2 aprobados', unlocked: approvedIds.has('mod1_sub7_2t') && approvedIds.has('mod2_4th') },
      { icon: '🎷', title: '12 Tonos II–V–I', desc: 'Módulo 7 aprobado', unlocked: approvedIds.has('mod7_iivi_12keys') },
      { icon: '🏆', title: 'Repertorio Nivel 4', desc: 'Módulo 8 aprobado', unlocked: approvedIds.has('mod8_repertoire_lvl4') },
      { icon: '🎧', title: 'Oído de Oro', desc: '8+ aciertos en Quiz de Oído', unlocked: (state.userProfile.earBestCorrect || 0) >= 8 },
      { icon: '🎓', title: 'Graduado Jazz', desc: '6+ módulos aprobados', unlocked: approvedCount >= 6 }
    ];
  }

  function getRecommendedStudyStep() {
    for (let i = 0; i < STUDY_MODULES.length; i++) {
      const mod = STUDY_MODULES[i];
      const prog = getModuleProg(mod.id);
      const score = computeModuleScore(mod, prog);
      if (score < 85) {
        const nextCheckIdx = prog.checks.findIndex(c => !c);
        const needBpm = prog.bpmAchieved < mod.targetBpm;
        let nextActionText = '';
        if (nextCheckIdx >= 0) {
          nextActionText = `Paso ${nextCheckIdx + 1}/${mod.criteria.length}: ${mod.criteria[nextCheckIdx]}`;
        } else if (needBpm) {
          nextActionText = `Meta final de velocidad: alcanza ${mod.targetBpm} BPM (actual: ${prog.bpmAchieved} BPM) usando 🎯 Evaluar.`;
        } else {
          nextActionText = mod.goal;
        }
        return { mod, prog, score, nextCheckIdx, needBpm, nextActionText, allDone: false };
      }
    }
    const last = STUDY_MODULES[STUDY_MODULES.length - 1];
    const prog = getModuleProg(last.id);
    return {
      mod: last,
      prog,
      score: 100,
      nextCheckIdx: -1,
      needBpm: false,
      nextActionText: '¡Plan completado! Sigue perfeccionando el repertorio completo en Nivel 4 Combinado y Círculo de 4ªs.',
      allDone: true
    };
  }

  function getLessonPracticeGuide(mod, idx) {
    const label = mod.criteria[idx] || mod.title;
    const bpm = getLessonTargetBpm(mod, idx);
    const startBpm = Math.max(54, bpm - 18);
    const id = mod.id;

    if (id === 'mod1_shell') {
      const tips = [
        `1) Mantén la fundamental en 6ª cuerda y observa cómo 3ª y 7ª se enlazan por semitono en cuerdas 4 y 3. 2) Activa "Ver: Intervalos" para identificar R, 3 y 7. 3) Practica en bucle a ${startBpm} BPM y sube a ${bpm} BPM.`,
        `1) Ahora traslada el mismo turnaround a 5ª cuerda (5-4-3 / 5-3-2) sin mover bruscamente la mano. 2) Compara en Audio A/B. 3) Practica en Play-Along hasta ${bpm} BPM.`,
        `1) Deja que Shell Auto combine 6ª y 5ª cuerda en la zona central del mástil para enlazar el turnaround menor con mínimo salto. 2) Activa 👣 Walking para seguir el bajo. 3) Sube con +5 BPM.`,
        `1) Usa los botones de bloque (Tonos 1–4, 5–8, 9–12) para recorrer el II–V–I en los 12 tonos con Shell Voicings limpios. 2) Deja que el Auto-Scroll te guíe al dar Play.`
      ];
      return {
        objective: `Dominar ${label} con conducción exacta de las notas guía (3ª y 7ª) a ${bpm} BPM.`,
        practice: tips[idx] || tips[0]
      };
    }
    if (id === 'mod2_sub7_2t') {
      return idx < 2
        ? {
            objective: `Anticipar cada acorde del turnaround Mayor (I–VI–II–V) con su Sub7 usando el voicing asignado hasta alcanzar ${bpm} BPM.`,
            practice: `1) Escucha en Audio A/B (Original vs. Desarrollada) para oír la resolución cromática del bajo. 2) Practica en bucle a ${startBpm} BPM respetando el set de cuerdas cargado automáticamente. 3) Activa Play-Along y luego Círculo de 4ªs.`
          }
        : {
            objective: `Ejecutar el turnaround Menor (Im7–VIø–IIø–V7alt) enlazando cada grado por semitono descendente con Sub7 a ${bpm} BPM.`,
            practice: `1) Observa los diagramas de IIø y V7alt en el set asignado y memoriza el cambio de 1 traste hacia el destino. 2) Toca 4 vueltas en bucle a ${startBpm} BPM. 3) Activa +5 BPM hasta llegar a ${bpm} BPM.`
          };
    }
    if (id === 'mod3_asc4_dom') {
      const tips = [
        `1) Identifica la fórmula I7 → IIIø → IIm7 del destino → Sub7 → IV7. 2) Practica primero solo la línea del bajo (👣 Walking: On) y luego los 4 acordes en bloque a ${startBpm} BPM. 3) Sube a ${bpm} BPM en Play-Along.`,
        `1) Aísla el paso cromático descendente/ascendente con #II°7 hacia el destino. 2) Compara en Audio A/B con el acorde original. 3) Repite el bucle de 2 compases y transpón a Bb y C.`,
        `1) Enfócate en la conducción suave de I7 hacia su 1ª inversión (I7/3) antes del IIm7. 2) Usa "Ver: Intervalos" para ubicar la 3ª en el bajo. 3) Practica en Play-Along con +5 BPM hasta ${bpm} BPM.`,
        `1) Enlaza I7 → IIm7 → IIIø → Sub7 manteniendo las notas guía en cuerdas agudas. 2) Activa Gráficos: Esquema y repasa lento a ${startBpm} BPM. 3) Activa Círculo de 4ªs para dominarlo en 6+ tonos.`
      ];
      return {
        objective: `Dominar ${label} enlazando I7 → IV7 con conducción limpia de las 4 voces a ${bpm} BPM.`,
        practice: tips[idx] || tips[0]
      };
    }
    if (id === 'mod4_asc4_maj_min') {
      const tips = [
        `1) Recorre el ascenso desde IMaj7 hacia IVMaj7 vigilando el enlace cromático del tiempo 4. 2) Compara con Audio A/B y practica en bucle a ${startBpm} BPM. 3) Transpón por Círculo de 4ªs.`,
        `1) Ubica el acorde disminuido (°7) en la sensible del IVm7 de llegada. 2) Activa "Ver: Notas" para confirmar la resolución por semitono. 3) Practica en Play-Along hasta ${bpm} BPM.`,
        `1) Sigue el movimiento Locrio sobre IIø rematado con °7 sensible hacia V7alt. 2) Practica lento a ${startBpm} BPM cuidando la digitación en el set asignado. 3) Repite con +5 BPM.`
      ];
      return {
        objective: `Conectar correctamente ${label} con conducción cromática y disminuido sensible a ${bpm} BPM.`,
        practice: tips[idx] || tips[0]
      };
    }
    if (id === 'mod5_desc4') {
      const tips = [
        `1) Baja desde IV7 pasando por la 3ª inversión (IV7/b7), IIm7 y Sub7 hacia I7. 2) Activa 👣 Walking para visualizar el descenso continuo del bajo. 3) Practica en bucle desde ${startBpm} hasta ${bpm} BPM.`,
        `1) Siente la bajada de la 7ª mayor en el bajo (IVMaj7 → IVMaj7/7) antes del IIm7 y Sub7. 2) Compara en Audio A/B. 3) Practica en Play-Along en F, Bb y Eb.`,
        `1) Conduce IVm7 → IVm7/b7 → IIø → Sub7 hacia Im7 sin saltos bruscos de mano izquierda. 2) Activa Gráficos: Ambos para leer diagrama y partitura. 3) Sube progresivamente con +5 BPM.`
      ];
      return {
        objective: `Ejecutar ${label} con descenso de bajo fluido y resolución limpia a ${bpm} BPM.`,
        practice: tips[idx] || tips[0]
      };
    }
    if (id === 'mod6_asc5') {
      const tips = [
        `1) Sube por grado conjunto IMaj7 → IIIm7 → IVMaj7 → #IV°7 hacia V7. 2) Observa cómo el #IV°7 empuja medio tono al V7. 3) Practica en bucle a ${startBpm} BPM y luego activa Círculo de 4ªs.`,
        `1) Enlaza I7 → I7/3 → IV7 → #IV°7 cuidando la precisión de la 1ª inversión. 2) Alterna Audio Original / Desarrollada. 3) Lleva el pulso en Play-Along hasta ${bpm} BPM.`,
        `1) Conduce Im7 → bIIIMaj7 → IVm7 → #IV°7 hacia V7alt manteniendo la voz superior conectada. 2) Repasa cada acorde haciendo clic para arpegiarlo. 3) Practica con +5 BPM.`
      ];
      return {
        objective: `Enlazar I → V aplicando ${label} con llegada precisa por #IV°7 a ${bpm} BPM.`,
        practice: tips[idx] || tips[0]
      };
    }
    if (id === 'mod7_desc5') {
      const tips = [
        `1) Memoriza la bajada escalar V7 → V7/b7 → Relativo → V7/5 → IMaj7. 2) Toca primero a ${startBpm} BPM con Gráficos: Esquema. 3) Activa Play-Along y luego Círculo de 4ªs hasta ${bpm} BPM.`,
        `1) Sustituye las inversiones por disminuidos simétricos (b7°7 y 5°7) escuchando la tensión b9. 2) Compara esta variante con la Principal en bucle. 3) Practica en 6 tonalidades.`,
        `1) Combina la 3ª inversión con IIm7 y el Sub7 final para una resolución cromática potente. 2) Verifica la regla Sub7 (6ª X7b5 / 5ª X7(9)). 3) Sube a ${bpm} BPM en Play-Along.`,
        `1) Usa IMaj7/3 como acorde de paso en el tiempo 3 para anticipar la sonoridad de tónica. 2) Escucha la suavidad melódica en Audio A/B. 3) Practica en bucle y en tiempo de balada/swing.`,
        `1) Aplica el descenso Mixolidio b2 b6 (V7alt → b7°7 → b6aug → Sub7 → Im7). 2) Aísla el cambio °7 → aug → Sub7 a ${startBpm} BPM antes de acelerar. 3) Practica en Play-Along hasta ${bpm} BPM.`
      ];
      return {
        objective: `Resolver la cadencia V → I usando ${label} con fluidez a ${bpm} BPM.`,
        practice: tips[idx] || tips[0]
      };
    }
    if (id === 'mod8_scales_8t') {
      return {
        objective: `Recorrer los 8 tiempos completos (2 compases) de ${label} manteniendo el pulso constante a ${bpm} BPM.`,
        practice: `1) Activa 🎸 Escala: On en el diapasón para ver la escala completa del modo. 2) Practica primero el compás 1 (grados 1–4) y luego el compás 2 (grados 5–8) en bucle a ${startBpm} BPM. 3) Une los 2 compases en Play-Along hasta ${bpm} BPM.`
      };
    }
    if (id === 'mod9_drop2_sets') {
      return {
        objective: `Dominar ${label} en las 12 tonalidades manteniendo las 4 cuerdas adyacentes limpias a ${bpm} BPM.`,
        practice: `1) Practica por bloques de 4 tonalidades (Tonos 1–4, 5–8, 9–12) a ${startBpm} BPM. 2) Activa "Ver: Intervalos" para reconocer la voz soprano en cada Drop 2. 3) Sube progresivamente en Play-Along hasta ${bpm} BPM.`
      };
    }
    if (id === 'mod10_drop3_sets') {
      return {
        objective: `Ejecutar ${label} con muteo limpio de la cuerda intermedia en los 12 tonos a ${bpm} BPM.`,
        practice: `1) Verifica en el diagrama la cuerda muteada (×) y pulsa con dedos o púa+dedos (híbrido) a ${startBpm} BPM. 2) Trabaja por bloques de 4 tonalidades y escucha la resonancia abierta del Drop 3. 3) Completa en Play-Along.`
      };
    }
    if (id === 'mod11_inv_maj_dom' || id === 'mod12_inv_min_loc') {
      const isAsc = idx % 2 === 0;
      return isAsc
        ? {
            objective: `Ejecutar sin pausas los 4 compases ascendentes de ${label} conectando Fundamental, 1ª, 2ª y 3ª inversión a ${bpm} BPM.`,
            practice: `1) Trabaja 1 compás por vez con el Bucle (De C.1 a C.1, luego C.2, etc.) a ${startBpm} BPM respetando el voicing asignado. 2) Activa "Ver: Dedos" para automatizar la digitación. 3) Une los 4 compases en Play-Along.`
          }
        : {
            objective: `Dominar los 2 compases descendentes de ${label} (Fund → 2ª Inv y 4º → 1º) con conducción limpia a ${bpm} BPM.`,
            practice: `1) Activa "Ver: Intervalos" para reconocer qué grado queda en el bajo en cada inversión. 2) Practica en bucle a ${startBpm} BPM sin levantar la mano innecesariamente. 3) Activa Play-Along y transpón a 3 tonos.`
          };
    }
    if (id === 'mod13_drop24') {
      return {
        objective: `Ejecutar ${label} con claridad y balance entre las 4 voces abiertas a ${bpm} BPM.`,
        practice: `1) Arpegia cada acorde (🎵 Arpegiar) para comprobar que ninguna cuerda se apague. 2) Practica en bloques de 4 tonalidades a ${startBpm} BPM con mano izquierda relajada. 3) Toca en Play-Along con tempo de balada/medio.`
      };
    }
    if (id === 'mod14_drop23_dd23') {
      return {
        objective: `Dominar la apertura interválica de ${label} sin tensión en la mano izquierda a ${bpm} BPM.`,
        practice: `1) Coloca el pulgar centrado detrás del mástil para alcanzar las extensiones con comodidad. 2) Estudia lento (${startBpm} BPM) revisando "Ver: Dedos" y arpegiando cada voicing. 3) Avanza por bloques de 4 tonalidades.`
      };
    }
    if (id === 'mod15_rootless') {
      return {
        objective: `Acompañar ${label} sin tocar la fundamental, integrando tus 3ª/7ª y extensiones sobre el contrabajo a ${bpm} BPM.`,
        practice: `1) Deja activo Bajo + Ritmo y escucha cómo el contrabajo completa la raíz del acorde. 2) Activa "Ver: Intervalos" para memorizar dónde caen 3ª, 7ª, 9ª y 13ª. 3) Practica comping en Play-Along hasta ${bpm} BPM.`
      };
    }
    if (id === 'mod16_iivi_maj' || id === 'mod17_iivi_min') {
      return {
        objective: `Ejecutar ${label} en las 12 tonalidades (48 compases en Círculo de 4ªs) manteniendo conducción limpia a ${bpm} BPM.`,
        practice: `1) Usa los botones de sección arriba (Tonos 1–4, 5–8 y 9–12) para estudiar de a 4 tonalidades a ${startBpm} BPM. 2) Activa Gráficos: Esquema o Ambos y deja que el Auto-Scroll te guíe al dar Play. 3) Completa los 48 compases seguidos en Play-Along.`
      };
    }
    if (id === 'mod18_repertoire_lvl4') {
      const styleTips = [
        `1) Practica por secciones (A y B) activando Audio A/B para oír cómo el Nivel 4 combina Walking, °7 y Sub7. 2) Activa Modo Atril para anticipar cada cambio. 3) Toca la forma completa en Play-Along hasta ${bpm} BPM.`,
        `1) Siente la síncopa Bossa Nova a ${startBpm} BPM cuidando los compases de 2 tiempos y las cadencias menores. 2) Alterna compases en Original y Desarrollado para crear tu propio arreglo. 3) Completa el tema en Play-Along.`,
        `1) Aísla los encadenamientos rápidos II–V (Bird Blues) usando el Bucle de 4 compases a tempo moderado (${startBpm} BPM). 2) Sube con +5 BPM progresivamente cuidando las notas guía. 3) Toca toda la vuelta limpia en Play-Along.`,
        `1) Prioriza la sonoridad cálida y el Voice Leading (panel Conducción de Voces) sin prisa. 2) Arpegia los acordes clave y combina Drops/Shell si deseas otro color. 3) Interpreta el tema completo en Play-Along con expresión.`
      ];
      return {
        objective: `Interpretar completo ${label} combinando recursos de desarrollo con fluidez musical.`,
        practice: styleTips[idx] || styleTips[0]
      };
    }
    return {
      objective: `${mod.goal} (Meta: ${bpm} BPM).`,
      practice: mod.routine
    };
  }

  function renderGuidedStudyBanner() {
    if (!els.guidedStudyBanner) return;
    if (!state.activeGuidedModId) {
      els.guidedStudyBanner.classList.add('hidden');
      return;
    }
    const mod = STUDY_MODULES.find(m => m.id === state.activeGuidedModId);
    if (!mod) {
      els.guidedStudyBanner.classList.add('hidden');
      return;
    }
    const prog = getModuleProg(mod.id);
    const firstUnchecked = prog.checks.findIndex(c => !c);
    const activeIdx = (Number.isInteger(state.activeGuidedStepIdx) && state.activeGuidedStepIdx >= 0 && state.activeGuidedStepIdx < mod.criteria.length)
      ? state.activeGuidedStepIdx
      : firstUnchecked;

    els.guidedModTitle.textContent = `Módulo ${mod.num}/${STUDY_MODULES.length} · ${mod.title}`;
    if (activeIdx >= 0) {
      const guide = getLessonPracticeGuide(mod, activeIdx);
      const isDone = Boolean(prog.checks[activeIdx]);
      const lessonTargetBpm = getLessonTargetBpm(mod, activeIdx);
      const activeVoicingLabel = VOICING_LABEL_MAP[state.stringSet] || state.stringSet;
      const gKeys = Array.isArray(state.guidedLessonKeys) ? state.guidedLessonKeys : [];
      const curKIdx = Number.isInteger(state.guidedKeyStepIdx) ? state.guidedKeyStepIdx : 0;
      const curRep = Number.isInteger(state.guidedKeyRepCount) ? state.guidedKeyRepCount : 1;
      const kSuffix = state.guidedKeysMinor ? 'm' : '';
      const keysBarHtml = gKeys.length > 1
        ? `<div class="flex flex-wrap items-center gap-1.5 text-[11px] bg-sky-50/80 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-500/30 rounded-xl px-2.5 py-1.5">
            <span class="font-extrabold text-sky-800 dark:text-sky-300">🎹 Tonalidades (${Math.min(curKIdx + 1, gKeys.length)}/${gKeys.length}) · Vuelta ${curRep}/${GUIDED_REPS_PER_KEY}:</span>
            ${gKeys.map((kPc, kI) => {
              const cls = kI < curKIdx
                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                : (kI === curKIdx
                  ? 'bg-amber-500 text-white dark:text-slate-950 border-amber-600 shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700');
              const ico = kI < curKIdx ? '✓ ' : (kI === curKIdx ? '▶ ' : '');
              const stepSet = getAlternatingStringSetForKeyStep(state.guidedBaseStringSet || state.stringSet, kI);
              const strTag = getStringTagForSet(stepSet);
              const repTag = kI === curKIdx ? ` (${curRep}/${GUIDED_REPS_PER_KEY})` : '';
              return `<button type="button" data-guided-key-idx="${kI}" class="guided-key-pill px-2 py-0.5 rounded-md border font-mono text-[11px] font-extrabold transition ${cls}">${ico}${noteName(kPc)}${kSuffix} · ${strTag}${repTag}</button>`;
            }).join('')}
            <span class="text-[10px] text-sky-700 dark:text-sky-400">(${(state.guidedBaseStringSet === '4321' || (state.guidedBaseStringSet || '').startsWith('rl_') || state.guidedBaseStringSet === 'dd23_6') ? getStringTagForSet(state.guidedBaseStringSet) : '2 en 6ª · 2 en 5ª'} · ${GUIDED_REPS_PER_KEY} vueltas/tono)</span>
          </div>`
        : '';

      els.guidedStepInstruction.innerHTML = `
        <div class="flex flex-wrap items-center gap-1.5 font-bold text-slate-900 dark:text-white text-xs sm:text-[13px]">
          <span>Lección ${activeIdx + 1}/${mod.criteria.length}: ${mod.criteria[activeIdx]}</span>
          <span class="px-2 py-0.5 rounded-md bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30 text-[10px] font-extrabold">🎸 Voicing: ${activeVoicingLabel}</span>
          ${isDone ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px]">✓ Completada</span>' : ''}
        </div>
        ${keysBarHtml}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div class="rounded-xl bg-white/85 dark:bg-slate-900/70 border border-amber-200 dark:border-amber-500/30 p-2.5">
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-0.5">🎯 Objetivo a alcanzar · Meta ${lessonTargetBpm} BPM</div>
            <p class="text-[11px] sm:text-xs text-slate-700 dark:text-slate-200 leading-snug">${guide.objective}</p>
          </div>
          <div class="rounded-xl bg-white/85 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-500/30 p-2.5">
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-0.5">🛠️ Forma sugerida de trabajo</div>
            <p class="text-[11px] sm:text-xs text-slate-700 dark:text-slate-200 leading-snug">${guide.practice}</p>
          </div>
        </div>
      `;
      els.guidedStepInstruction.querySelectorAll('.guided-key-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          const idxK = Number(btn.dataset.guidedKeyIdx);
          if (Number.isInteger(idxK) && gKeys[idxK] !== undefined) {
            state.guidedKeyStepIdx = idxK;
            state.guidedKeyRepCount = 1;
            hideKeyChangeNotice();
            state.keyWalking = gKeys[idxK];
            if (state.guidedBaseStringSet) {
              state.stringSet = getAlternatingStringSetForKeyStep(state.guidedBaseStringSet, idxK);
            }
            if (els.selectKeyWalking) els.selectKeyWalking.value = String(state.keyWalking);
            syncControlsFromState();
            saveConfig();
            renderAll();
            renderGuidedStudyBanner();
          }
        });
      });
      if (els.btnGuidedCompleteStep) {
        els.btnGuidedCompleteStep.textContent = isDone
          ? '→ Ir a Siguiente Lección Pendiente'
          : `✓ Completar Lección ${activeIdx + 1} y Siguiente Variante`;
        els.btnGuidedCompleteStep.classList.remove('hidden');
      }
    } else if (prog.bpmAchieved < mod.targetBpm) {
      els.guidedStepInstruction.innerHTML = `
        <div class="rounded-xl bg-white/85 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-500/30 p-2.5">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-0.5">🎯 Evaluación final del Módulo ${mod.num}</div>
          <p class="text-[11px] sm:text-xs text-slate-700 dark:text-slate-200"><strong>¡Todas las variantes completadas!</strong> Ahora pulsa <strong>🎯 Evaluar</strong> para superar la meta de <span class="font-mono font-bold">${mod.targetBpm} BPM</span> en Play-Along (actual: ${prog.bpmAchieved} BPM).</p>
        </div>
      `;
      if (els.btnGuidedCompleteStep) els.btnGuidedCompleteStep.classList.add('hidden');
    } else {
      els.guidedStepInstruction.innerHTML = `
        <div class="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/40 p-2.5">
          <p class="text-xs text-emerald-900 dark:text-emerald-200"><strong>✓ ¡Módulo ${mod.num} aprobado!</strong> Pulsa avanzar para pasar automáticamente al siguiente módulo del plan.</p>
        </div>
      `;
      if (els.btnGuidedCompleteStep) {
        els.btnGuidedCompleteStep.textContent = '→ Siguiente Módulo del Plan';
        els.btnGuidedCompleteStep.classList.remove('hidden');
      }
    }
    els.guidedStudyBanner.classList.remove('hidden');
  }

  function startGuidedStudyStep(modId, stepIdx = null) {
    const mod = STUDY_MODULES.find(m => m.id === modId) || getRecommendedStudyStep().mod;
    if (!mod) return;
    if (state.isPlaying) stopPlayback();
    closeStudyPlanModal();
    state.activeGuidedModId = mod.id;
    const prog = getModuleProg(mod.id);
    const firstUnchecked = prog.checks.findIndex(c => !c);
    const resolvedIdx = (Number.isInteger(stepIdx) && stepIdx >= 0 && stepIdx < mod.criteria.length)
      ? stepIdx
      : (firstUnchecked >= 0 ? firstUnchecked : 0);
    state.activeGuidedStepIdx = resolvedIdx;
    try {
      if (Array.isArray(mod.stepLaunches) && typeof mod.stepLaunches[resolvedIdx] === 'function') {
        mod.stepLaunches[resolvedIdx]();
      } else if (mod.launch) {
        mod.launch();
      }
    } catch (_) {}
    const keySpec = getGuidedKeysForLesson(mod, resolvedIdx);
    hideKeyChangeNotice();
    state.guidedBaseStringSet = state.stringSet;
    if (keySpec && Array.isArray(keySpec.keys) && keySpec.keys.length > 1) {
      state.guidedLessonKeys = keySpec.keys;
      state.guidedKeysMinor = Boolean(keySpec.isMinor);
      state.guidedKeyStepIdx = 0;
      state.guidedKeyRepCount = 1;
      state.keyWalking = keySpec.keys[0];
      state.stringSet = getAlternatingStringSetForKeyStep(state.guidedBaseStringSet, 0);
    } else {
      state.guidedLessonKeys = [];
      state.guidedKeysMinor = false;
      state.guidedKeyStepIdx = 0;
      state.guidedKeyRepCount = 1;
    }
    populateRepStyleControls();
    populateProgressionSelect();
    syncControlsFromState();
    saveConfig();
    renderAll();
    renderGuidedStudyBanner();
    if (els.guidedStudyBanner) {
      setTimeout(() => {
        try {
          els.guidedStudyBanner.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (_) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 120);
    }
  }

  const selfEvalDraft = { modId: null, stepIdx: 0, kind: 'self', rhythm: 4, cleanliness: 4, voiceLeading: 4, memory: 4 };

  function closeLessonCompleteModal() {
    if (els.lessonCompleteModal) els.lessonCompleteModal.classList.add('hidden');
  }

  function setEvalKind(kind) {
    const valid = ['self', 'peer', 'teacher'].includes(kind) ? kind : 'self';
    selfEvalDraft.kind = valid;
    const labels = {
      self: { badge: 'Autoevaluación de la Lección', btn: '✓ Guardar Autoevaluación', placeholder: 'Nota personal (opcional): ej. repasar en Bb...' },
      peer: { badge: 'Co-evaluación (Entre Pares)', btn: '✓ Guardar Co-evaluación', placeholder: '1 fortaleza + 1 ajuste sugerido por el compañero...' },
      teacher: { badge: 'Evaluación Docente (Heteroevaluación)', btn: '✓ Guardar Evaluación Docente', placeholder: 'Observación pedagógica del docente...' }
    };
    const meta = labels[valid];
    if (els.evalTypeHeaderBadge) els.evalTypeHeaderBadge.textContent = meta.badge;
    if (els.btnSubmitSelfEval) els.btnSubmitSelfEval.textContent = meta.btn;
    if (els.seReflectionInput) els.seReflectionInput.placeholder = meta.placeholder;
    if (els.seEvaluatorNameWrap) els.seEvaluatorNameWrap.classList.toggle('hidden', valid === 'self');
    if (els.seEvaluatorNameInput) {
      els.seEvaluatorNameInput.placeholder = valid === 'teacher'
        ? 'Nombre del docente evaluador...'
        : 'Nombre del compañero co-evaluador...';
    }
    const activeColors = {
      self: ['bg-emerald-600', 'text-white', 'font-extrabold', 'shadow-sm'],
      peer: ['bg-sky-600', 'text-white', 'font-extrabold', 'shadow-sm'],
      teacher: ['bg-violet-600', 'text-white', 'font-extrabold', 'shadow-sm']
    };
    const inactiveCls = ['text-slate-600', 'dark:text-slate-300', 'font-bold'];
    document.querySelectorAll('.eval-kind-btn').forEach(btn => {
      const k = btn.dataset.evalKind;
      btn.classList.remove('bg-emerald-600', 'bg-sky-600', 'bg-violet-600', 'text-white', 'font-extrabold', 'shadow-sm', ...inactiveCls);
      if (k === valid) btn.classList.add(...activeColors[k]);
      else btn.classList.add(...inactiveCls);
    });
  }

  function renderSelfEvalRubricButtons() {
    if (!els.selfEvalRubricRows) return;
    const fields = ['rhythm', 'cleanliness', 'voiceLeading', 'memory'];
    fields.forEach(field => {
      const wrap = els.selfEvalRubricRows.querySelector(`[data-se-field="${field}"]`);
      if (!wrap) return;
      const curVal = selfEvalDraft[field] || 4;
      wrap.innerHTML = [1, 2, 3, 4, 5].map(n => `
        <button type="button" data-se-set="${field}" data-se-val="${n}" class="w-7 h-7 rounded-lg font-mono text-xs font-extrabold transition ${n <= curVal ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'}">${n}</button>
      `).join('');
    });
    els.selfEvalRubricRows.querySelectorAll('[data-se-set]').forEach(btn => {
      btn.addEventListener('click', () => {
        selfEvalDraft[btn.dataset.seSet] = Number(btn.dataset.seVal);
        renderSelfEvalRubricButtons();
      });
    });
    const avgPct = Math.round(((selfEvalDraft.rhythm + selfEvalDraft.cleanliness + selfEvalDraft.voiceLeading + selfEvalDraft.memory) / 20) * 100);
    if (els.seLiveAvgBadge) els.seLiveAvgBadge.textContent = `${avgPct}%`;
  }

  function openLessonCompleteModal(mod, stepIdx, directKind = null) {
    if (!els.lessonCompleteModal || !mod) return;
    if (state.isPlaying) stopPlayback();
    selfEvalDraft.modId = mod.id;
    selfEvalDraft.stepIdx = Math.max(0, Math.min(mod.criteria.length - 1, Number(stepIdx) || 0));
    selfEvalDraft.rhythm = 4;
    selfEvalDraft.cleanliness = 4;
    selfEvalDraft.voiceLeading = 4;
    selfEvalDraft.memory = 4;
    setEvalKind(directKind || 'self');

    const lessonTxt = mod.criteria[selfEvalDraft.stepIdx] || mod.title;
    if (els.lessonCompleteModBadge) {
      els.lessonCompleteModBadge.textContent = `Módulo ${mod.num}/${STUDY_MODULES.length} · Lección ${selfEvalDraft.stepIdx + 1}/${mod.criteria.length}`;
    }
    if (els.lessonCompleteTitle) {
      els.lessonCompleteTitle.textContent = `¡Has terminado la Sección ${mod.num}.${selfEvalDraft.stepIdx + 1}!`;
    }
    if (els.lessonCompleteSummary) {
      els.lessonCompleteSummary.innerHTML = `Completaste <strong>${lessonTxt}</strong> (${mod.title}). Puedes registrar tu <strong>Autoevaluación</strong>, una <strong>Co-evaluación</strong> o una <strong>Evaluación Docente</strong> para actualizar tus estadísticas.`;
    }
    if (els.selfEvalLessonHeading) {
      els.selfEvalLessonHeading.textContent = `Módulo ${mod.num} · ${lessonTxt}`;
    }
    const lessonTargetBpm = getLessonTargetBpm(mod, selfEvalDraft.stepIdx);
    if (els.seBpmInput) els.seBpmInput.value = String(state.bpm || lessonTargetBpm);
    if (els.seBpmTargetLabel) els.seBpmTargetLabel.textContent = `/ ${lessonTargetBpm} BPM`;
    if (els.seReflectionInput) els.seReflectionInput.value = '';
    if (els.seEvaluatorNameInput) els.seEvaluatorNameInput.value = '';

    els.lessonCompleteStep1.classList.remove('hidden');
    els.lessonCompleteStep2.classList.add('hidden');
    els.lessonCompleteStep3.classList.add('hidden');
    els.lessonCompleteModal.classList.remove('hidden');
    if (directKind) showSelfEvalStep();
  }

  function showSelfEvalStep() {
    if (!els.lessonCompleteStep2) return;
    els.lessonCompleteStep1.classList.add('hidden');
    els.lessonCompleteStep3.classList.add('hidden');
    els.lessonCompleteStep2.classList.remove('hidden');
    renderSelfEvalRubricButtons();
  }

  function markCurrentLessonDoneOnly() {
    const mod = STUDY_MODULES.find(m => m.id === selfEvalDraft.modId);
    if (!mod) return;
    const cur = getModuleProg(mod.id);
    if (selfEvalDraft.stepIdx >= 0 && selfEvalDraft.stepIdx < cur.checks.length) {
      cur.checks[selfEvalDraft.stepIdx] = true;
    }
    state.studyProgress[mod.id] = cur;
    recordPracticeActivity(8);
    renderGuidedStudyBanner();
  }

  function submitSelfEvaluation() {
    const mod = STUDY_MODULES.find(m => m.id === selfEvalDraft.modId);
    if (!mod) return;
    const bpmVal = Math.max(40, Math.min(260, Number(els.seBpmInput ? els.seBpmInput.value : state.bpm) || state.bpm));
    const avgPct = Math.round(((selfEvalDraft.rhythm + selfEvalDraft.cleanliness + selfEvalDraft.voiceLeading + selfEvalDraft.memory) / 20) * 100);
    const note = (els.seReflectionInput ? els.seReflectionInput.value : '').trim();
    const kind = selfEvalDraft.kind || 'self';
    const evaluatorName = kind === 'self'
      ? ((state.userProfile && state.userProfile.name) || 'Estudiante')
      : ((els.seEvaluatorNameInput ? els.seEvaluatorNameInput.value : '').trim() || (kind === 'teacher' ? 'Docente' : 'Compañero'));

    const cur = getModuleProg(mod.id);
    if (selfEvalDraft.stepIdx >= 0 && selfEvalDraft.stepIdx < cur.checks.length) {
      cur.checks[selfEvalDraft.stepIdx] = true;
    }
    if (bpmVal > cur.bpmAchieved) cur.bpmAchieved = bpmVal;
    state.studyProgress[mod.id] = cur;

    if (!Array.isArray(state.selfEvaluations)) state.selfEvaluations = [];
    state.selfEvaluations.push({
      date: new Date().toISOString().slice(0, 10),
      kind,
      evaluatorName,
      modId: mod.id,
      modNum: mod.num,
      stepIdx: selfEvalDraft.stepIdx,
      lessonTitle: mod.criteria[selfEvalDraft.stepIdx] || mod.title,
      rhythm: selfEvalDraft.rhythm,
      cleanliness: selfEvalDraft.cleanliness,
      voiceLeading: selfEvalDraft.voiceLeading,
      memory: selfEvalDraft.memory,
      avgPct,
      bpm: bpmVal,
      targetBpm: mod.targetBpm,
      note
    });
    recordPracticeActivity(10);
    renderGuidedStudyBanner();
    const kindLabel = kind === 'teacher' ? 'Evaluación Docente' : (kind === 'peer' ? 'Co-evaluación' : 'Autoevaluación');
    showPostEvalStep(`✓ ${kindLabel} guardada: ${avgPct}% · ${bpmVal} BPM`);
  }

  function showPostEvalStep(badgeText) {
    if (!els.lessonCompleteStep3) return;
    els.lessonCompleteStep1.classList.add('hidden');
    els.lessonCompleteStep2.classList.add('hidden');
    els.lessonCompleteStep3.classList.remove('hidden');
    if (els.seSavedResultBadge) els.seSavedResultBadge.textContent = badgeText;

    const rec = getRecommendedStudyStep();
    if (els.postEvalNextHint) {
      els.postEvalNextHint.textContent = rec.allDone
        ? '¡Completaste todo el Plan de Estudio! Puedes repasar en Nivel 4, pasar a Práctica Libre o cerrar tu sesión.'
        : `Siguiente en el Plan: Módulo ${rec.mod.num}/${STUDY_MODULES.length} — ${rec.nextActionText}`;
    }
  }

  function goToNextLessonAfterEval() {
    closeLessonCompleteModal();
    const mod = STUDY_MODULES.find(m => m.id === selfEvalDraft.modId);
    if (mod) {
      const cur = getModuleProg(mod.id);
      const nextUnchecked = cur.checks.findIndex(c => !c);
      if (nextUnchecked >= 0) {
        startGuidedStudyStep(mod.id, nextUnchecked);
        return;
      }
    }
    const rec = getRecommendedStudyStep();
    if (!rec.allDone) {
      startGuidedStudyStep(rec.mod.id, rec.nextCheckIdx >= 0 ? rec.nextCheckIdx : 0);
    } else {
      openStudyPlanModal('plan');
    }
  }

  function advanceGuidedStudyStep() {
    if (!state.activeGuidedModId) return;
    const mod = STUDY_MODULES.find(m => m.id === state.activeGuidedModId);
    if (!mod) return;
    const cur = getModuleProg(mod.id);
    const targetIdx = (Number.isInteger(state.activeGuidedStepIdx) && state.activeGuidedStepIdx >= 0 && state.activeGuidedStepIdx < mod.criteria.length)
      ? state.activeGuidedStepIdx
      : cur.checks.findIndex(c => !c);

    if (targetIdx >= 0) {
      openLessonCompleteModal(mod, targetIdx);
      return;
    }
    const rec = getRecommendedStudyStep();
    if (!rec.allDone && rec.mod.id !== mod.id) {
      startGuidedStudyStep(rec.mod.id);
    } else {
      openLessonCompleteModal(mod, 0);
    }
  }

  function exportEvaluationsCsv() {
    const evals = Array.isArray(state.selfEvaluations) ? state.selfEvaluations : [];
    const studentName = (state.userProfile && state.userProfile.name) || 'Estudiante';
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Estudiante', 'Fecha', 'Tipo', 'Evaluador', 'Modulo', 'Leccion', 'Pulso(1-5)', 'Limpieza(1-5)', 'Conduccion(1-5)', 'Memoria(1-5)', 'Promedio(%)', 'BPM', 'MetaBPM', 'Observacion'].map(esc).join(',')
    ];
    evals.forEach(ev => {
      const tipo = ev.kind === 'teacher' ? 'Docente' : (ev.kind === 'peer' ? 'Co-evaluacion' : 'Autoevaluacion');
      rows.push([
        studentName, ev.date, tipo, ev.evaluatorName || studentName, `M${ev.modNum}`, ev.lessonTitle,
        ev.rhythm, ev.cleanliness, ev.voiceLeading, ev.memory, ev.avgPct, ev.bpm, ev.targetBpm, ev.note || ''
      ].map(esc).join(','));
    });
    const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte-evaluativo-${studentName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'estudiante'}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function renderStudyStatsChart(container) {
    if (!container) return;
    const evals = Array.isArray(state.selfEvaluations) ? state.selfEvaluations : [];
    const selfList = evals.filter(e => !e.kind || e.kind === 'self');
    const peerList = evals.filter(e => e.kind === 'peer');
    const teacherList = evals.filter(e => e.kind === 'teacher');

    const totalLessons = STUDY_MODULES.reduce((s, m) => s + m.criteria.length, 0);
    let totalStudiedLessons = 0;

    const avgOf = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + (Number(b.avgPct) || 0), 0) / arr.length) : 0;

    const modData = STUDY_MODULES.map(mod => {
      const prog = getModuleProg(mod.id);
      const doneCount = prog.checks.filter(Boolean).length;
      totalStudiedLessons += doneCount;
      const studiedPct = Math.round((doneCount / mod.criteria.length) * 100);
      const selfAvgPct = avgOf(selfList.filter(e => e.modId === mod.id));
      const peerAvgPct = avgOf(peerList.filter(e => e.modId === mod.id));
      const teacherAvgPct = avgOf(teacherList.filter(e => e.modId === mod.id));
      return { num: mod.num, title: mod.title, studiedPct, selfAvgPct, peerAvgPct, teacherAvgPct };
    });

    const globalStudiedPct = totalLessons ? Math.round((totalStudiedLessons / totalLessons) * 100) : 0;
    const globalSelfAvgPct = avgOf(selfList);
    const globalPeerAvgPct = avgOf(peerList);
    const globalTeacherAvgPct = avgOf(teacherList);

    const isDark = document.documentElement.classList.contains('dark');
    const gridStroke = isDark ? '#334155' : '#e2e8f0';
    const textFill = isDark ? '#94a3b8' : '#475569';
    const W = 760, H = 182, padL = 32, padR = 10, padT = 14, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const groupW = plotW / modData.length;
    const barW = Math.min(7.5, (groupW - 8) / 4);

    let gridLines = '';
    [0, 25, 50, 75, 100].forEach(pct => {
      const y = padT + plotH - (pct / 100) * plotH;
      gridLines += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${gridStroke}" stroke-width="1" stroke-dasharray="${pct === 0 ? '' : '3 3'}" />`;
      gridLines += `<text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" font-family="JetBrains Mono, monospace" fill="${textFill}">${pct}%</text>`;
    });

    const barsSvg = modData.map((d, i) => {
      const cx = padL + i * groupW + groupW / 2;
      const startX = cx - (barW * 2 + 2.25);
      const series = [
        { val: d.studiedPct, color: '#f59e0b' },
        { val: d.selfAvgPct, color: '#10b981' },
        { val: d.peerAvgPct, color: '#0ea5e9' },
        { val: d.teacherAvgPct, color: '#8b5cf6' }
      ];
      const rects = series.map((s, sIdx) => {
        const h = (s.val / 100) * plotH;
        const x = startX + sIdx * (barW + 1.5);
        const y = padT + plotH - h;
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, h).toFixed(1)}" rx="2" fill="${s.color}" opacity="${s.val ? '0.95' : '0.22'}" />`;
      }).join('');
      return `
        <g>
          <title>M${d.num} (${d.title}): Estudiado ${d.studiedPct}% · Auto ${d.selfAvgPct}% · Co-eval ${d.peerAvgPct}% · Docente ${d.teacherAvgPct}%</title>
          ${rects}
          <text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace" fill="${textFill}">M${d.num}</text>
        </g>
      `;
    }).join('');

    const kindBadge = (k) => {
      if (k === 'teacher') return '<span class="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 font-bold text-[10px]">🎓 Docente</span>';
      if (k === 'peer') return '<span class="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 font-bold text-[10px]">🤝 Co-eval</span>';
      return '<span class="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">📝 Auto</span>';
    };

    const recentHtml = evals.length
      ? `<div class="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Historial Reciente (Auto / Co-evaluación / Docente)</div>
          ${evals.slice(-5).reverse().map(ev => `
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 dark:bg-slate-900/70 rounded-lg px-2.5 py-1.5">
              <span class="text-slate-700 dark:text-slate-200 font-semibold truncate flex items-center gap-1.5">${kindBadge(ev.kind)}<span>M${ev.modNum} · ${ev.lessonTitle}${ev.evaluatorName && ev.kind && ev.kind !== 'self' ? ` (${ev.evaluatorName})` : ''}${ev.note ? ` <em class="text-slate-500 dark:text-slate-400">— "${ev.note}"</em>` : ''}</span></span>
              <span class="font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0">${ev.avgPct}% · ${ev.bpm} BPM · ${ev.date}</span>
            </div>
          `).join('')}
        </div>`
      : `<p class="text-[11px] text-slate-500 dark:text-slate-400">Aún no hay evaluaciones registradas. Al terminar una lección del Plan Guiado (por reproducción o con ✓ Finalizar) se abrirá el modal para registrar tu evaluación.</p>`;

    container.innerHTML = `
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">📊 Estadística Evaluativa Integral (M1–M${STUDY_MODULES.length})</h3>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] font-semibold">
            <span class="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400"><span class="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block"></span>Estudiado: <strong class="font-mono">${globalStudiedPct}%</strong></span>
            <span class="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block"></span>Auto: <strong class="font-mono">${globalSelfAvgPct}%</strong> (${selfList.length})</span>
            <span class="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400"><span class="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block"></span>Co-eval: <strong class="font-mono">${globalPeerAvgPct}%</strong> (${peerList.length})</span>
            <span class="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400"><span class="w-2.5 h-2.5 rounded-sm bg-violet-500 inline-block"></span>Docente: <strong class="font-mono">${globalTeacherAvgPct}%</strong> (${teacherList.length})</span>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" class="btn-quick-peer-eval px-2.5 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 dark:bg-sky-500/20 dark:hover:bg-sky-500/30 text-sky-800 dark:text-sky-300 text-[10px] font-bold transition">🤝 Co-evaluar</button>
          <button type="button" class="btn-quick-teacher-eval px-2.5 py-1 rounded-lg bg-violet-100 hover:bg-violet-200 dark:bg-violet-500/20 dark:hover:bg-violet-500/30 text-violet-800 dark:text-violet-300 text-[10px] font-bold transition">🎓 Docente</button>
          <button type="button" class="btn-export-eval-csv px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold transition" title="Descargar reporte evaluativo en CSV para Excel">📄 CSV</button>
        </div>
      </div>
      <div class="w-full overflow-x-auto">
        <svg viewBox="0 0 ${W} ${H}" class="w-full min-w-[540px] h-auto select-none" role="img" aria-label="Gráfico estadístico comparativo de progreso estudiado, autoevaluado, co-evaluado y docente por módulo">
          ${gridLines}
          ${barsSvg}
        </svg>
      </div>
      ${recentHtml}
    `;

    const openQuickEval = (kind) => {
      const rec = getRecommendedStudyStep();
      const targetMod = STUDY_MODULES.find(m => m.id === state.activeGuidedModId) || rec.mod;
      const targetStep = (Number.isInteger(state.activeGuidedStepIdx) && state.activeGuidedStepIdx >= 0) ? state.activeGuidedStepIdx : Math.max(0, rec.nextCheckIdx);
      closeStudyPlanModal();
      openLessonCompleteModal(targetMod, targetStep, kind);
    };
    const btnPeer = container.querySelector('.btn-quick-peer-eval');
    const btnTeacher = container.querySelector('.btn-quick-teacher-eval');
    const btnCsv = container.querySelector('.btn-export-eval-csv');
    if (btnPeer) btnPeer.addEventListener('click', () => openQuickEval('peer'));
    if (btnTeacher) btnTeacher.addEventListener('click', () => openQuickEval('teacher'));
    if (btnCsv) btnCsv.addEventListener('click', exportEvaluationsCsv);
  }

  function renderStudyNextStepCard() {
    if (!els.studyNextStepCard) return;
    const rec = getRecommendedStudyStep();
    els.studyNextStepCard.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-extrabold text-[10px] uppercase tracking-wider">🧭 Orientador Automático</span>
          <span class="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">${rec.allDone ? '¡Plan Completado!' : `Te toca: Módulo ${rec.mod.num} de ${STUDY_MODULES.length}`}</span>
        </div>
        <span class="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-300">${rec.score}% · BPM ${rec.prog.bpmAchieved}/${rec.mod.targetBpm}</span>
      </div>
      <div class="space-y-1 text-xs">
        <div class="font-extrabold text-sm text-slate-900 dark:text-white">${rec.mod.title}</div>
        <p class="text-slate-700 dark:text-slate-200"><strong>Siguiente objetivo:</strong> ${rec.nextActionText}</p>
        <p class="text-[11px] text-slate-500 dark:text-slate-400"><strong>Rutina:</strong> ${rec.mod.routine}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2 pt-1">
        <button id="btnStartRecommendedStep" type="button" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm transition">
          🚀 Continuar Paso Recomendado
        </button>
        <button id="btnEvalRecommendedStep" type="button" class="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white dark:text-slate-950 font-bold text-xs shadow-sm transition">
          🎯 Evaluar Módulo ${rec.mod.num} (${rec.mod.targetBpm} BPM)
        </button>
      </div>
    `;
    const btnStart = $('btnStartRecommendedStep');
    const btnEval = $('btnEvalRecommendedStep');
    if (btnStart) btnStart.addEventListener('click', () => startGuidedStudyStep(rec.mod.id));
    if (btnEval) btnEval.addEventListener('click', () => startModuleEvaluation(rec.mod.id));
  }

  function renderStudyPlanModal() {
    if (!els.studyModulesList) return;
    els.studyDailyMinDisplay.textContent = `${state.userProfile.goalMin || 30} min/día`;
    renderStudyNextStepCard();
    renderStudyStatsChart(els.studyStatsChartPlan);
    renderStudyStatsChart(els.studyStatsChartProfile);
    renderKeyMasteryHeatmap();

    let approvedCount = 0;
    const approvedIds = new Set();
    let totalScoreSum = 0;
    let maxBpm = 0;

    els.studyModulesList.innerHTML = STUDY_MODULES.map(mod => {
      const prog = getModuleProg(mod.id);
      const score = computeModuleScore(mod, prog);
      totalScoreSum += score;
      if (prog.bpmAchieved > maxBpm) maxBpm = prog.bpmAchieved;
      const isApproved = score >= 85;
      if (isApproved) {
        approvedCount++;
        approvedIds.add(mod.id);
      }
      const statusBadge = isApproved
        ? '<span class="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">✓ Aprobado</span>'
        : (score > 0
          ? '<span class="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold text-[10px]">En Progreso</span>'
          : '<span class="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold text-[10px]">Pendiente</span>');

      const checksHtml = mod.criteria.map((txt, cIdx) => {
        const guide = getLessonPracticeGuide(mod, cIdx);
        return `
        <div class="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300 py-1.5 border-b border-slate-100 dark:border-slate-800/70 last:border-b-0">
          <label class="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
            <input type="checkbox" data-mod-id="${mod.id}" data-check-idx="${cIdx}" ${prog.checks[cIdx] ? 'checked' : ''} class="study-check mt-0.5 w-4 h-4 accent-emerald-600 rounded shrink-0" />
            <div class="min-w-0">
              <div class="${prog.checks[cIdx] ? 'line-through text-slate-400 dark:text-slate-500' : 'font-semibold'}">${txt}</div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5"><span class="font-bold text-emerald-700 dark:text-emerald-400">Práctica:</span> ${guide.practice}</div>
            </div>
          </label>
          <button type="button" data-launch-step-mod="${mod.id}" data-launch-step-idx="${cIdx}" class="launch-step-btn shrink-0 min-h-[36px] min-w-[54px] px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 active:bg-amber-200 dark:bg-slate-800 dark:hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 text-xs font-extrabold transition touch-manipulation active:scale-95" title="Cargar esta variante ahora">▶ Ir</button>
        </div>
      `;
      }).join('');

      return `
        <div class="rounded-xl border ${isApproved ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/30 dark:bg-emerald-950/15' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-jazz-card'} p-3.5 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="w-6 h-6 rounded-lg bg-amber-500 text-white dark:text-slate-950 font-mono text-xs font-extrabold flex items-center justify-center">${mod.num}</span>
              <h3 class="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">${mod.title}</h3>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="font-mono text-xs font-extrabold text-amber-700 dark:text-amber-400">${score}%</span>
              ${statusBadge}
              <button type="button" data-launch-mod="${mod.id}" class="launch-mod-btn min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 active:scale-95 text-white dark:text-slate-950 text-xs font-bold transition touch-manipulation">▶ Practicar</button>
              <button type="button" data-eval-mod="${mod.id}" class="eval-mod-btn min-h-[34px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold transition touch-manipulation" title="Iniciar reto evaluativo Play-Along a ${mod.targetBpm} BPM">🎯 Evaluar</button>
            </div>
          </div>
          <div class="text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
            <p><strong class="text-slate-800 dark:text-slate-200">🎯 Objetivo:</strong> ${mod.goal}</p>
            <p><strong class="text-slate-800 dark:text-slate-200">🗓️ Rutina:</strong> ${mod.routine}</p>
          </div>
          <div class="pt-1.5 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span class="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Evaluación del Módulo</span>
              <label class="flex items-center gap-1.5 font-mono font-bold text-slate-700 dark:text-slate-300">
                <span>BPM logrado:</span>
                <input type="number" min="0" max="260" value="${prog.bpmAchieved}" data-bpm-mod="${mod.id}" class="study-bpm-input w-16 bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-1.5 py-0.5 text-xs text-right font-mono font-bold" />
                <span class="text-slate-400">/ ${mod.targetBpm}</span>
              </label>
            </div>
            <div class="space-y-1">${checksHtml}</div>
          </div>
        </div>
      `;
    }).join('');

    const overallPct = Math.round(totalScoreSum / STUDY_MODULES.length);
    els.studyOverallProgressText.textContent = `Progreso: ${overallPct}% (${approvedCount}/${STUDY_MODULES.length})`;
    els.studyOverallProgressBar.style.width = `${overallPct}%`;

    // Profile fields & stats
    els.userProfileName.value = state.userProfile.name || '';
    els.userProfileLevel.value = state.userProfile.level || 'Intermedio';
    els.userProfileGoalMin.value = String(state.userProfile.goalMin || 30);
    els.userProfileInstrument.value = state.userProfile.focus || 'Guitarra Jazz (Solo / Walking)';

    els.userStatsCards.innerHTML = `
      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
        <div class="text-lg font-mono font-extrabold text-amber-600 dark:text-amber-400">${overallPct}%</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">Avance</div>
      </div>
      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
        <div class="text-lg font-mono font-extrabold text-emerald-600 dark:text-emerald-400">${approvedCount}/${STUDY_MODULES.length}</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">Aprobados</div>
      </div>
      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
        <div class="text-lg font-mono font-extrabold text-orange-600 dark:text-orange-400">🔥 ${state.userProfile.streakDays || 0}d</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">Racha</div>
      </div>
      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
        <div class="text-lg font-mono font-extrabold text-rose-600 dark:text-rose-400">${state.userProfile.totalMinutes || 0}m</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">Minutos</div>
      </div>
      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
        <div class="text-lg font-mono font-extrabold text-sky-600 dark:text-sky-400">${state.userProfile.sessions || 0}</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">Sesiones</div>
      </div>
      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
        <div class="text-lg font-mono font-extrabold text-violet-600 dark:text-violet-400">${maxBpm}</div>
        <div class="text-[10px] font-bold uppercase text-slate-500">BPM Máx</div>
      </div>
    `;

    if (els.userMedalsContainer) {
      const medals = computeUserMedals(approvedIds, approvedCount);
      els.userMedalsContainer.innerHTML = medals.map(m => `
        <div class="flex items-center gap-2 p-2.5 rounded-xl border ${m.unlocked ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-500/10' : 'border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-900/40 opacity-50 grayscale'}">
          <span class="text-xl">${m.icon}</span>
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">${m.title}</div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400 truncate">${m.desc}</div>
          </div>
        </div>
      `).join('');
    }

    // Module interactions are handled via event delegation on els.studyModulesList (bound once in bindEvents for rock-solid mobile/tablet touch reliability)
  }

  function switchStudyModalTab(tab) {
    const isPlan = tab === 'plan';
    els.studyPlanTabContent.classList.toggle('hidden', !isPlan);
    els.studyProfileTabContent.classList.toggle('hidden', isPlan);
    const act = ['bg-amber-500', 'text-white', 'dark:text-slate-950', 'font-bold', 'shadow-sm'];
    const inact = ['text-slate-600', 'dark:text-slate-300', 'font-semibold'];
    els.tabModalPlan.classList.remove(...(isPlan ? inact : act));
    els.tabModalPlan.classList.add(...(isPlan ? act : inact));
    els.tabModalProfile.classList.remove(...(isPlan ? act : inact));
    els.tabModalProfile.classList.add(...(isPlan ? inact : act));
  }

  function openStudyPlanModal(tab = 'plan') {
    renderStudyPlanModal();
    switchStudyModalTab(tab);
    els.studyPlanModal.classList.remove('hidden');
  }

  function closeStudyPlanModal() {
    els.studyPlanModal.classList.add('hidden');
  }

  /* =====================================================================
     11B. PRACTICE RECORDER, 12-KEY HEATMAP, LEAD SHEET EDITOR & EXPORTS
  ===================================================================== */
  let mediaRecorder = null;
  let recChunks = [];
  let recBlobUrl = null;
  let recStream = null;

  async function togglePracticeRecording() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.stop();
      if (els.recIcon) els.recIcon.textContent = '🎙';
      if (els.recLabel) els.recLabel.textContent = 'Grabar';
      if (els.btnRecordPractice) els.btnRecordPractice.classList.remove('bg-rose-600', 'text-white', 'animate-pulse');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      window.alert('Tu navegador no soporta grabación de audio con micrófono en este contexto.');
      return;
    }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recChunks = [];
      mediaRecorder = new MediaRecorder(recStream);
      mediaRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) recChunks.push(ev.data); };
      mediaRecorder.onstop = () => {
        if (recStream) { recStream.getTracks().forEach(t => t.stop()); recStream = null; }
        const blob = new Blob(recChunks, { type: 'audio/webm' });
        if (recBlobUrl) URL.revokeObjectURL(recBlobUrl);
        recBlobUrl = URL.createObjectURL(blob);
        if (els.recAudioPlayer) els.recAudioPlayer.src = recBlobUrl;
        if (els.btnRecDownload) els.btnRecDownload.href = recBlobUrl;
        if (els.recPlaybackWrap) els.recPlaybackWrap.classList.remove('hidden');
      };
      mediaRecorder.start();
      if (els.recIcon) els.recIcon.textContent = '⏹';
      if (els.recLabel) els.recLabel.textContent = 'Grabando…';
      if (els.btnRecordPractice) els.btnRecordPractice.classList.add('bg-rose-600', 'text-white', 'animate-pulse');
    } catch (_) {
      window.alert('No se pudo acceder al micrófono. Verifica los permisos del navegador.');
    }
  }

  function clearPracticeRecording() {
    if (recBlobUrl) { URL.revokeObjectURL(recBlobUrl); recBlobUrl = null; }
    if (els.recAudioPlayer) { els.recAudioPlayer.pause(); els.recAudioPlayer.removeAttribute('src'); }
    if (els.recPlaybackWrap) els.recPlaybackWrap.classList.add('hidden');
  }

  const CIRCLE_4THS_KEYS = [0, 5, 10, 3, 8, 1, 6, 11, 4, 9, 2, 7];

  function renderKeyMasteryHeatmap() {
    if (!els.keyMasteryHeatmap) return;
    const km = (state.keyMastery && typeof state.keyMastery === 'object') ? state.keyMastery : {};
    els.keyMasteryHeatmap.innerHTML = CIRCLE_4THS_KEYS.map(pc => {
      const count = Number(km[String(pc)]) || 0;
      const cls = count >= 6
        ? 'bg-emerald-600 text-white border-emerald-700'
        : (count >= 3
            ? 'bg-emerald-100 dark:bg-emerald-500/25 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-500/40'
            : (count >= 1
                ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-500/40'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'));
      return `<button type="button" data-heatmap-key="${pc}" class="p-2 rounded-xl border text-center transition hover:scale-105 ${cls}" title="Haz clic para practicar en ${noteName(pc)}">
        <div class="font-mono font-extrabold text-sm">${noteName(pc)}</div>
        <div class="text-[10px] font-semibold opacity-85">${count} ${count === 1 ? 'coro' : 'coros'}</div>
      </button>`;
    }).join('');
    els.keyMasteryHeatmap.querySelectorAll('[data-heatmap-key]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pc = Number(btn.dataset.heatmapKey);
        if (state.mode === 'repertoire') {
          state.keyRep = pc;
          if (els.selectKeyRep) els.selectKeyRep.value = String(pc);
        } else {
          state.keyWalking = pc;
          if (els.selectKeyWalking) els.selectKeyWalking.value = String(pc);
        }
        closeStudyPlanModal();
        saveConfig();
        renderAll();
      });
    });
  }

  function practiceWeakestKey() {
    const km = (state.keyMastery && typeof state.keyMastery === 'object') ? state.keyMastery : {};
    let weakestPc = 0;
    let minCount = Infinity;
    CIRCLE_4THS_KEYS.forEach(pc => {
      const c = Number(km[String(pc)]) || 0;
      if (c < minCount) { minCount = c; weakestPc = pc; }
    });
    if (state.mode === 'repertoire') {
      state.keyRep = weakestPc;
      if (els.selectKeyRep) els.selectKeyRep.value = String(weakestPc);
    } else {
      state.keyWalking = weakestPc;
      if (els.selectKeyWalking) els.selectKeyWalking.value = String(weakestPc);
    }
    closeStudyPlanModal();
    saveConfig();
    renderAll();
  }

  let editingLsBarIdx = -1;

  function parseQuickChordToken(tok) {
    const m = tok.trim().match(/^([A-Ga-g])([#b]?)(.*)$/);
    if (!m) return null;
    const baseLetter = m[1].toUpperCase();
    const acc = m[2] || '';
    const rest = (m[3] || '').toLowerCase();
    const letterIdx = LETTERS.indexOf(baseLetter);
    if (letterIdx < 0) return null;
    const root = mod12(LETTER_PC[letterIdx] + (acc === '#' ? 1 : (acc === 'b' ? -1 : 0)));
    let quality = 'maj7';
    if (rest.includes('m7b5') || rest.includes('m7(b5)') || rest.includes('ø') || rest.includes('half')) quality = 'm7b5';
    else if (rest.includes('dim') || rest.includes('°')) quality = 'dim7';
    else if (rest.includes('alt') || rest.includes('b9') || rest.includes('#9') || rest.includes('b13')) quality = '7alt';
    else if (rest.includes('7b5') || rest.includes('7(b5)')) quality = '7b5';
    else if (rest.includes('maj') || rest.includes('Δ') || rest === '') quality = 'maj7';
    else if (rest.startsWith('m') || rest.startsWith('-')) quality = 'm7';
    else if (rest.includes('7') || rest.includes('9') || rest.includes('13')) quality = '7';
    return { root, quality };
  }

  function openLsBarEditor(barIdx) {
    const model = state.activeModel;
    if (!model || !model.baseBars[barIdx] || !els.lsBarEditorModal) return;
    editingLsBarIdx = barIdx;
    const baseBar = model.baseBars[barIdx];
    if (els.lsBarEditorTitle) els.lsBarEditorTitle.textContent = `✎ Editar Compás ${barIdx + 1} en Lead Sheet`;
    if (els.lsEditChordInput) els.lsEditChordInput.value = baseBar.map(c => c.symbol).join(' ');
    if (els.lsEditRepStart) els.lsEditRepStart.checked = Boolean(baseBar[0] && baseBar[0].repeatStart);
    if (els.lsEditRepEnd) els.lsEditRepEnd.checked = Boolean(baseBar[0] && baseBar[0].repeatEnd);
    if (els.lsEditVoltaSelect) els.lsEditVoltaSelect.value = String((baseBar[0] && baseBar[0].voltaNum) || 0);
    els.lsBarEditorModal.classList.remove('hidden');
  }

  function closeLsBarEditor() {
    editingLsBarIdx = -1;
    if (els.lsBarEditorModal) els.lsBarEditorModal.classList.add('hidden');
  }

  function saveLsBarEditor() {
    const model = state.activeModel;
    if (!model || editingLsBarIdx < 0) return;
    const rawStr = (els.lsEditChordInput ? els.lsEditChordInput.value : '').trim();
    const tokens = rawStr.split(/[\s,|]+/).filter(Boolean).slice(0, 2);
    const parsed = tokens.map(parseQuickChordToken).filter(Boolean);
    if (!parsed.length) {
      window.alert('Escribe al menos un cifrado válido (por ejemplo: Dm7, G7, CMaj7, F#m7b5).');
      return;
    }
    const repStart = Boolean(els.lsEditRepStart && els.lsEditRepStart.checked);
    const repEnd = Boolean(els.lsEditRepEnd && els.lsEditRepEnd.checked);
    const voltaNum = Number(els.lsEditVoltaSelect ? els.lsEditVoltaSelect.value : 0) || 0;

    // Clone current progression into Section 3 (Mi Progresión) if editing from Walking or Repertoire
    const newCustom = [];
    model.baseBars.forEach((bar, bIdx) => {
      if (bIdx === editingLsBarIdx) {
        const bDur = parsed.length === 2 ? 2 : 4;
        parsed.forEach((p, idx) => {
          newCustom.push({
            root: p.root,
            quality: p.quality,
            beats: bDur,
            repeatStart: idx === 0 && repStart,
            repeatEnd: idx === 0 && repEnd,
            voltaNum: idx === 0 ? voltaNum : 0,
            voltaStart: idx === 0 && voltaNum > 0,
            navTag: idx === 0 ? (voltaNum === 1 ? '1.' : (voltaNum === 2 ? '2.' : (repStart ? '|:' : (repEnd ? ':|' : '')))) : ''
          });
        });
      } else {
        bar.forEach((c, idx) => {
          newCustom.push({
            root: c.rootPc,
            quality: c.type || 'maj7',
            beats: c.beats || 4,
            isPickup: Boolean(c.isPickup),
            repeatStart: idx === 0 && Boolean(c.repeatStart),
            repeatEnd: idx === 0 && Boolean(c.repeatEnd),
            voltaNum: idx === 0 ? (c.voltaNum || 0) : 0,
            voltaStart: idx === 0 && Boolean(c.voltaStart),
            navTag: idx === 0 ? (c.navTag || '') : ''
          });
        });
      }
    });
    state.customChords = newCustom;
    state.customKeyPc = model.keyPc;
    state.mode = 'custom';
    closeLsBarEditor();
    syncControlsFromState();
    saveConfig();
    renderAll();
  }

  function printRealBookLeadSheet() {
    const model = state.activeModel;
    if (!model || !els.printSheet) return;
    if (!state.showLeadSheet) {
      state.showLeadSheet = true;
      renderLeadSheet();
    }
    const svgEl = els.leadSheetPanel ? els.leadSheetPanel.querySelector('svg') : null;
    if (!svgEl) return;
    const svgClone = svgEl.cloneNode(true);
    const ph = svgClone.querySelector('#lsPlayhead');
    const phDot = svgClone.querySelector('#lsPlayheadDot');
    if (ph) ph.remove();
    if (phDot) phDot.remove();
    const ts = getActiveTimeSig();
    els.printSheet.innerHTML = `
      <div style="font-family: Inter, system-ui, sans-serif; color: #0f172a; padding: 8px;">
        <div style="display:flex; justify-content:space-between; align-items:baseline; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 12px;">
          <div>
            <h1 style="font-size: 20px; font-weight: 800; margin: 0;">${model.title}</h1>
            <div style="font-size: 11px; color: #475569; margin-top: 2px;">Desarrollo de Acordes — Real Book Lead Sheet (${state.audioVersion === 'developed' ? 'Con Desarrollo' : 'Original'})</div>
          </div>
          <div style="font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 700; text-align:right;">
            Tono: ${noteName(model.keyPc)} · ${ts.label} · ♩=${state.bpm} BPM
          </div>
        </div>
        <div style="width:100%;">${svgClone.outerHTML}</div>
      </div>
    `;
    window.print();
  }

  function exportLeadSheetMusicXml() {
    const model = state.activeModel;
    if (!model) return;
    const isDev = state.audioVersion === 'developed';
    const bars = isDev ? model.devBars : model.baseBars;
    const ts = getActiveTimeSig();
    const seedKey = state.mode === 'repertoire' ? state.repId : (state.mode === 'walking' ? state.walkingTopic : 'custom');
    const planBars = buildMelodyPlanForBars(bars, state.melodyMode || 'guide_tones', state.guideStartNote || '3', state.style, model.keyPc, seedKey);
    const fifthsMap = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: -6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
    const fifths = fifthsMap[mod12(model.keyPc)] ?? 0;
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const xmlKind = (t) => {
      if (t.includes('m7b5')) return 'half-diminished';
      if (t.includes('dim')) return 'diminished';
      if (t.includes('maj')) return 'major-seventh';
      if (t.startsWith('m')) return 'minor-seventh';
      return 'dominant';
    };
    const splitStepAlter = (nameStr) => {
      const m = String(nameStr || 'C').match(/^([A-G])([#b]?)/);
      if (!m) return { step: 'C', alter: 0 };
      return { step: m[1], alter: m[2] === '#' ? 1 : (m[2] === 'b' ? -1 : 0) };
    };

    const div = 4; // 4 divisions per quarter note
    let measuresXml = '';
    bars.forEach((bar, bIdx) => {
      const first = bar[0] || {};
      measuresXml += `    <measure number="${bIdx + 1}">\n`;
      if (bIdx === 0) {
        measuresXml += `      <attributes><divisions>${div}</divisions><key><fifths>${fifths}</fifths></key><time><beats>${ts.num}</beats><beat-type>${ts.den}</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>\n`;
      }
      if (first.repeatStart || first.voltaStart) {
        measuresXml += `      <barline location="left">`;
        if (first.repeatStart) measuresXml += `<repeat direction="forward"/>`;
        if (first.voltaStart && first.voltaNum) measuresXml += `<ending number="${first.voltaNum}" type="start"/>`;
        measuresXml += `</barline>\n`;
      }
      bar.forEach(ch => {
        if (ch.isPickup) return;
        const rootName = (ch.symbol.match(/^[A-G][#b]?/) || [noteName(ch.rootPc, model.keyPc)])[0];
        const { step, alter } = splitStepAlter(rootName);
        measuresXml += `      <harmony><root><root-step>${step}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root><kind>${xmlKind(ch.type || 'maj7')}</kind></harmony>\n`;
      });
      const evs = planBars[bIdx] || [];
      if (!evs.length) {
        measuresXml += `      <note><rest/><duration>${Math.round(ts.quartersPerBar * div)}</duration><type>whole</type></note>\n`;
      } else {
        evs.forEach(ev => {
          const info = spelledMidiInfo(ev.midi, ev.spell);
          const { step, alter } = splitStepAlter(info.spell);
          const durTicks = Math.max(1, Math.round((ev.durBeats || 1) * div));
          const nType = ev.durBeats >= 3.5 ? 'whole' : (ev.durBeats >= 1.75 ? 'half' : (ev.durBeats < 0.75 ? 'eighth' : 'quarter'));
          measuresXml += `      <note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${info.oct}</octave></pitch><duration>${durTicks}</duration><type>${nType}</type></note>\n`;
        });
      }
      if (first.repeatEnd || (first.voltaNum && (bIdx === bars.length - 1 || !bars[bIdx + 1]?.[0]?.voltaNum || bars[bIdx + 1][0].voltaNum !== first.voltaNum))) {
        measuresXml += `      <barline location="right">`;
        if (first.voltaNum) measuresXml += `<ending number="${first.voltaNum}" type="${first.repeatEnd ? 'stop' : 'discontinue'}"/>`;
        if (first.repeatEnd) measuresXml += `<repeat direction="backward"/>`;
        measuresXml += `</barline>\n`;
      }
      measuresXml += `    </measure>\n`;
    });

    const xmlDoc = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="3.1">\n  <work><work-title>${esc(model.title)}</work-title></work>\n  <part-list><score-part id="P1"><part-name>Lead Sheet</part-name></score-part></part-list>\n  <part id="P1">\n${measuresXml}  </part>\n</score-partwise>`;
    const blob = new Blob([xmlDoc], { type: 'application/vnd.recordare.musicxml+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(model.title || 'lead-sheet').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.musicxml`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* =====================================================================
     12. INITIALIZATION
  ===================================================================== */
  function init() {
    initSplash();
    // Global iPhone / iOS Safari audio unlock on first touch/click & auto-resume after app switch or lock screen
    const handleIosUnlockGesture = () => {
      if (!iosAudioUnlocked || (audioCtx && audioCtx.state !== 'running')) {
        unlockIosAudio();
      }
    };
    ['touchstart', 'touchend', 'pointerdown', 'click'].forEach(evtName => {
      document.addEventListener(evtName, handleIosUnlockGesture, { passive: true, capture: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && audioCtx && audioCtx.state !== 'running') {
        try { audioCtx.resume().catch(() => {}); } catch (_) {}
      }
    });
    window.addEventListener('pageshow', () => {
      if (audioCtx && audioCtx.state !== 'running') {
        try { audioCtx.resume().catch(() => {}); } catch (_) {}
      }
    });
    // Register PWA Service Worker when served over http/https (auto-reload on new version)
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      let swReloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!swReloaded) {
          swReloaded = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
      }).catch(() => {});
    }
    // Default is Light Mode (isDark = false) unless user saved Dark Mode
    const savedDark = loadConfig();
    applySharedUrlParams();
    populateRepStyleControls();
    populateProgressionSelect();
    applyTheme(savedDark, false);
    syncControlsFromState();
    bindEvents();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

