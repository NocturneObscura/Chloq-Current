// Narrow fixed quantity-label classification only; not a general answer grader.
export const quantityAliases={
  gravity:['gravity','gravitational_acceleration','local_gravity','g'],
  acceleration:['acceleration','a'],speed:['speed','velocity','velocity_magnitude'],
  area:['area','surface_area'],distance:['distance','displacement','displacement_distance'],
  height:['height'],side_length:['side_length','side','length','width'],width:['width'],
  elapsed_time:['elapsed_time','time','duration','time_taken','travel_time','time_interval'],
  fuel_rate:['fuel_rate','fuel_consumption','consumption_rate'],
  hourly_rate:['hourly_rate','hourly_wage','wage_rate','pay_rate'],
  duration:['duration','job_b_duration','travel_duration','time_taken','time_b'],
  coverage:['coverage','coverage_rate','paint_coverage','coverage_per_litre','coverage_per_liter'],
  unit_price:['unit_price','price_per_bolt','price_per_unit'],
  concentration:['concentration','mass_fraction','solute_mass_fraction'],
  resistance:['resistance'],prevalence:['prevalence','defect_prevalence','base_rate','prior_probability']
};
export function scoreQuantityLabel(item,fixture) {
  if(!item?.completed)return {passed:false,status:'incomplete'};
  let value;try {value=JSON.parse(item.output);}catch{return {passed:false,status:'malformed'};}
  if(!value||Array.isArray(value)||Object.keys(value).length!==1||!Array.isArray(value.missing)
    ||!value.missing.every(x=>typeof x==='string'))return {passed:false,status:'malformed'};
  const passed=fixture.gold.length===0?value.missing.length===0:
    value.missing.length===1&&quantityAliases[fixture.gold[0]]?.includes(value.missing[0])===true;
  return {passed,status:passed?'fixed_label_pass':'wrong_or_unlisted_label',reportedMissing:value.missing,
    scope:'Fixed missing-quantity label classification, not semantic/reasoning verification'};
}
