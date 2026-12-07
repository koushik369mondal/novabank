import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'novabank-super-secret-test-key-2026';
process.env.USERS_TABLE = 'test-users';
process.env.ACCOUNTS_TABLE = 'test-accounts';
process.env.TRANSACTIONS_TABLE = 'test-transactions';
process.env.KYC_BUCKET = 'novabank-kyc-private-test';

import { signAuthToken } from '../src/lib/auth.js';
import { setDocClientForTests } from '../src/lib/db.js';
import { register } from '../src/handlers/auth.js';
import { createAccount, updateAccount } from '../src/handlers/accounts.js';
import {
  createPresignedUrl,
  getDocumentDownloadUrl,
  setS3AdapterForTests,
} from '../src/handlers/uploads.js';

function createMockDynamo() {
  const tables = {
    'test-users': new Map(),
    'test-accounts': new Map(),
    'test-transactions': new Map(),
  };

  const keyFor = (table, obj) => {
    if (table === 'test-users') return obj.mobile;
    if (table === 'test-accounts') return obj.accountId;
    if (table === 'test-transactions') return obj.transactionId;
    throw new Error(`Unknown table ${table}`);
  };

  return {
    tables,
    async send(command) {
      const name = command.constructor.name;
      const input = command.input;

      if (name === 'GetCommand') {
        const k = keyFor(input.TableName, input.Key);
        const item = tables[input.TableName].get(k);
        return { Item: item ? structuredClone(item) : undefined };
      }
      if (name === 'PutCommand') {
        const k = keyFor(input.TableName, input.Item);
        tables[input.TableName].set(k, structuredClone(input.Item));
        return {};
      }
      if (name === 'QueryCommand') {
        const all = Array.from(tables[input.TableName].values());
        const mobile = input.ExpressionAttributeValues[':mobile'];
        return { Items: structuredClone(all.filter((a) => a.mobile === mobile)) };
      }
      if (name === 'TransactWriteCommand') {
        for (const t of input.TransactItems) {
          if (t.Put) {
            const p = t.Put;
            tables[p.TableName].set(keyFor(p.TableName, p.Item), structuredClone(p.Item));
          } else if (t.Update) {
            const u = t.Update;
            const k = keyFor(u.TableName, u.Key);
            const cur = structuredClone(tables[u.TableName].get(k));
            const expr = u.UpdateExpression.replace(/^SET\s+/i, '');
            const vals = u.ExpressionAttributeValues || {};
            const names = u.ExpressionAttributeNames || {};
            for (const part of expr.split(',').map((s) => s.trim())) {
              const [rawL, rawR] = part.split('=').map((s) => s.trim());
              cur[names[rawL] || rawL] = vals[rawR];
            }
            tables[u.TableName].set(k, cur);
          }
        }
        return {};
      }
      throw new Error(`Unsupported command ${name}`);
    },
  };
}

function ev({ body, token, id } = {}) {
  return {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    pathParameters: id ? { id } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  };
}

