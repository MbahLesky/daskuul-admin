export interface Rational {
  readonly num: bigint;
  readonly den: bigint;
}

export type NumericInput = number | string | Rational;

export const DISPLAY_DASH = '—';

function absBigInt(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function gcd(a: bigint, b: bigint): bigint {
  let x = absBigInt(a);
  let y = absBigInt(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function makeRational(num: bigint, den: bigint): Rational {
  if (den === 0n) {
    throw new RangeError('Rational denominator cannot be zero.');
  }
  const sign = den < 0n ? -1n : 1n;
  const normalizedNum = num * sign;
  const normalizedDen = den * sign;
  if (normalizedNum === 0n) {
    return { num: 0n, den: 1n };
  }
  const divisor = gcd(normalizedNum, normalizedDen);
  return {
    num: normalizedNum / divisor,
    den: normalizedDen / divisor,
  };
}

export function isRational(value: unknown): value is Rational {
  return (
    typeof value === 'object' &&
    value !== null &&
    'num' in value &&
    'den' in value &&
    typeof (value as Rational).num === 'bigint' &&
    typeof (value as Rational).den === 'bigint'
  );
}

function parseDecimalString(raw: string): Rational {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new RangeError('Cannot parse empty string as a rational number.');
  }

  const match = /^([+-])?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(trimmed);
  if (!match) {
    throw new RangeError(`Invalid numeric string: "${raw}"`);
  }

  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = match[2] ?? '0';
  const fracPart = match[3] ?? '';
  const exp = match[4] ? Number.parseInt(match[4], 10) : 0;

  const digits = BigInt(intPart + fracPart);
  const netExp = exp - fracPart.length;

  if (netExp >= 0) {
    return makeRational(sign * digits * 10n ** BigInt(netExp), 1n);
  }
  return makeRational(sign * digits, 10n ** BigInt(-netExp));
}

export function toRational(value: NumericInput): Rational {
  if (isRational(value)) {
    return makeRational(value.num, value.den);
  }
  if (typeof value === 'string') {
    return parseDecimalString(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError(`Expected finite number, received ${String(value)}`);
    }
    if (Object.is(value, -0)) {
      return { num: 0n, den: 1n };
    }
    return parseDecimalString(String(value));
  }
  throw new TypeError(`Unsupported numeric input: ${String(value)}`);
}

export function add(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function sub(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function mul(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.num, a.den * b.den);
}

export function div(a: Rational, b: Rational): Rational {
  if (b.num === 0n) {
    throw new RangeError('Division by zero in rational arithmetic.');
  }
  return makeRational(a.num * b.den, a.den * b.num);
}

export function compare(a: Rational, b: Rational): -1 | 0 | 1 {
  const lhs = a.num * b.den;
  const rhs = b.num * a.den;
  if (lhs < rhs) return -1;
  if (lhs > rhs) return 1;
  return 0;
}

export function equals(a: Rational, b: Rational): boolean {
  return compare(a, b) === 0;
}

/**
 * Exact half-up rounding to integer units scaled by 10^decimals.
 * For non-negative values (all school marks), exact half (.5) rounds away from zero (+1).
 * For negative values, exact half (-0.5) rounds toward +infinity (standard mathematical half-up).
 */
export function roundToScaledInt(value: NumericInput, decimals = 2): bigint {
  if (!Number.isInteger(decimals) || decimals < 0) {
    throw new RangeError(`decimals must be a non-negative integer, received ${decimals}`);
  }
  const r = toRational(value);
  const scale = 10n ** BigInt(decimals);
  const scaledNum = r.num * scale;
  const den = r.den;

  if (scaledNum >= 0n) {
    const q = scaledNum / den;
    const rem = scaledNum % den;
    return rem * 2n >= den ? q + 1n : q;
  }

  // Standard half-up for negative values: floor(x + 0.5)
  const absScaled = -scaledNum;
  const q = absScaled / den;
  const rem = absScaled % den;
  return rem * 2n > den ? -(q + 1n) : -q;
}

export function formatScaledInt(units: bigint, decimals = 2): string {
  const negative = units < 0n;
  const absUnits = negative ? -units : units;
  if (decimals === 0) {
    return `${negative ? '-' : ''}${absUnits.toString()}`;
  }
  const scale = 10n ** BigInt(decimals);
  const whole = absUnits / scale;
  const frac = (absUnits % scale).toString().padStart(decimals, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`;
}

export function roundHalfUp(value: NumericInput, decimals = 2): number {
  const units = roundToScaledInt(value, decimals);
  return Number(formatScaledInt(units, decimals));
}

export function formatDecimal(
  value: NumericInput | null,
  decimals = 2,
  dash: string = DISPLAY_DASH
): string {
  if (value === null) {
    return dash;
  }
  return formatScaledInt(roundToScaledInt(value, decimals), decimals);
}
