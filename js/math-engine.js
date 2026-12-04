/**
 * 수식 신호등 - 수식 파서, 유효성 검사기, 2-Pass 판정 엔진, 랜덤 수식 생성기
 */

export const EQUATION_LENGTH = 9;

export const DIGIT_TILES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
export const OPERATOR_TILES = ['+', '-', '×', '÷', '^', '='];
export const ALLOWED_TILES = [...DIGIT_TILES, ...OPERATOR_TILES];
const ALLOWED_SET = new Set(ALLOWED_TILES);
const BINARY_OP_SET = new Set(['+', '-', '×', '÷', '^']);

const MAX_ABS_VALUE = 10n ** 15n;
const MAX_EXPONENT = 20n;

/**
 * 키보드 입력('*', '/')을 표시용 기호('×', '÷')로 정규화합니다.
 */
export function normalizeInput(raw) {
  return String(raw || '')
    .replace(/\s+/g, '')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷');
}

export function isAllowedTile(ch) {
  return ALLOWED_SET.has(ch);
}

// ---------- Exact BigInt Rational Arithmetic ----------

function absBig(n) {
  return n < 0n ? -n : n;
}

function gcdBig(a, b) {
  let x = absBig(a);
  let y = absBig(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function makeFrac(num, den = 1n) {
  if (den === 0n) {
    throw new EvalError('DIVISION_BY_ZERO', '0으로 나눌 수 없습니다.');
  }
  if (num === 0n) {
    return { num: 0n, den: 1n };
  }
  const sign = den < 0n ? -1n : 1n;
  const n = num * sign;
  const d = den * sign;
  const g = gcdBig(n, d);
  const rn = n / g;
  const rd = d / g;
  if (absBig(rn) > MAX_ABS_VALUE || absBig(rd) > MAX_ABS_VALUE) {
    throw new EvalError('VALUE_TOO_LARGE', '계산 결과가 너무 큽니다.');
  }
  return { num: rn, den: rd };
}

function addFrac(a, b) {
  return makeFrac(a.num * b.den + b.num * a.den, a.den * b.den);
}

function subFrac(a, b) {
  return makeFrac(a.num * b.den - b.num * a.den, a.den * b.den);
}

function mulFrac(a, b) {
  return makeFrac(a.num * b.num, a.den * b.den);
}

function divFrac(a, b) {
  if (b.num === 0n) {
    throw new EvalError('DIVISION_BY_ZERO', '0으로 나눌 수 없습니다.');
  }
  return makeFrac(a.num * b.den, a.den * b.num);
}

function powFrac(base, exp) {
  if (exp.den !== 1n) {
    throw new EvalError('NON_INTEGER_EXPONENT', '지수는 정수여야 합니다.');
  }
  const e = exp.num;
  if (e > MAX_EXPONENT || e < -MAX_EXPONENT) {
    throw new EvalError('EXPONENT_TOO_LARGE', '거듭제곱 지수가 너무 큽니다.');
  }
  if (e === 0n) {
    return makeFrac(1n, 1n);
  }
  let bNum = base.num;
  let bDen = base.den;
  let k = e;
  if (k < 0n) {
    if (bNum === 0n) {
      throw new EvalError('DIVISION_BY_ZERO', '0의 음수 거듭제곱은 불가능합니다.');
    }
    [bNum, bDen] = [bDen, bNum];
    k = -k;
  }
  let resNum = 1n;
  let resDen = 1n;
  for (let i = 0n; i < k; i++) {
    resNum *= bNum;
    resDen *= bDen;
    if (absBig(resNum) > MAX_ABS_VALUE || absBig(resDen) > MAX_ABS_VALUE) {
      throw new EvalError('VALUE_TOO_LARGE', '거듭제곱 결과가 너무 큽니다.');
    }
  }
  return makeFrac(resNum, resDen);
}

class EvalError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ---------- Tokenizer & Recursive Descent Parser ----------

function tokenizeExpression(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch >= '0' && ch <= '9') {
      let j = i;
      while (j < expr.length && expr[j] >= '0' && expr[j] <= '9') {
        j++;
      }
      const numStr = expr.slice(i, j);
      if (numStr.length > 1 && numStr[0] === '0') {
        throw new EvalError('LEADING_ZERO', '0으로 시작하는 두 자리 이상 숫자는 사용할 수 없습니다.');
      }
      tokens.push({ type: 'NUM', value: makeFrac(BigInt(numStr), 1n) });
      i = j;
      continue;
    }
    if (BINARY_OP_SET.has(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }
    throw new EvalError('INVALID_CHAR', `허용되지 않는 문자(${ch})가 포함되어 있습니다.`);
  }
  return tokens;
}

/**
 * 한쪽 변(좌변 또는 우변)을 계산합니다.
 * 우선순위: ^ (우결합) > 단항 '-' (수식 맨 앞만 허용) > ×, ÷ > +, -
 */
export function evaluateExpression(expr) {
  if (!expr || expr.length === 0) {
    throw new EvalError('EMPTY_SIDE', '등호 양쪽에 수식이 있어야 합니다.');
  }
  const tokens = tokenizeExpression(expr);
  let pos = 0;

  function peek() {
    return tokens[pos] || null;
  }

  function consume() {
    return tokens[pos++];
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok || tok.type !== 'NUM') {
      throw new EvalError('SYNTAX_ERROR', '올바른 수식 형태가 아닙니다.');
    }
    consume();
    return tok.value;
  }

  function parsePower() {
    const base = parsePrimary();
    const tok = peek();
    if (tok && tok.type === 'OP' && tok.value === '^') {
      consume();
      const exp = parsePower();
      return powFrac(base, exp);
    }
    return base;
  }

  function parseLeadingUnary() {
    // 수식 맨 앞의 단항 '-'는 허용 (예: -3+10=7, 7-10=-3)
    if (pos === 0 && peek()?.type === 'OP' && peek().value === '-') {
      consume();
      const val = parsePower();
      return makeFrac(-val.num, val.den);
    }
    return parsePower();
  }

  function parseTerm() {
    let left = pos === 0 ? parseLeadingUnary() : parsePower();
    while (peek()?.type === 'OP' && (peek().value === '×' || peek().value === '÷')) {
      const op = consume().value;
      const right = parsePower();
      left = op === '×' ? mulFrac(left, right) : divFrac(left, right);
    }
    return left;
  }

  function parseExpr() {
    let left = parseTerm();
    while (peek()?.type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parsePowerOrTermRight();
      left = op === '+' ? addFrac(left, right) : subFrac(left, right);
    }
    return left;
  }

  function parsePowerOrTermRight() {
    let left = parsePower();
    while (peek()?.type === 'OP' && (peek().value === '×' || peek().value === '÷')) {
      const op = consume().value;
      const right = parsePower();
      left = op === '×' ? mulFrac(left, right) : divFrac(left, right);
    }
    return left;
  }

  const result = parseExpr();
  if (pos !== tokens.length) {
    throw new EvalError('SYNTAX_ERROR', '연산자 배치가 올바르지 않습니다.');
  }
  return result;
}

