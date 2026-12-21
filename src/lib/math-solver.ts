export interface MathSolveOutput {
  ok: boolean;
  normalized: string;
  latexInput: string;
  resultText: string;
  latexResult: string;
  steps: string[];
  error?: string;
}

type Token =
  | { kind: "num"; value: number }
  | { kind: "ident"; value: string }
  | { kind: "op"; value: string }
  | { kind: "lparen" }
  | { kind: "rparen" }
  | { kind: "percent" }
  | { kind: "bang" };

interface Poly {
  // coefficients for c0 + c1*x + c2*x^2
  c0: number;
  c1: number;
  c2: number;
}

const FUNCTION_NAMES = new Set(["sqrt", "abs", "sin", "cos", "tan", "log", "ln"]);
const CONST_NAMES = new Set(["pi", "e"]);

export function cleanMathOcrText(raw: string): string {
  let s = raw
    .replace(/\r?\n/g, " ")
    .replace(/\u00d7/g, "*")
    .replace(/\u00f7/g, "/")
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/\u00b2/g, "^2")
    .replace(/\u00b3/g, "^3")
    .replace(/\u221a\s*\(/g, "sqrt(")
    .replace(/\u221a\s*([a-zA-Z0-9.]+)/g, "sqrt($1)")
    .replace(/\u03c0/g, "pi")
    .replace(/,/g, "")
    .trim();

  // Common OCR swaps adjacent to digits/operators
  s = s.replace(/(?<=[\d+\-*/^(=])O(?=[\d+\-*/^)=.]|$)/g, "0");
  s = s.replace(/(?<=^|[\s+\-*/^(=])O(?=[\d.])/g, "0");
  s = s.replace(/(?<=[\d])[lI](?=[\d+\-*/^)=.]|$)/g, "1");
  s = s.replace(/\s*=\s*\?\s*$/g, "");
  s = s.replace(/\s*\?\s*$/g, "");
  // "15% of 240" -> "(15/100)*240"
  s = s.replace(/(\d+(?:\.\d+)?)\s*%\s+of\s+/gi, "($1/100)*");
  // Normalize "X = " trailing equals
  s = s.replace(/=\s*$/, "");
  return s.replace(/\s+/g, " ").trim();
}

