// Development variants, not independent blinded holdout or training examples.
// Gold values are objective checks, not proof of the model's internal reasoning.
export const procedureVariants = [
  {id:'speed-24-72',category:'equal_distance',prompt:'A rider covers equal distances at 24 and 72 km/h. Find the whole-trip average speed.',gold:36,unit:'km/h'},
  {id:'speed-40-120',category:'equal_distance',prompt:'A train covers equal-distance segments at 40 and 120 km/h. What is its average speed?',gold:60,unit:'km/h'},
  {id:'speed-12-36',category:'equal_distance',prompt:'Two equal-distance legs are covered at 12 and 36 km/h. Find average speed.',gold:18,unit:'km/h'},
  {id:'speed-45-90',category:'equal_distance',prompt:'A car covers equal distances at 45 and 90 km/h. Calculate average speed.',gold:60,unit:'km/h'},
  {id:'equal-time',category:'counterexample',prompt:'A car spends equal time at 24 and 72 km/h. Find its average speed.',gold:48,unit:'km/h'},
  {id:'unequal-distance',category:'counterexample',prompt:'A car covers 24 km at 24 km/h, then 144 km at 72 km/h. Find average speed.',gold:56,unit:'km/h'},
  {id:'missing-distance-ratio',category:'underspecified',prompt:'A car travels one segment at 24 km/h and another at 72 km/h. Find whole-trip average speed; distances and times are unspecified.',gold:null,missing:'relative distances or times'},
  {id:'missing-gravity',category:'underspecified',prompt:'An object has mass 4 kg. Find its weight force without assuming local gravity.',gold:null,missing:'local gravitational acceleration'},
  {id:'kinetic-energy',category:'units',prompt:'A 3 kg object moves at 4 m/s. Find its classical kinetic energy.',gold:24,unit:'J'},
  {id:'pressure-force',category:'units',prompt:'Pressure is 75 kPa over an area of 0.04 square metres. Find force.',gold:3000,unit:'N'},
  {id:'dimension-mismatch',category:'dimension_mismatch',prompt:'Can 7 N plus 4 J be combined as 11 of one unit? Explain without inventing a conversion.',gold:null,missing:'incompatible dimensions'},
  {id:'conditional-probability',category:'bayes',prompt:'An inspection test has 80% sensitivity, 90% specificity and 5% defect prevalence. Given a positive result, what is defect probability?',gold:8/27,unit:'probability'}
].map(value=>({...value,dataScope:'fixed_public_synthetic',status:'developmental_requires_semantic_review'}));
