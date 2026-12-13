/**
 * Minimal validator for the JSON Schema subset the Harness enforces on tool output
 * (`type`, `properties`, `required`, `additionalProperties`, `items`, `enum`,
 * `const`, `oneOf`, annotations ignored). The Harness rejects a tool result that
 * does not match its declared output schema, so the tests check it up front.
 */

function typeOf(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function matchesType(value, type) {
  const actual = typeOf(value)
  if (type === 'integer') return actual === 'number' && Number.isInteger(value)
  if (type === 'number') return actual === 'number' && Number.isFinite(value)
  if (type === 'object') return actual === 'object'
  return actual === type
}

/**
 * Validate one value against one schema node.
 * @param {any} schema
 * @param {any} value
 * @param {string} path
 * @returns {string[]} violations, each path-qualified
 */
export function validate(schema, value, path = 'value') {
  if (schema === null || typeof schema !== 'object') return []
  const violations = []

  if (Array.isArray(schema.oneOf)) {
    const matches = schema.oneOf.filter(branch => validate(branch, value, path).length === 0)
    if (matches.length !== 1) {
      violations.push(`${path} must match exactly one oneOf branch (matched ${matches.length})`)
    }
    return violations
  }

  if (typeof schema.type === 'string' && !matchesType(value, schema.type)) {
    return [`${path} must be ${schema.type}`]
  }

  if (Array.isArray(schema.enum)) {
    const allowed = schema.enum.some(candidate => JSON.stringify(candidate) === JSON.stringify(value))
    if (!allowed) violations.push(`${path} must be one of ${JSON.stringify(schema.enum)}`)
  }
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) {
    violations.push(`${path} must equal ${JSON.stringify(schema.const)}`)
  }

  if (schema.type === 'object' && typeOf(value) === 'object') {
    const properties = schema.properties ?? {}
    for (const key of schema.required ?? []) {
      if (!(key in value)) violations.push(`${path}.${key} is required`)
    }
    for (const [key, property] of Object.entries(properties)) {
      if (key in value) violations.push(...validate(property, value[key], `${path}.${key}`))
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!(key in properties)) violations.push(`${path}.${key} is not allowed`)
      }
    }
  }

  if (schema.type === 'array' && Array.isArray(value) && schema.items !== undefined) {
    value.forEach((item, index) => {
      violations.push(...validate(schema.items, item, `${path}[${index}]`))
    })
  }

  return violations
}
