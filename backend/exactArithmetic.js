const precedence = { '+': 1, '-': 1, '*': 2, '/': 2 };
const decimal = /^\d+(?:\.\d+)?$/;

export function parseArithmeticExpression(expression) {
  if (typeof expression !== 'string' || expression.length > 160) return null;
  const tokens = expression.match(/\d+(?:\.\d+)?|[()+*/-]/g);
  if (!tokens || tokens.join('') !== expression.replace(/[ \t]/g, '')) return null;

  let index = 0;
  function read(minimum) {
    const sign = tokens[index] === '-' || tokens[index] === '+' ? tokens[index++] : null;
    const token = tokens[index++];
    let tree;
    if (token === '(') {
      tree = read(1);
      if (tokens[index++] !== ')') throw new SyntaxError('MISSING_CLOSING_PARENTHESIS');
    } else if (decimal.test(token ?? '')) {
      tree = token;
    } else {
      throw new SyntaxError('MISSING_ARITHMETIC_OPERAND');
    }
    if (sign === '-') tree = ['-', tree];
    while ((precedence[tokens[index]] ?? 0) >= minimum) {
      const operator = tokens[index++];
      tree = [operator, tree, read(precedence[operator] + 1)];
    }
    return tree;
  }

  try {
    const tree = read(1);
    return index === tokens.length ? tree : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function reduce(numerator, denominator) {
  if (denominator === 0n) throw new RangeError('DIVISION_BY_ZERO');
  if (denominator < 0n) [numerator, denominator] = [-numerator, -denominator];
  let a = numerator < 0n ? -numerator : numerator;
  let b = denominator;
  while (b !== 0n) [a, b] = [b, a % b];
  return [numerator / a, denominator / a];
}

function calculate(tree) {
  if (typeof tree === 'string') {
    const [integer, fraction = ''] = tree.split('.');
    return reduce(BigInt(integer + fraction), 10n ** BigInt(fraction.length));
  }
  const [operator, left, right] = tree;
  const [a, b] = calculate(left);
  if (right === undefined) return [-a, b];
  const [c, d] = calculate(right);
  switch (operator) {
    case '+': return reduce(a * d + c * b, b * d);
    case '-': return reduce(a * d - c * b, b * d);
    case '*': return reduce(a * c, b * d);
    case '/': return reduce(a * d, b * c);
  }
}

export function evaluateArithmeticExpression(expression) {
  const tree = parseArithmeticExpression(expression);
  if (tree === null) throw new SyntaxError('INVALID_ARITHMETIC_EXPRESSION');
  const [numerator, denominator] = calculate(tree);
  let factors = denominator;
  while (factors % 2n === 0n) factors /= 2n;
  while (factors % 5n === 0n) factors /= 5n;
  if (factors !== 1n) {
    return { value: `${numerator}/${denominator}`, precision: 'exact_fraction' };
  }
  const magnitude = numerator < 0n ? -numerator : numerator;
  let value = `${numerator < 0n ? '-' : ''}${magnitude / denominator}`;
  let remainder = magnitude % denominator;
  if (remainder !== 0n) value += '.';
  while (remainder !== 0n) {
    remainder *= 10n;
    value += String(remainder / denominator);
    remainder %= denominator;
  }
  return { value, precision: 'exact_decimal' };
}
