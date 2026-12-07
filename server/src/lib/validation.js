import { HttpError } from './http.js';

export const MAX_TRANSACTION_PAISE = 250000 * 100; // 25,000,000 paise
export const MAX_INITIAL_DEPOSIT_PAISE = 500000 * 100; // 50,000,000 paise
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

export const ALLOWED_UPLOAD_TYPES = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
};

export const ALLOWED_DOC_TYPES = [
  'Passport',
  'Driver License',
  'National ID',
  'Tax ID',
];

function normalizeContentType(rawType) {
  const ct = String(rawType || '').trim().toLowerCase();
  return ct === 'image/jpg' ? 'image/jpeg' : ct;
}

function validateSafeFileName(rawName) {
  const fileName = String(rawName || '').trim();
  if (!fileName || fileName.length > 120) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Valid fileName (1–120 chars) is required.');
  }
  if (fileName.includes('..') || fileName.includes('/') || fileName.includes('\\') || fileName.includes('\0')) {
    throw new HttpError(400, 'INVALID_FILENAME', 'fileName contains disallowed path characters.');
  }
  return fileName;
}

const DECIMAL_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

/**
 * Parses a decimal currency amount into exact integer paise (no float math).
 */
export function toPaise(value, { allowZero = false } = {}) {
  if (value === null || value === undefined || value === '') {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Amount is required.');
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Amount must be a finite number.');
  }

  const normalized = String(value).trim();
  const match = DECIMAL_RE.exec(normalized);
  if (!match) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a valid monetary amount.');
  }

  const [, sign, wholePart, fracPart = ''] = match;
  if (fracPart.length > 2) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Monetary amounts cannot exceed 2 decimal places.'
    );
  }

  const paise = Number(wholePart) * 100 + Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Amount exceeds supported integer precision.');
  }
  if (sign || paise < 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Amount cannot be negative.');
  }
  if (!allowZero && paise === 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Amount must be greater than zero.');
  }

  return paise;
}

/**
 * Parses an explicit integer paise value (e.g. amountPaise) safely.
 */
export function parseAmountToPaise(body, { allowZero = false } = {}) {
  if (body.amountPaise !== undefined && body.amountPaise !== null) {
    const num = Number(body.amountPaise);
    if (!Number.isSafeInteger(num)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'amountPaise must be a safe integer.');
    }
    if (num < 0 || (!allowZero && num === 0)) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        allowZero ? 'amountPaise cannot be negative.' : 'amountPaise must be greater than zero.'
      );
    }
    return num;
  }
  return toPaise(body.amount, { allowZero });
}

export function normalizeMobile(mobile) {
  return String(mobile || '').replace(/\D/g, '');
}

export function validateMobile(mobile) {
  const digits = normalizeMobile(mobile);
  if (!/^\d{10}$/.test(digits)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a valid 10-digit mobile number.');
  }
  return digits;
}

export function validateName(name) {
  const trimmed = String(name || '').trim();
  if (trimmed.length < 3 || trimmed.length > 80) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Name must be between 3 and 80 characters.'
    );
  }
  if (!/^[a-zA-Z\s.'-]+$/.test(trimmed)) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Name can only contain letters, spaces, periods, hyphens, and apostrophes.'
    );
  }
  return trimmed;
}

export function validatePassword(password, isRegister = false) {
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Password must be between 6 and 128 characters.'
    );
  }
  if (isRegister && !/(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Password must include at least one letter and one number.'
    );
  }
  return password;
}

export function validateRegisterBody(body) {
  const name = validateName(body.name ?? body.fullName);
  const mobile = validateMobile(body.mobile);
  const password = validatePassword(body.password, true);
  return { name, mobile, password };
}

export function validateLoginBody(body) {
  const mobile = validateMobile(body.mobile);
  const password = validatePassword(body.password, false);
  const role = body.role ? String(body.role).trim() : null;
  if (role && !['user', 'admin'].includes(role)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid role filter.');
  }
  return { mobile, password, role };
}

export function validateCreateAccountBody(body) {
  const accountType = String(body.accountType || 'Premier Savings').trim();
  const branchName = String(body.branchName || 'Digital Core Branch').trim();
  const nickname = String(body.nickname || `${accountType} Account`).trim();

  if (nickname.length < 2 || nickname.length > 40) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Account nickname must be between 2 and 40 characters.'
    );
  }

  let initialDepositPaise = 0;
  if (
    body.initialDepositPaise !== undefined ||
    (body.initialDeposit !== undefined && body.initialDeposit !== '')
  ) {
    initialDepositPaise = parseAmountToPaise(
      {
        amountPaise: body.initialDepositPaise,
        amount: body.initialDeposit,
      },
      { allowZero: true }
    );
  }

  if (initialDepositPaise > MAX_INITIAL_DEPOSIT_PAISE) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Initial opening deposit cannot exceed 50,000,000 paise.'
    );
  }

  return {
    accountType,
    branchName,
    nickname,
    initialDepositPaise,
  };
}

