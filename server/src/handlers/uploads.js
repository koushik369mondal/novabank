import crypto from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { authenticate } from '../lib/auth.js';
import { getDocClient, getTableNames } from '../lib/db.js';
import { HttpError, json, parseJsonBody, withHandler } from '../lib/http.js';
import { MAX_UPLOAD_BYTES, validatePresignedUploadBody } from '../lib/validation.js';

const defaultS3Client = new S3Client({});
let presignFn = (command, options) => getSignedUrl(defaultS3Client, command, options);

export function setPresignerForTests(customPresignFn) {
  presignFn = customPresignFn || ((command, options) => getSignedUrl(defaultS3Client, command, options));
}

export const createPresignedUrl = withHandler(async (event) => {
  const claims = authenticate(event);
  const body = parseJsonBody(event);
  const { contentType, fileSize, ext, accountId } = validatePresignedUploadBody(body);

  const bucket = process.env.KYC_BUCKET;
  if (!bucket) {
    throw new HttpError(500, 'CONFIG_ERROR', 'KYC_BUCKET environment variable is not configured.');
  }

  let ownerMobile = claims.mobile;
  if (accountId) {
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
      throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Target bank account not found.');
    }
    if (claims.role !== 'admin' && account.mobile !== claims.mobile) {
      throw new HttpError(403, 'FORBIDDEN', 'You are not authorized to upload KYC for this account.');
    }
    ownerMobile = account.mobile;
  }

  const s3Key = `kyc/${ownerMobile}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: s3Key,
    ContentType: contentType,
    ContentLength: fileSize,
    ServerSideEncryption: 'AES256',
  });

  const expiresIn = 300;
  const uploadUrl = await presignFn(command, { expiresIn });

  return json(200, {
    uploadUrl,
    s3Key,
    contentType,
    maxBytes: MAX_UPLOAD_BYTES,
    expiresIn,
  });
});
