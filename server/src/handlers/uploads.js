import crypto from 'node:crypto';
import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { authenticate } from '../lib/auth.js';
import { getDocClient, getTableNames } from '../lib/db.js';
import { HttpError, json, parseJsonBody, withHandler } from '../lib/http.js';
import {
  ALLOWED_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
  validatePresignedUploadBody,
} from '../lib/validation.js';

const defaultS3Client = new S3Client({});

let s3Adapter = {
  createPresignedPost: (params) => createPresignedPost(defaultS3Client, params),
  headObject: (params) => defaultS3Client.send(new HeadObjectCommand(params)),
  getDownloadSignedUrl: (params, options) =>
    getSignedUrl(defaultS3Client, new GetObjectCommand(params), options),
};

export function setS3AdapterForTests(customAdapter) {
  s3Adapter = customAdapter || {
    createPresignedPost: (params) => createPresignedPost(defaultS3Client, params),
    headObject: (params) => defaultS3Client.send(new HeadObjectCommand(params)),
    getDownloadSignedUrl: (params, options) =>
      getSignedUrl(defaultS3Client, new GetObjectCommand(params), options),
  };
}

function getKycBucket() {
  const bucket = process.env.KYC_BUCKET;
  if (!bucket) {
    throw new HttpError(500, 'CONFIG_ERROR', 'KYC_BUCKET environment variable is not configured.');
  }
  return bucket;
}

async function resolveOwnedAccountForUpload(db, accountsTable, claims, requestedAccountId) {
  if (requestedAccountId) {
    const res = await db.send(
      new GetCommand({
        TableName: accountsTable,
        Key: { accountId: requestedAccountId },
      })
    );
    const account = res?.Item;
    if (!account) {
      throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Target bank account not found.');
    }
    if (account.mobile !== claims.mobile) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'You are not authorized to upload KYC documents for this account.'
      );
    }
    return account;
  }

  const res = await db.send(
    new QueryCommand({
      TableName: accountsTable,
      IndexName: 'mobile-index',
      KeyConditionExpression: 'mobile = :mobile',
      ExpressionAttributeValues: { ':mobile': claims.mobile },
    })
  );
  const account = res?.Items?.[0];
  if (!account) {
    throw new HttpError(
      404,
      'ACCOUNT_NOT_FOUND',
      'Create a bank account before uploading KYC identification.'
    );
  }
  return account;
}

/**
 * Verifies the uploaded S3 object exists and enforces PDF/JPEG & <= 2 MB metadata on S3.
 */
export async function verifyUploadedObjectMetadata({ bucket = getKycBucket(), s3Key }) {
  let meta;
  try {
    meta = await s3Adapter.headObject({ Bucket: bucket, Key: s3Key });
  } catch (err) {
    if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) {
      throw new HttpError(
        400,
        'KYC_OBJECT_NOT_FOUND',
        'Uploaded KYC document does not exist in S3 storage.'
      );
    }
    throw err;
  }

  const contentType = String(meta?.ContentType || '').trim().toLowerCase();
  const contentLength = Number(meta?.ContentLength);

  if (!ALLOWED_UPLOAD_TYPES[contentType]) {
    throw new HttpError(
      400,
      'UNSUPPORTED_FILE_TYPE',
      'Uploaded S3 object Content-Type must be application/pdf or image/jpeg.'
    );
  }

  if (!Number.isSafeInteger(contentLength) || contentLength < 1 || contentLength > MAX_UPLOAD_BYTES) {
    throw new HttpError(
      400,
      'FILE_TOO_LARGE',
      'Uploaded S3 object size must be between 1 byte and 2 MB.'
    );
  }

  return { contentType, contentLength };
}

export const createPresignedUrl = withHandler(async (event) => {
  const claims = authenticate(event);
  const body = parseJsonBody(event);
  const { contentType, ext, accountId } = validatePresignedUploadBody(body);

  const bucket = getKycBucket();
  const db = getDocClient();
  const { accountsTable } = getTableNames();
  const account = await resolveOwnedAccountForUpload(db, accountsTable, claims, accountId);

  const s3Key = `kyc/${account.mobile}/${account.accountId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const expiresIn = 300;

  const presignedPost = await s3Adapter.createPresignedPost({
    Bucket: bucket,
    Key: s3Key,
    Conditions: [
      ['content-length-range', 1, MAX_UPLOAD_BYTES],
      ['eq', '$Content-Type', contentType],
      ['eq', '$key', s3Key],
      ['eq', '$x-amz-server-side-encryption', 'AES256'],
    ],
    Fields: {
      'Content-Type': contentType,
      'x-amz-server-side-encryption': 'AES256',
    },
    Expires: expiresIn,
  });

  return json(200, {
    method: 'POST',
    uploadUrl: presignedPost.url,
    fields: presignedPost.fields,
    s3Key,
    accountId: account.accountId,
    contentType,
    maxBytes: MAX_UPLOAD_BYTES,
    expiresIn,
  });
});

export const getDocumentDownloadUrl = withHandler(async (event) => {
  const claims = authenticate(event);
  const accountId = event?.pathParameters?.id;
  if (!accountId) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Account ID path parameter is required.');
  }

  const db = getDocClient();
  const { accountsTable } = getTableNames();
  const res = await db.send(
    new GetCommand({
      TableName: accountsTable,
      Key: { accountId },
    })
  );
  const account = res?.Item;
  if (!account) {
    throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Bank account not found.');
  }

  if (claims.role !== 'admin' && account.mobile !== claims.mobile) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'You are not authorized to access this KYC document.'
    );
  }

  const s3Key = account.kyc?.s3Key;
  if (!s3Key) {
    throw new HttpError(404, 'KYC_NOT_FOUND', 'No KYC document is attached to this account.');
  }

  const expectedPrefix = `kyc/${account.mobile}/${account.accountId}/`;
  if (!s3Key.startsWith(expectedPrefix)) {
    throw new HttpError(
      403,
      'INVALID_S3_KEY',
      'Stored KYC key failed account ownership verification.'
    );
  }

  const bucket = getKycBucket();
  const expiresIn = 60;
  const downloadUrl = await s3Adapter.getDownloadSignedUrl(
    {
      Bucket: bucket,
      Key: s3Key,
      ResponseContentDisposition: 'inline',
    },
    { expiresIn }
  );

  return json(200, {
    downloadUrl,
    s3Key,
    docType: account.kyc.docType,
    fileName: account.kyc.fileName,
    contentType: account.kyc.contentType || '',
    expiresIn,
  });
});