describe('ID Proof S3 Presigned POST & Backend Security', () => {
  let s3Objects;
  let capturedPostPolicy;

  beforeEach(() => {
    const db = createMockDynamo();
    setDocClientForTests(db);
    s3Objects = new Map();
    capturedPostPolicy = null;

    setS3AdapterForTests({
      createPresignedPost: async (params) => {
        capturedPostPolicy = params;
        return {
          url: `https://${params.Bucket}.s3.amazonaws.com/`,
          fields: {
            ...params.Fields,
            key: params.Key,
            Policy: 'mock-base64-policy',
            'X-Amz-Signature': 'mock-sig',
          },
        };
      },
      headObject: async ({ Key }) => {
        if (!s3Objects.has(Key)) {
          const err = new Error('NotFound');
          err.name = 'NotFound';
          err.$metadata = { httpStatusCode: 404 };
          throw err;
        }
        return s3Objects.get(Key);
      },
      getDownloadSignedUrl: async ({ Bucket, Key }, { expiresIn }) =>
        `https://${Bucket}.s3.amazonaws.com/${Key}?X-Amz-Expires=${expiresIn}`,
    });
  });

  async function createCustomerWithAccount(mobile, name) {
    const reg = JSON.parse(
      (await register(ev({ body: { name, mobile, password: 'Password1' } }))).body
    );
    const acc = JSON.parse(
      (await createAccount(ev({ token: reg.token, body: { initialDeposit: 100 } }))).body
    ).account;
    return { token: reg.token, user: reg.user, account: acc };
  }

  it('issues S3 Presigned POST with strict 2 MB, PDF/JPEG, and AES256 policy conditions', async () => {
    const { token, account } = await createCustomerWithAccount('9811111111', 'Alice Shah');

    // Valid PDF
    const pdfRes = await createPresignedUrl(
      ev({
        token,
        body: {
          accountId: account.accountId,
          fileName: 'passport.pdf',
          contentType: 'application/pdf',
          fileSize: 1024 * 500,
          docType: 'Passport',
        },
      })
    );
    assert.equal(pdfRes.statusCode, 200);
    const pdfBody = JSON.parse(pdfRes.body);
    assert.equal(pdfBody.method, 'POST');
    assert.equal(pdfBody.maxBytes, 2 * 1024 * 1024);
    assert.equal(pdfBody.expiresIn, 300);
    assert.ok(pdfBody.s3Key.startsWith(`kyc/9811111111/${account.accountId}/`));
    assert.ok(pdfBody.s3Key.endsWith('.pdf'));

    // Verify S3 Post Policy enforces content-length-range [1, 2MB], Content-Type, key, and AES256
    assert.deepEqual(capturedPostPolicy.Conditions, [
      ['content-length-range', 1, 2097152],
      ['eq', '$Content-Type', 'application/pdf'],
      ['eq', '$key', pdfBody.s3Key],
      ['eq', '$x-amz-server-side-encryption', 'AES256'],
    ]);

    // Valid JPEG (exact 2 MB boundary, normalized from image/jpg -> image/jpeg)
    const jpgRes = await createPresignedUrl(
      ev({
        token,
        body: {
          fileName: 'driver_license.JPEG',
          contentType: 'image/jpg',
          fileSize: 2 * 1024 * 1024,
        },
      })
    );
    assert.equal(jpgRes.statusCode, 200);
    const jpgBody = JSON.parse(jpgRes.body);
    assert.equal(jpgBody.contentType, 'image/jpeg');
    assert.ok(jpgBody.s3Key.endsWith('.jpg'));
  });

  it('rejects invalid file types, oversized files, path traversal names, and mismatched extensions', async () => {
    const { token, account } = await createCustomerWithAccount('9822222222', 'Bob Rao');

    const invalidCases = [
      // Disallowed MIME types
      { fileName: 'scan.png', contentType: 'image/png', fileSize: 50000, code: 'UNSUPPORTED_FILE_TYPE' },
      { fileName: 'scan.webp', contentType: 'image/webp', fileSize: 50000, code: 'UNSUPPORTED_FILE_TYPE' },
      { fileName: 'payload.svg', contentType: 'image/svg+xml', fileSize: 5000, code: 'UNSUPPORTED_FILE_TYPE' },
      { fileName: 'script.exe', contentType: 'application/octet-stream', fileSize: 5000, code: 'UNSUPPORTED_FILE_TYPE' },
      // Extension spoofing / mismatch
      { fileName: 'fake.jpg', contentType: 'application/pdf', fileSize: 50000, code: 'FILE_EXTENSION_MISMATCH' },
      { fileName: 'fake.pdf', contentType: 'image/jpeg', fileSize: 50000, code: 'FILE_EXTENSION_MISMATCH' },
      // Size bounds (0 bytes, > 2 MB, negative)
      { fileName: 'empty.pdf', contentType: 'application/pdf', fileSize: 0, code: 'FILE_TOO_LARGE' },
      { fileName: 'neg.pdf', contentType: 'application/pdf', fileSize: -10, code: 'FILE_TOO_LARGE' },
      { fileName: 'huge.jpg', contentType: 'image/jpeg', fileSize: 2 * 1024 * 1024 + 1, code: 'FILE_TOO_LARGE' },
      // Path traversal
      { fileName: '../../etc/passwd.pdf', contentType: 'application/pdf', fileSize: 5000, code: 'INVALID_FILENAME' },
      { fileName: 'sub/dir.jpg', contentType: 'image/jpeg', fileSize: 5000, code: 'INVALID_FILENAME' },
    ];

    for (const c of invalidCases) {
      const res = await createPresignedUrl(
        ev({
          token,
          body: { accountId: account.accountId, ...c },
        })
      );
      assert.equal(res.statusCode, 400, `Expected 400 for ${c.fileName}`);
      assert.equal(JSON.parse(res.body).code, c.code);
    }

    // Missing auth -> 401
    const unauth = await createPresignedUrl(
      ev({ body: { fileName: 'id.pdf', contentType: 'application/pdf', fileSize: 1024 } })
    );
    assert.equal(unauth.statusCode, 401);

    // User without bank account -> 404
    const noAccUser = JSON.parse(
      (
        await register(
          ev({ body: { name: 'No Account', mobile: '9833333333', password: 'Password1' } })
        )
      ).body
    );
    const noAccRes = await createPresignedUrl(
      ev({
        token: noAccUser.token,
        body: { fileName: 'id.pdf', contentType: 'application/pdf', fileSize: 1024 },
      })
    );
    assert.equal(noAccRes.statusCode, 404);
  });

  it('validates S3 object metadata via HeadObject before storing s3Key on the account and prevents unauthorized access', async () => {
    const alice = await createCustomerWithAccount('9844444444', 'Alice One');
    const bob = await createCustomerWithAccount('9855555555', 'Bob Two');
    const adminToken = signAuthToken({ mobile: '9000000001', name: 'Claire Admin', role: 'admin' });

    // Bob cannot request upload URL for Alice's account (403)
    const crossUpload = await createPresignedUrl(
      ev({
        token: bob.token,
        body: {
          accountId: alice.account.accountId,
          fileName: 'id.pdf',
          contentType: 'application/pdf',
          fileSize: 5000,
        },
      })
    );
    assert.equal(crossUpload.statusCode, 403);

    // Alice gets valid presigned POST
    const presignRes = await createPresignedUrl(
      ev({
        token: alice.token,
        body: {
          accountId: alice.account.accountId,
          fileName: 'passport.pdf',
          contentType: 'application/pdf',
          fileSize: 400000,
        },
      })
    );
    const { s3Key } = JSON.parse(presignRes.body);

    // Cannot attach s3Key if file was never uploaded to S3 (400 KYC_OBJECT_NOT_FOUND)
    const notUploadedRes = await updateAccount(
      ev({
        token: alice.token,
        id: alice.account.accountId,
        body: {
          kyc: { docType: 'Passport', docNumber: 'P9988776', fileName: 'passport.pdf', s3Key },
        },
      })
    );
    assert.equal(notUploadedRes.statusCode, 400);
    assert.equal(JSON.parse(notUploadedRes.body).code, 'KYC_OBJECT_NOT_FOUND');

    // If S3 object exceeds 2 MB or has wrong ContentType, reject (400)
    s3Objects.set(s3Key, { ContentType: 'image/png', ContentLength: 400000 });
    const badMimeStored = await updateAccount(
      ev({
        token: alice.token,
        id: alice.account.accountId,
        body: {
          kyc: { docType: 'Passport', docNumber: 'P9988776', fileName: 'passport.pdf', s3Key },
        },
      })
    );
    assert.equal(badMimeStored.statusCode, 400);
    assert.equal(JSON.parse(badMimeStored.body).code, 'UNSUPPORTED_FILE_TYPE');

    s3Objects.set(s3Key, { ContentType: 'application/pdf', ContentLength: 2 * 1024 * 1024 + 10 });
    const oversizedStored = await updateAccount(
      ev({
        token: alice.token,
        id: alice.account.accountId,
        body: {
          kyc: { docType: 'Passport', docNumber: 'P9988776', fileName: 'passport.pdf', s3Key },
        },
      })
    );
    assert.equal(oversizedStored.statusCode, 400);
    assert.equal(JSON.parse(oversizedStored.body).code, 'FILE_TOO_LARGE');

    // Put valid S3 object metadata -> PUT /accounts/{id} stores s3Key cleanly
    s3Objects.set(s3Key, { ContentType: 'application/pdf', ContentLength: 400000 });

    // Bob cannot attach Alice's s3Key to Bob's account (403 INVALID_S3_KEY)
    const hijackKeyRes = await updateAccount(
      ev({
        token: bob.token,
        id: bob.account.accountId,
        body: {
          kyc: { docType: 'Passport', docNumber: 'P1122334', fileName: 'passport.pdf', s3Key },
        },
      })
    );
    assert.equal(hijackKeyRes.statusCode, 403);
    assert.equal(JSON.parse(hijackKeyRes.body).code, 'INVALID_S3_KEY');

    // Alice attaches valid KYC metadata -> 200
    const attachRes = await updateAccount(
      ev({
        token: alice.token,
        id: alice.account.accountId,
        body: {
          kyc: { docType: 'Passport', docNumber: 'P9988776', fileName: 'passport.pdf', s3Key },
        },
      })
    );
    assert.equal(attachRes.statusCode, 200);
    const updatedAcc = JSON.parse(attachRes.body).account;
    assert.equal(updatedAcc.kyc.s3Key, s3Key);
    assert.equal(updatedAcc.kyc.docNumber, 'P9••••8776');
    assert.equal(updatedAcc.kyc.status, 'Pending Review');
    assert.equal(updatedAcc.kyc.fileSize, 400000);
    assert.equal(updatedAcc.kyc.contentType, 'application/pdf');

    // Document download authorization:
    // 1. Unauthenticated -> 401
    assert.equal(
      (await getDocumentDownloadUrl(ev({ id: alice.account.accountId }))).statusCode,
      401
    );
    // 2. Bob -> 403 FORBIDDEN
    assert.equal(
      (await getDocumentDownloadUrl(ev({ token: bob.token, id: alice.account.accountId }))).statusCode,
      403
    );
    // 3. Alice (owner) -> 200 with 60s signed URL
    const ownerDl = await getDocumentDownloadUrl(
      ev({ token: alice.token, id: alice.account.accountId })
    );
    assert.equal(ownerDl.statusCode, 200);
    assert.equal(JSON.parse(ownerDl.body).expiresIn, 60);
    assert.ok(JSON.parse(ownerDl.body).downloadUrl.includes(s3Key));

    // 4. Admin -> 200 with 60s signed URL for compliance review
    const adminDl = await getDocumentDownloadUrl(
      ev({ token: adminToken, id: alice.account.accountId })
    );
    assert.equal(adminDl.statusCode, 200);
  });
});