// ---------- Public Validators & Grader ----------

/**
 * 정답 수식 유효성 검사 (9자리 + 올바른 등식 강제)
 */
export function validateSecretEquation(raw) {
  const eq = normalizeInput(raw);
  if (eq.length !== EQUATION_LENGTH) {
    return {
      valid: false,
      code: 'LENGTH',
      reason: `정확히 ${EQUATION_LENGTH}자리를 모두 채워주세요. (현재 ${eq.length}자리)`,
    };
  }
  for (const ch of eq) {
    if (!ALLOWED_SET.has(ch)) {
      return {
        valid: false,
        code: 'INVALID_CHAR',
        reason: `사용할 수 없는 기호(${ch})가 있습니다.`,
      };
    }
  }
  const eqParts = eq.split('=');
  if (eqParts.length !== 2) {
    return {
      valid: false,
      code: 'EQUALS_COUNT',
      reason: '등호(=)가 정확히 1개 포함되어야 합니다.',
    };
  }
  const [lhs, rhs] = eqParts;
  if (!lhs || !rhs) {
    return {
      valid: false,
      code: 'EMPTY_SIDE',
      reason: '등호(=) 양쪽에 모두 수식이 있어야 합니다.',
    };
  }
  try {
    const lhsVal = evaluateExpression(lhs);
    const rhsVal = evaluateExpression(rhs);
    if (lhsVal.num !== rhsVal.num || lhsVal.den !== rhsVal.den) {
      return {
        valid: false,
        code: 'NOT_EQUAL',
        reason: `좌변(${formatFrac(lhsVal)})과 우변(${formatFrac(rhsVal)})의 값이 다릅니다.`,
      };
    }
    return {
      valid: true,
      normalized: eq,
      value: formatFrac(lhsVal),
    };
  } catch (err) {
    return {
      valid: false,
      code: err.code || 'SYNTAX_ERROR',
      reason: err.message || '올바른 수식이 아닙니다.',
    };
  }
}

/**
 * 추리 입력 유효성 검사 (자유 제출: 9자리 + 허용 문자만 확인)
 */
