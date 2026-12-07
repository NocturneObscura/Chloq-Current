// Developmental probe only: example constants never match the tested answer.
const arms={
  none:'',
  generic:'Check the relevant procedure and required inputs; give a concise final answer without inventing assumptions. ',
  matched:'Example: equal-distance legs at 20 and 80 km/h have average speed 2/(1/20+1/80)=32 km/h. Apply the procedure, not these constants. ',
  irrelevant:'Example: independent event probabilities 0.1 and 0.5 have union probability 1-(1-0.1)*(1-0.5)=0.55. Apply the procedure, not these constants. '
};
export function procedureExemplar(arm) {
  if(!Object.hasOwn(arms,arm))throw Error('Unknown fixed procedure arm');
  return arms[arm];
}
