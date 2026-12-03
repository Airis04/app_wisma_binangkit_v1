export function classifyProbe(operation, http, body) {
  const value = body && typeof body === 'object' ? body : {};
  const code = /^\d{3}$/.test(String(value.status_code ?? '')) ? String(value.status_code) : null;
  if (http === 401 || code === '401') return { expected: false, result: 'AUTH_REJECTED', provider_status_code: code };
  if (http === 403 || code === '403') return { expected: false, result: 'PERMISSION_REJECTED', provider_status_code: code };
  const expected = operation === 'core_status'
    ? (http === 404 || (http === 200 && code === '404')) && !value.transaction_id
    : operation === 'snap_validation_no_order' && http === 400;
  return { expected, result: expected ? 'AUTH_ACCEPTED_EXPECTED_VALIDATION' : 'UNEXPECTED_RESPONSE', provider_status_code: code };
}