export function validateUpdateAccountBody(body) {
  const forbiddenFields = ['accountId', 'mobile', 'balancePaise', 'balance', 'status', 'role'];
  for (const field of forbiddenFields) {
    if (body[field] !== undefined) {
      throw new HttpError(
        400,
        'IMMUTABLE_FIELD',
        `Field "${field}" cannot be modified via this endpoint.`
      );
    }
  }

  const updates = {};

  if (body.name !== undefined || body.fullName !== undefined) {
    updates.name = validateName(body.name ?? body.fullName);
  }
  if (body.email !== undefined) {
    const email = String(body.email).trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Enter a valid email address.');
    }
    updates.email = email;
  }
  if (body.address !== undefined) {
    const address = String(body.address).trim();
    if (address.length > 160) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Address must be 160 characters or fewer.');
    }
    updates.address = address;
  }
  if (body.nickname !== undefined) {
    const nickname = String(body.nickname).trim();
    if (nickname.length < 2 || nickname.length > 40) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        'Account nickname must be between 2 and 40 characters.'
      );
    }
    updates.nickname = nickname;
  }
  if (body.kyc !== undefined) {
    if (!body.kyc || typeof body.kyc !== 'object') {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid KYC payload.');
    }
    const docType = String(body.kyc.docType || '').trim();
    const docNumber = String(body.kyc.docNumber || '').trim();
    const s3Key = String(body.kyc.s3Key || '').trim();
    const fileName = validateSafeFileName(body.kyc.fileName);

    if (!ALLOWED_DOC_TYPES.includes(docType)) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        `docType must be one of: ${ALLOWED_DOC_TYPES.join(', ')}.`
      );
    }
    if (docNumber.length < 5 || docNumber.length > 30 || !/^[A-Za-z0-9\-\s]+$/.test(docNumber)) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        'docNumber must be 5–30 alphanumeric, space, or hyphen characters.'
      );
    }
    if (!s3Key || s3Key.includes('..') || s3Key.includes('\\')) {
      throw new HttpError(400, 'INVALID_S3_KEY', 'Invalid s3Key format.');
    }
    if (!/\.(pdf|jpe?g)$/i.test(fileName)) {
      throw new HttpError(
        400,
        'UNSUPPORTED_FILE_TYPE',
        'KYC document fileName must end in .pdf, .jpg, or .jpeg.'
      );
    }

    updates.kyc = { docType, docNumber, s3Key, fileName };
  }

  if (Object.keys(updates).length === 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Provide at least one field to update.');
  }

  return updates;
}

export function validateTransactionBody(body, defaultMode) {
  const accountId = String(body.accountId || '').trim();
  if (!accountId) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'accountId is required.');
  }

  const amountPaise = parseAmountToPaise(body, { allowZero: false });
  if (amountPaise > MAX_TRANSACTION_PAISE) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Transaction exceeds single transaction limit of 25,000,000 paise.'
    );
  }

  const mode = String(body.mode || defaultMode).trim();
  const remarks = String(body.remarks || '').trim();
  if (remarks.length > 120) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Remarks must be 120 characters or fewer.');
  }

  return { accountId, amountPaise, mode, remarks };
}

export function validateFreezeBody(body) {
  const reason = String(body.reason || '').trim();
  if (reason.length < 5 || reason.length > 200) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Freeze reason must be between 5 and 200 characters.'
    );
  }
  return { reason };
}

export function validatePresignedUploadBody(body) {
  const fileName = validateSafeFileName(body.fileName);
  const contentType = normalizeContentType(body.contentType);
  const fileSize = Number(body.fileSize);
  const accountId = body.accountId ? String(body.accountId).trim() : null;
  const docType = body.docType ? String(body.docType).trim() : null;

  if (docType && !ALLOWED_DOC_TYPES.includes(docType)) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      `docType must be one of: ${ALLOWED_DOC_TYPES.join(', ')}.`
    );
  }

  const ext = ALLOWED_UPLOAD_TYPES[contentType];
  if (!ext) {
    throw new HttpError(
      400,
      'UNSUPPORTED_FILE_TYPE',
      'Only PDF (application/pdf) and JPEG/JPG (image/jpeg) files are permitted.'
    );
  }

  const lowerName = fileName.toLowerCase();
  const extMatches =
    (ext === 'pdf' && lowerName.endsWith('.pdf')) ||
    (ext === 'jpg' && (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')));
  if (!extMatches) {
    throw new HttpError(
      400,
      'FILE_EXTENSION_MISMATCH',
      'File extension must match contentType (.pdf or .jpg/.jpeg).'
    );
  }

  if (!Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > MAX_UPLOAD_BYTES) {
    throw new HttpError(
      400,
      'FILE_TOO_LARGE',
      'File size must be between 1 byte and 2 MB (2,097,152 bytes).'
    );
  }

  return { fileName, contentType, fileSize, ext, accountId, docType };
}
