import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateExpression,
  generateRandomEquation,
  gradeGuess,
  validateGuessInput,
  validateSecretEquation,
} from '../games/equation-traffic-light/js/math-engine.js';

test('validates correct 9-character equations', () => {
  const validCases = [
    '10^2-3=97',
    '45=9×2+27',
    '100-23=77',
    '10*20=200', // * -> × 정규화
    '0+123=123', // 단일 0 허용
    '-10+25=15', // 좌변 앞 단항 마이너스
    '12-25=-13', // 우변 앞 단항 마이너스
    '2^3^2=512', // 우결합 거듭제곱: 2^(3^2) = 512
    '1÷3×3=0+1', // 정확한 유리수 연산 (부동소수점 오차 없음)
  ];

  for (const eq of validCases) {
    const res = validateSecretEquation(eq);
    assert.equal(res.valid, true, `Expected valid for ${eq}, got: ${res.reason}`);
  }
});

test('rejects invalid secret equations with clear errors', () => {
  const invalidCases = [
    ['1+1=2', 'LENGTH'],
    ['10^2-3=970', 'LENGTH'],
    ['10+20+300', 'EQUALS_COUNT'],
    ['1+2=3=1+2', 'EQUALS_COUNT'],
    ['=12345678', 'EMPTY_SIDE'],
    ['12345678=', 'EMPTY_SIDE'],
    ['10+20=310', 'NOT_EQUAL'],
    ['05+10=150', 'LEADING_ZERO'],
    ['10÷0+5=15', 'DIVISION_BY_ZERO'],
    ['10+-2=800', 'SYNTAX_ERROR'],
    ['10+20=30a', 'INVALID_CHAR'],
    ['2^2^3=100', 'NOT_EQUAL'],
    ['2^2^5=100', 'EXPONENT_TOO_LARGE'],
  ];

  for (const [eq, expectedCode] of invalidCases) {
    const res = validateSecretEquation(eq);
    assert.equal(res.valid, false, `Expected invalid for ${eq}`);
    assert.equal(res.code, expectedCode, `Unexpected code for ${eq}: ${res.code}`);
  }
});

test('allows free-form 9-character guesses for probing', () => {
  assert.equal(validateGuessInput('+×÷^01=45').valid, true);
  assert.equal(validateGuessInput('0+×÷-^=53').valid, true);
  assert.equal(validateGuessInput('10*20=200').valid, true);
  assert.equal(validateGuessInput('12345678').valid, false);
  assert.equal(validateGuessInput('12345678a').valid, false);
});

test('grades guesses with 2-pass Wordle/traffic-light rules matching screenshot cases', () => {
  const r1 = gradeGuess('10^2-3=97', '+×÷^01=45');
  assert.equal(r1.solved, false);
  assert.deepEqual(r1.colors, [
    'red',
    'red',
    'red',
    'yellow',
    'yellow',
    'yellow',
    'green',
    'red',
    'red',
  ]);

  const r2 = gradeGuess('10^2-3=97', '100-23=77');
  assert.equal(r2.solved, false);
  assert.deepEqual(r2.colors, [
    'green',
    'green',
    'red',
    'yellow',
    'yellow',
    'green',
    'green',
    'red',
    'green',
  ]);

  const r3 = gradeGuess('10^2-3=97', '10^2-3=97');
  assert.equal(r3.solved, true);
  assert.deepEqual(r3.colors, new Array(9).fill('green'));

  const r4 = gradeGuess('45=9×2+27', '0+×÷-^=53');
  assert.equal(r4.solved, false);
  assert.deepEqual(r4.colors, [
    'red',
    'yellow',
    'yellow',
    'red',
    'red',
    'red',
    'yellow',
    'yellow',
    'red',
  ]);

  const r5 = gradeGuess('45=9×2+27', '51=24×8+7');
  assert.equal(r5.solved, false);
  assert.deepEqual(r5.colors, [
    'yellow',
    'red',
    'green',
    'yellow',
    'yellow',
    'yellow',
    'red',
    'yellow',
    'green',
  ]);
});

test('evaluateExpression respects precedence ^ > ×,÷ > +,-', () => {
  const val = evaluateExpression('2+3×2^2');
  assert.equal(val.num, 14n);
  assert.equal(val.den, 1n);
});

test('generateRandomEquation consistently generates valid 9-char equations', () => {
  for (let i = 0; i < 50; i++) {
    const eq = generateRandomEquation();
    const res = validateSecretEquation(eq);
    assert.equal(res.valid, true, `Generated invalid equation: ${eq} (${res.reason})`);
  }
});
