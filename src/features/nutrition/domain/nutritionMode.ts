// Set from the current service, never persisted across hosts or restarts.
let external=false;
export function usingPersonalNutrition(){return external}
export function setPersonalNutrition(active:boolean){external=active}
