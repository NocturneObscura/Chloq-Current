// Exact fixtures stay exact; approximate roots declare their numerical tolerance.
const matches=(line,expected)=>{
  if(typeof expected==='string')return line===expected;
  return expected&&Number.isFinite(expected.value)&&Number.isFinite(expected.tolerance)
    &&expected.tolerance>0&&expected.tolerance<=1e-12
    &&/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(line)
    &&Number.isFinite(Number(line))&&Math.abs(Number(line)-expected.value)<=expected.tolerance;
};
export function liveFixturePassed(status, result, expected, expectedError = null) {
  if (expected === null) return status === 400
    && typeof expectedError === 'string' && expectedError.length > 0
    && result?.error === expectedError
    && result.output == null && result.model_used == null
    && result.execution_status !== 'completed';
  return status === 200 && result?.execution_status === 'completed'
    && result.model_used === 'local:structured-tool' && result.web_augmented === false
    && typeof result.output === 'string'
    && matches(result.output.split('\n',1)[0].trim(),expected) === true;
}