export function validateGuessInput(raw) {
  const guess = normalizeInput(raw);
  if (guess.length !== EQUATION_LENGTH) {
    return {
      valid: false,
      code: 'LENGTH',
      reason: `${EQUATION_LENGTH}자리를 모두 입력해주세요.`,
    };
  }
  for (const ch of guess) {
    if (!ALLOWED_SET.has(ch)) {
      return {
        valid: false,
        code: 'INVALID_CHAR',
        reason: `사용할 수 없는 기호(${ch})가 있습니다.`,
      };
    }
  }
  return { valid: true, normalized: guess };
}

function formatFrac(f) {
  if (f.den === 1n) return f.num.toString();
  const approx = Number(f.num) / Number(f.den);
  if (Number.isFinite(approx)) {
    return `${f.num}/${f.den} (약 ${Number(approx.toFixed(2))})`;
  }
  return `${f.num}/${f.den}`;
}

/**
 * 2-Pass 색깔 판정 알고리즘
 * - 1차: 위치와 문자가 같으면 green 확정 후 정답 문자 풀에서 차감
 * - 2차: 남은 문자 풀에 존재하면 yellow, 없으면 red
 */
export function gradeGuess(secretRaw, guessRaw) {
  const secret = normalizeInput(secretRaw);
  const guess = normalizeInput(guessRaw);
  if (secret.length !== EQUATION_LENGTH || guess.length !== EQUATION_LENGTH) {
    throw new Error('정답과 추리는 모두 9자리여야 합니다.');
  }

  const colors = new Array(EQUATION_LENGTH).fill('red');
  const remaining = Object.create(null);

  for (let i = 0; i < EQUATION_LENGTH; i++) {
    if (guess[i] === secret[i]) {
      colors[i] = 'green';
    } else {
      const ch = secret[i];
      remaining[ch] = (remaining[ch] || 0) + 1;
    }
  }

  let solved = true;
  for (let i = 0; i < EQUATION_LENGTH; i++) {
    if (colors[i] === 'green') continue;
    solved = false;
    const ch = guess[i];
    if (remaining[ch] > 0) {
      colors[i] = 'yellow';
      remaining[ch]--;
    }
  }

  return { colors, solved };
}

// ---------- Random Valid 9-Char Equation Generator ----------

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(arr) {
  return arr[randInt(0, arr.length - 1)];
}

/**
 * 다양한 연산자(+, -, ×, ÷, ^)가 섞인 유효한 9자리 수식을 무작위로 생성합니다.
 */
export function generateRandomEquation() {
  const templates = [
    // A ^ B ± C = D  (예: 10^2-3=97)
    () => {
      const a = randInt(2, 19);
      const b = randInt(2, 3);
      const c = randInt(1, 99);
      const op = pickRandom(['+', '-']);
      const val = op === '+' ? a ** b + c : a ** b - c;
      return `${a}^${b}${op}${c}=${val}`;
    },
    // A × B ± C = D  (예: 12×8-19=77)
    () => {
      const a = randInt(2, 25);
      const b = randInt(2, 19);
      const c = randInt(1, 50);
      const op = pickRandom(['+', '-']);
      const val = op === '+' ? a * b + c : a * b - c;
      return `${a}×${b}${op}${c}=${val}`;
    },
    // D = A × B ± C  (예: 45=9×2+27)
    () => {
      const a = randInt(2, 15);
      const b = randInt(2, 12);
      const c = randInt(1, 49);
      const op = pickRandom(['+', '-']);
      const val = op === '+' ? a * b + c : a * b - c;
      return `${val}=${a}×${b}${op}${c}`;
    },
    // A ÷ B ± C = D  (정수 나눗셈)
    () => {
      const b = randInt(2, 15);
      const q = randInt(2, 25);
      const a = b * q;
      const c = randInt(1, 50);
      const op = pickRandom(['+', '-']);
      const val = op === '+' ? q + c : q - c;
      return `${a}÷${b}${op}${c}=${val}`;
    },
    // A + B - C = D  (세 항 덧뺄셈)
    () => {
      const a = randInt(10, 99);
      const b = randInt(10, 99);
      const c = randInt(1, 99);
      const op1 = pickRandom(['+', '-']);
      const op2 = pickRandom(['+', '-']);
      const mid = op1 === '+' ? a + b : a - b;
      const val = op2 === '+' ? mid + c : mid - c;
      return `${a}${op1}${b}${op2}${c}=${val}`;
    },
    // A × B = C × D  (예: 12×15=180 or 18×4=9×8)
    () => {
      const a = randInt(10, 99);
      const b = randInt(10, 99);
      return `${a}×${b}=${a * b}`;
    },
  ];

  for (let attempt = 0; attempt < 400; attempt++) {
    const candidate = pickRandom(templates)();
    if (candidate.length === EQUATION_LENGTH) {
      const res = validateSecretEquation(candidate);
      if (res.valid) return res.normalized;
    }
  }
  return '10^2-3=97';
}
