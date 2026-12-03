import { DISH_RESPONSE_JSON_SCHEMA } from './dish-llm-providers.mjs';
import { evaluateDishOutput } from './dish-llm-evaluator.mjs';

// Paths are built only from this local schema, never from untrusted response keys or values.
export function diagnoseOutput(content) {
  let data;
  try { data = JSON.parse(content); } catch { return ['json_syntax:$']; }
  const issues = new Set();
  function visit(value, schema, path) {
    const add = code => issues.add(`${code}:${path}`);
    if (schema.anyOf) {
      if (value === null) return;
      return visit(value, schema.anyOf[0], path);
    }
    const type = schema.type;
    const matches = type === 'object' ? value !== null && typeof value === 'object' && !Array.isArray(value)
      : type === 'array' ? Array.isArray(value)
      : type === 'integer' ? Number.isInteger(value)
      : type === 'number' ? typeof value === 'number' && Number.isFinite(value)
      : typeof value === type;
    if (!matches) { add('type'); return; }
    if (schema.enum && !schema.enum.includes(value)) add('enum');
    if (type === 'object') {
      if (Object.keys(value).some(k => !Object.hasOwn(schema.properties, k))) add('extra_field');
      for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) issues.add(`missing:${path}.${key}`);
      for (const [key, definition] of Object.entries(schema.properties)) if (Object.hasOwn(value, key)) visit(value[key], definition, `${path}.${key}`);
    } else if (type === 'array') {
      if (value.length > schema.maxItems) add('too_many');
      for (const item of value.slice(0, 32)) visit(item, schema.items, `${path}[]`);
    } else if (type === 'string') {
      if (value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity)) add('length');
    } else if (typeof value === 'number' && (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity))) add('range');
  }
  visit(data, DISH_RESPONSE_JSON_SCHEMA, '$');
  if (Array.isArray(data?.ingredients)) for (const item of data.ingredients) {
    if (item && (item.amount === null ? item.quantityBasis !== 'unknown' : item.quantityBasis !== 'provided')) issues.add('quantity_basis:$.ingredients[]');
  }
  return [...issues];
}

export function scorePromptOutput(caseDefinition, content, meta) {
  const legacy = evaluateDishOutput(caseDefinition, content, meta);
  const calibratedCase = { ...caseDefinition, requiredGroups: caseDefinition.requiredGroups?.map(group =>
    group.includes('猪肉') ? [...group, '猪里脊', '猪五花', '五花肉', '猪后腿'] : group) };
  const calibrated = evaluateDishOutput(calibratedCase, content, meta);
  const diagnostics = diagnoseOutput(content);
  // Additional schema/quantity diagnostics are hard gates for this new experiment only.
  const failures = [...new Set([...calibrated.hardFailures, ...diagnostics.map(issue => `schema:${issue}`)])];
  return { legacy, calibrated: { ...calibrated, hardFailures: failures, passed: failures.length === 0 }, diagnostics };
}
