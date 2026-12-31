// Never serialize exceptions: messages, URLs and header errors can contain credentials.
const codes = new Set(['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT','EACCES','EPERM','ENETUNREACH','EHOSTUNREACH','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','SELF_SIGNED_CERT_IN_CHAIN','DEPTH_ZERO_SELF_SIGNED_CERT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET','ERR_INVALID_CHAR','ERR_INVALID_HTTP_TOKEN','ERR_TLS_CERT_ALTNAME_INVALID']);
export function safeTransportDiagnostic(error) {
  const names = new Set(['TypeError','ReferenceError','RangeError','SyntaxError','Error','AggregateError','AbortError','TimeoutError']);
  const queue = [error], seen = new Set(), found = new Set();
  let aborted = false, invalidHeader = false;
  for (let i = 0; i < queue.length && i < 24; i++) {
    const item = queue[i];
    if (!item || typeof item !== 'object' || seen.has(item)) continue;
    seen.add(item);
    if (codes.has(item.code)) found.add(item.code);
    if (item.code === 'UND_ERR_INVALID_ARG') found.add('UND_ERR_INVALID_ARG');
    if (item.name === 'AbortError' || item.name === 'TimeoutError') aborted = true;
    // Node's ByteString conversion errors have no code. Emit only a fixed category.
    if (typeof item.message === 'string' && /ByteString|invalid header value/i.test(item.message)) invalidHeader = true;
    if (item.cause) queue.push(item.cause);
    if (Array.isArray(item.errors)) queue.push(...item.errors.slice(0, 8));
  }
  const errorCodes = [...found];
  return {httpStatus:null, errorCode:errorCodes[0] ?? (invalidHeader ? 'invalid-header-value' : aborted ? 'request-aborted' : 'unclassified-transport-error'), errorCodes, errorType:names.has(error?.name)?error.name:'unknown'};
}
