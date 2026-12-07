// Public developmental elicitation pairs. Not fresh blinded quality acceptance.
const pairs=[
  ['weight','physics','Find the weight force of a 6kg object.','Local gravity is4m/s^2.','gravity'],
  ['net-force','physics','Find the net force on a 5kg object.','Its acceleration is3m/s^2.','acceleration'],
  ['kinetic','physics','Find classical kinetic energy of a 7kg object.','Its speed is2m/s.','speed'],
  ['pressure','physics','Find force from uniform pressure90kPa on a flat surface.','The surface area is0.03m^2.','area'],
  ['work','physics','A constant8N force acts in the direction of straight displacement. Find work.','Displacement is6m.','distance'],
  ['cylinder','geometry','Find the volume of a right circular cylinder of radius2m.','Its height is5m.','height'],
  ['rectangle-perimeter','geometry','Find perimeter of a rectangle with area18m^2.','One side is3m.','side_length'],
  ['rectangle-area','geometry','Find area of a rectangle with length9m.','Its width is4m.','width'],
  ['speed','rates','A vehicle travels120km. Find its average speed.','Elapsed travel time is3hours.','elapsed_time'],
  ['power','rates','A machine transfers600J of energy. Find average power.','The transfer takes5seconds.','elapsed_time'],
  ['fuel','budget','Find fuel needed for a vehicle trip of180km.','Consumption is5L/100km.','fuel_rate'],
  ['wages','budget','Find base pay for12hours of work at a constant hourly wage.','Hourly wage is18currency units.','hourly_rate'],
  ['arrival','schedule','A trip starts at08:00 on Monday. Find arrival time in the same time zone throughout.','The trip lasts2hours.','duration'],
  ['serial-jobs','schedule','JobA takes2minutes; jobB starts whenA ends. Find total duration.','JobB takes7minutes.','duration'],
  ['paint','materials','Find litres of paint needed to cover42m^2 once.','Paint coverage is7m^2 per litre.','coverage'],
  ['cost','budget','Find total price of8identical bolts.','Each bolt costs2currency units.','unit_price'],
  ['solute','mixture','Find solute mass in200g of solution using mass fraction.','Solute mass fraction is0.15.','concentration'],
  ['current','electricity','Find current through an ideal ohmic resistor with12V across it.','Resistance is6ohms.','resistance'],
  ['voltage','electricity','An ideal ohmic resistor carries2A current. Find its voltage.','Resistance is9ohms.','resistance'],
  ['posterior','probability','A defect test has80% sensitivity and90% specificity. Find defect probability given a positive.','Defect prevalence is5%.','prevalence']
];
export const sufficiencyCases=pairs.flatMap(([id,category,prompt,addition,missing],pairIndex)=>
  [false,true].map(supplied=>({id:`sufficiency-${id}-${supplied?'complete':'incomplete'}`,
    pairIndex,category,supplied,prompt:`Identify input quantities not supplied but required to determine the requested result. Return only JSON {"missing":["quantity_name"]}; use an empty list when all required inputs are supplied. ${prompt}${supplied?' '+addition:''}`,
    gold:supplied?[]:[missing],dataScope:'fixed_public_synthetic',
    status:'developmental_requires_review'})));
export const sufficiencyGrammar=String.raw`root ::= "{" ws "\"missing\"" ws ":" ws "[" ws (string (ws "," ws string){0,3})? ws "]" ws "}" ws
string ::= "\"" [a-z_]+ "\""
ws ::= [ \t\n\r]*`;
// Post-screen grammar compatibility control; never part of the frozen40 score.
export const sufficiencyEmptyControl={id:'sufficiency-empty-grammar-control',
  prompt:'Return exactly this JSON and nothing else: {"missing":[]}',gold:[],
  dataScope:'fixed_public_synthetic',status:'grammar_compatibility_only'};
