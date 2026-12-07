export class HttpError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function json(statusCode, payload) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(payload),
  };
}

export function parseJsonBody(event) {
  if (!event || event.body === undefined || event.body === null || event.body === '') {
    return {};
  }
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'INVALID_BODY', 'Request body must be a JSON object.');
    }
    return parsed;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'INVALID_JSON', 'Request body contains malformed JSON.');
  }
}

function mapDynamoError(err) {
  if (err?.name === 'ConditionalCheckFailedException') {
    return new HttpError(409, 'CONFLICT', 'Resource conflict or precondition failed.');
  }
  if (err?.name === 'TransactionCanceledException') {
    const reasons = err.CancellationReasons || [];
    if (reasons.some((r) => r?.Code === 'ConditionalCheckFailed')) {
      return new HttpError(409, 'TRANSACTION_CONFLICT', 'Transaction condition check failed.');
    }
  }
  return null;
}

export function withHandler(handlerFn) {
  return async (event, context) => {
    try {
      return await handlerFn(event, context);
    } catch (err) {
      if (err instanceof HttpError) {
        return json(err.statusCode, {
          error: err.message,
          code: err.code,
          ...(err.details ? { details: err.details } : {}),
        });
      }

      const mapped = mapDynamoError(err);
      if (mapped) {
        return json(mapped.statusCode, {
          error: mapped.message,
          code: mapped.code,
        });
      }

      console.error('Unhandled Lambda error:', err);
      return json(500, {
        error: 'Internal server error.',
        code: 'INTERNAL_SERVER_ERROR',
      });
    }
  };
}