export function looksLikeMathExpression(text: string): boolean {
  const norm = cleanMathOcrText(text);
  if (!norm || norm.length > 160) return false;
  const hasDigit = /\d/.test(norm);
  const hasOpOrFn = /[+\-*/^=]|sqrt|sin|cos|tan|log|ln/i.test(norm);
  return hasDigit && hasOpOrFn;
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/\d/.test(ch) || (ch === "." && /\d/.test(input[i + 1] ?? ""))) {
      const start = i;
      i += 1;
      while (i < input.length && /[\d.]/.test(input[i])) i += 1;
      const value = Number.parseFloat(input.slice(start, i));
      if (!Number.isFinite(value)) throw new Error("Invalid number.");
      tokens.push({ kind: "num", value });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      const start = i;
      i += 1;
      while (i < input.length && /[a-zA-Z]/.test(input[i])) i += 1;
      const word = input.slice(start, i).toLowerCase();
      if (FUNCTION_NAMES.has(word) || CONST_NAMES.has(word)) {
        tokens.push({ kind: "ident", value: word });
      } else {
        // Split implicit single-letter factors like "xy" -> "x", "y"
        for (const letter of word) {
          tokens.push({ kind: "ident", value: letter });
        }
      }
      continue;
    }
    if (ch === "(" || ch === "[") {
      tokens.push({ kind: "lparen" });
      i += 1;
      continue;
    }
    if (ch === ")" || ch === "]") {
      tokens.push({ kind: "rparen" });
      i += 1;
      continue;
    }
    if (ch === "%") {
      tokens.push({ kind: "percent" });
      i += 1;
      continue;
    }
    if (ch === "!") {
      tokens.push({ kind: "bang" });
      i += 1;
      continue;
    }
    if ("+-*/^".includes(ch)) {
      tokens.push({ kind: "op", value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unsupported character "${ch}".`);
  }

  // Insert implicit multiplication tokens
  const withMul: Token[] = [];
  for (let k = 0; k < tokens.length; k += 1) {
    const cur = tokens[k];
    if (k > 0) {
      const prev = tokens[k - 1];
      const prevEndsAtom =
        prev.kind === "num" ||
        prev.kind === "rparen" ||
        prev.kind === "percent" ||
        prev.kind === "bang" ||
        (prev.kind === "ident" && !FUNCTION_NAMES.has(prev.value));
      const curStartsAtom =
        cur.kind === "num" || cur.kind === "lparen" || cur.kind === "ident";
      if (prevEndsAtom && curStartsAtom) {
        withMul.push({ kind: "op", value: "*" });
      }
    }
    withMul.push(cur);
  }
  return withMul;
}

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || Math.floor(n) !== n) {
    throw new Error("Factorial requires a non-negative integer.");
  }
  if (n > 170) throw new Error("Factorial value is too large.");
  let out = 1;
  for (let i = 2; i <= n; i += 1) out *= i;
  return out;
}

function roundClean(val: number): number {
  if (Math.abs(val) < 1e-11) return 0;
  return Math.round(val * 1e9) / 1e9;
}

function formatNumber(val: number): string {
  const r = roundClean(val);
  if (Number.isInteger(r)) return String(r);
  return Number(r.toFixed(6)).toString();
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function toSimpleFraction(val: number): { num: number; den: number } | null {
  if (!Number.isFinite(val)) return null;
  const r = roundClean(val);
  if (Number.isInteger(r)) return null;
  const sign = r < 0 ? -1 : 1;
  const absVal = Math.abs(r);
  let bestNum = 1;
  let bestDen = 1;
  let bestErr = Infinity;
  for (let den = 2; den <= 1000; den += 1) {
    const num = Math.round(absVal * den);
    const err = Math.abs(absVal - num / den);
    if (err < bestErr) {
      bestErr = err;
      bestNum = num;
      bestDen = den;
      if (err < 1e-9) break;
    }
  }
  if (bestErr < 1e-7 && bestDen > 1) {
    const g = gcd(bestNum, bestDen);
    return { num: sign * (bestNum / g), den: bestDen / g };
  }
  return null;
}

function evalFunction(name: string, arg: number): number {
  switch (name) {
    case "sqrt":
      if (arg < 0) throw new Error("Square root of a negative number.");
      return Math.sqrt(arg);
    case "abs":
      return Math.abs(arg);
    case "sin":
      return Math.sin((arg * Math.PI) / 180);
    case "cos":
      return Math.cos((arg * Math.PI) / 180);
    case "tan":
      return Math.tan((arg * Math.PI) / 180);
    case "log":
      if (arg <= 0) throw new Error("Logarithm requires a positive value.");
      return Math.log10(arg);
    case "ln":
      if (arg <= 0) throw new Error("Natural log requires a positive value.");
      return Math.log(arg);
    default:
      throw new Error(`Unknown function "${name}".`);
  }
}

function polyAdd(a: Poly, b: Poly): Poly {
  return { c0: a.c0 + b.c0, c1: a.c1 + b.c1, c2: a.c2 + b.c2 };
}

function polySub(a: Poly, b: Poly): Poly {
  return { c0: a.c0 - b.c0, c1: a.c1 - b.c1, c2: a.c2 - b.c2 };
}

function polyMul(a: Poly, b: Poly): Poly {
  const degA = Math.abs(a.c2) > 1e-11 ? 2 : Math.abs(a.c1) > 1e-11 ? 1 : 0;
  const degB = Math.abs(b.c2) > 1e-11 ? 2 : Math.abs(b.c1) > 1e-11 ? 1 : 0;
  if (degA + degB > 2) {
    throw new Error("Supports up to quadratic (degree 2) equations.");
  }
  return {
    c0: a.c0 * b.c0,
    c1: a.c0 * b.c1 + a.c1 * b.c0,
    c2: a.c0 * b.c2 + a.c1 * b.c1 + a.c2 * b.c0,
  };
}

function isConstPoly(p: Poly): boolean {
  return Math.abs(p.c1) < 1e-11 && Math.abs(p.c2) < 1e-11;
}

function parsePolynomial(tokens: Token[], variable: string | null): Poly {
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): Poly => {
    let left = parseTerm();
    while (peek()?.kind === "op" && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === "+" ? polyAdd(left, right) : polySub(left, right);
    }
    return left;
  };

  const parseTerm = (): Poly => {
    let left = parseUnary();
    while (peek()?.kind === "op" && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary();
      if (op === "*") {
        left = polyMul(left, right);
      } else {
        if (!isConstPoly(right)) {
          throw new Error("Cannot divide by a variable expression yet.");
        }
        if (Math.abs(right.c0) < 1e-12) throw new Error("Division by zero.");
        left = {
          c0: left.c0 / right.c0,
          c1: left.c1 / right.c0,
          c2: left.c2 / right.c0,
        };
      }
    }
    return left;
  };

  const parseUnary = (): Poly => {
    const t = peek();
    if (t?.kind === "op" && (t.value === "+" || t.value === "-")) {
      consume();
      const val = parseUnary();
      return t.value === "-"
        ? { c0: -val.c0, c1: -val.c1, c2: -val.c2 }
        : val;
    }
    return parsePower();
  };

  const parsePower = (): Poly => {
    const base = parsePostfix();
    if (peek()?.kind === "op" && (peek() as { value: string }).value === "^") {
      consume();
      const exp = parseUnary();
      if (!isConstPoly(exp)) {
        throw new Error("Variable exponents are not supported.");
      }
      if (isConstPoly(base)) {
        return { c0: Math.pow(base.c0, exp.c0), c1: 0, c2: 0 };
      }
      if (Math.abs(exp.c0 - 2) < 1e-9) {
        return polyMul(base, base);
      }
      if (Math.abs(exp.c0 - 1) < 1e-9) {
        return base;
      }
      if (Math.abs(exp.c0) < 1e-9) {
        return { c0: 1, c1: 0, c2: 0 };
      }
      throw new Error("Supports up to quadratic (power of 2) equations.");
    }
    return base;
  };

  const parsePostfix = (): Poly => {
    let val = parsePrimary();
    while (peek()?.kind === "percent" || peek()?.kind === "bang") {
      const tk = consume();
      if (!isConstPoly(val)) {
        throw new Error("Cannot apply % or ! to a variable.");
      }
      if (tk.kind === "percent") {
        val = { c0: val.c0 / 100, c1: 0, c2: 0 };
      } else {
        val = { c0: factorial(val.c0), c1: 0, c2: 0 };
      }
    }
    return val;
  };

  const parsePrimary = (): Poly => {
    const t = peek();
    if (!t) throw new Error("Unexpected end of expression.");
    if (t.kind === "num") {
      consume();
      return { c0: t.value, c1: 0, c2: 0 };
    }
    if (t.kind === "lparen") {
      consume();
      const inner = parseExpr();
      if (peek()?.kind !== "rparen") throw new Error("Missing closing parenthesis.");
      consume();
      return inner;
    }
    if (t.kind === "ident") {
      consume();
      if (t.value === "pi") return { c0: Math.PI, c1: 0, c2: 0 };
      if (t.value === "e") return { c0: Math.E, c1: 0, c2: 0 };
      if (FUNCTION_NAMES.has(t.value)) {
        if (peek()?.kind !== "lparen") {
          throw new Error(`Expected "(" after ${t.value}.`);
        }
        consume();
        const arg = parseExpr();
        if (peek()?.kind !== "rparen") throw new Error("Missing closing parenthesis.");
        consume();
        if (!isConstPoly(arg)) {
          throw new Error(`Cannot apply ${t.value}() to a variable.`);
        }
        return { c0: evalFunction(t.value, arg.c0), c1: 0, c2: 0 };
      }
      if (variable && t.value === variable) {
        return { c0: 0, c1: 1, c2: 0 };
      }
      throw new Error(`Unknown variable "${t.value}".`);
    }
    throw new Error("Could not parse expression.");
  };

  const res = parseExpr();
  if (pos < tokens.length) {
    throw new Error("Unexpected extra input.");
  }
  return res;
}

function expressionToLatex(norm: string): string {
  return norm
    .replace(/\*/g, " \\cdot ")
    .replace(/sqrt\(([^)]+)\)/gi, "\\sqrt{$1}")
    .replace(/\bpi\b/gi, "\\pi ")
    .replace(/\^(\d+)/g, "^{$1}")
    .replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g, "\\frac{$1}{$2}");
}

function formatRootValue(val: number): { text: string; latex: string } {
  const frac = toSimpleFraction(val);
  const dec = formatNumber(val);
  if (frac) {
    return {
      text: `${frac.num}/${frac.den} (${dec})`,
      latex: `\\frac{${frac.num}}{${frac.den}} \\approx ${dec}`,
    };
  }
  return { text: dec, latex: dec };
}

export function solveMathText(raw: string): MathSolveOutput {
  const normalized = cleanMathOcrText(raw);
  if (!normalized) {
    return {
      ok: false,
      normalized: "",
      latexInput: "",
      resultText: "",
      latexResult: "",
      steps: [],
      error: "Type or scan an expression like 2x + 5 = 17 or 3/4 + 2/5.",
    };
  }

  try {
    if (normalized.includes("=")) {
      const parts = normalized.split("=").map((p) => p.trim());
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error("Enter a single equation with one '=' sign.");
      }
      const leftTokens = tokenize(parts[0]);
      const rightTokens = tokenize(parts[1]);
      const vars = new Set<string>();
      for (const tk of [...leftTokens, ...rightTokens]) {
        if (tk.kind === "ident" && !FUNCTION_NAMES.has(tk.value) && !CONST_NAMES.has(tk.value)) {
          vars.add(tk.value);
        }
      }

      if (vars.size === 0) {
        const lv = parsePolynomial(leftTokens, null).c0;
        const rv = parsePolynomial(rightTokens, null).c0;
        const equal = Math.abs(lv - rv) < 1e-8;
        return {
          ok: true,
          normalized,
          latexInput: `${expressionToLatex(parts[0])} = ${expressionToLatex(parts[1])}`,
          resultText: equal ? "True" : `False (${formatNumber(lv)} != ${formatNumber(rv)})`,
          latexResult: equal
            ? "\\text{True}"
            : `\\text{False } (${formatNumber(lv)} \\neq ${formatNumber(rv)})`,
          steps: [
            `Left side evaluates to ${formatNumber(lv)}`,
            `Right side evaluates to ${formatNumber(rv)}`,
          ],
        };
      }

      if (vars.size > 1) {
        throw new Error(`Supports one variable at a time (found: ${Array.from(vars).join(", ")}).`);
      }

      const v = Array.from(vars)[0];
      const lp = parsePolynomial(leftTokens, v);
      const rp = parsePolynomial(rightTokens, v);
      const eq = polySub(lp, rp); // a*v^2 + b*v + c = 0
      const a = roundClean(eq.c2);
      const b = roundClean(eq.c1);
      const c = roundClean(eq.c0);
      const latexInput = `${expressionToLatex(parts[0])} = ${expressionToLatex(parts[1])}`;

      if (Math.abs(a) < 1e-10) {
        if (Math.abs(b) < 1e-10) {
          const infinite = Math.abs(c) < 1e-10;
          return {
            ok: true,
            normalized,
            latexInput,
            resultText: infinite ? "All real numbers" : "No solution",
            latexResult: infinite ? "\\text{All real numbers}" : "\\text{No solution}",
            steps: ["Variable cancels out on both sides."],
          };
        }
        const sol = -c / b;
        const fmt = formatRootValue(sol);
        return {
          ok: true,
          normalized,
          latexInput,
          resultText: `${v} = ${fmt.text}`,
          latexResult: `${v} = ${fmt.latex}`,
          steps: [
            `Rearrange to ${formatNumber(b)}${v} + (${formatNumber(c)}) = 0`,
            `Divide ${formatNumber(-c)} by ${formatNumber(b)}`,
            `${v} = ${fmt.text}`,
          ],
        };
      }

      // Quadratic: a*v^2 + b*v + c = 0
      const disc = roundClean(b * b - 4 * a * c);
      if (disc < -1e-10) {
        const realPart = formatNumber(-b / (2 * a));
        const imagPart = formatNumber(Math.sqrt(-disc) / Math.abs(2 * a));
        return {
          ok: true,
          normalized,
          latexInput,
          resultText: `${v} = ${realPart} +- ${imagPart}i`,
          latexResult: `${v} = ${realPart} \\pm ${imagPart}i`,
          steps: [
            `Standard form: ${formatNumber(a)}${v}^2 + (${formatNumber(b)})${v} + (${formatNumber(c)}) = 0`,
            `Discriminant D = ${formatNumber(disc)} (complex roots)`,
          ],
        };
      }

      if (Math.abs(disc) <= 1e-10) {
        const root = -b / (2 * a);
        const fmt = formatRootValue(root);
        return {
          ok: true,
          normalized,
          latexInput,
          resultText: `${v} = ${fmt.text}`,
          latexResult: `${v} = ${fmt.latex}`,
          steps: [
            `Standard form: ${formatNumber(a)}${v}^2 + (${formatNumber(b)})${v} + (${formatNumber(c)}) = 0`,
            `Discriminant D = 0 (one repeated real root)`,
            `${v} = ${fmt.text}`,
          ],
        };
      }

      const sqrtD = Math.sqrt(disc);
      const r1 = (-b - sqrtD) / (2 * a);
      const r2 = (-b + sqrtD) / (2 * a);
      const sorted = [r1, r2].sort((x, y) => x - y);
      const f1 = formatRootValue(sorted[0]);
      const f2 = formatRootValue(sorted[1]);
      return {
        ok: true,
        normalized,
        latexInput,
        resultText: `${v} = ${f1.text},  ${f2.text}`,
        latexResult: `${v}_1 = ${f1.latex},\\quad ${v}_2 = ${f2.latex}`,
        steps: [
          `Standard form: ${formatNumber(a)}${v}^2 + (${formatNumber(b)})${v} + (${formatNumber(c)}) = 0`,
          `Discriminant D = b^2 - 4ac = ${formatNumber(disc)}`,
          `Apply quadratic formula to find both roots`,
        ],
      };
    }

    const tokens = tokenize(normalized);
    const poly = parsePolynomial(tokens, null);
    if (!Number.isFinite(poly.c0)) {
      throw new Error("Result is undefined.");
    }
    const fmt = formatRootValue(poly.c0);
    return {
      ok: true,
      normalized,
      latexInput: expressionToLatex(normalized),
      resultText: fmt.text,
      latexResult: fmt.latex,
      steps: [`Evaluated ${normalized}`, `Result = ${fmt.text}`],
    };
  } catch (err) {
    return {
      ok: false,
      normalized,
      latexInput: expressionToLatex(normalized),
      resultText: "",
      latexResult: "",
      steps: [],
      error: err instanceof Error ? err.message : "Could not solve expression.",
    };
  }
}
