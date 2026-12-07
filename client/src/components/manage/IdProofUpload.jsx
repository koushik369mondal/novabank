import { useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, FileCheck2, ShieldAlert, UploadCloud, X } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService, isMockMode } from '../../services/bankService';
import { formatDateShort } from '../../utils/formatters';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';

const KYC_BADGE = {
  Verified: 'success',
  'Pending Review': 'warning',
  Rejected: 'danger',
  'Not Submitted': 'neutral',
};

const ALLOWED_MIME = isMockMode
  ? ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
  : ['application/pdf', 'image/jpeg', 'image/jpg'];
const ALLOWED_EXT = isMockMode ? /\.(pdf|png|jpe?g|webp)$/i : /\.(pdf|jpe?g)$/i;
const MAX_SIZE_BYTES = isMockMode ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
const MAX_SIZE_LABEL = isMockMode ? '5 MB' : '2 MB';
const ACCEPT_ATTR = isMockMode ? '.pdf,.png,.jpg,.jpeg,.webp' : '.pdf,.jpg,.jpeg';

export function IdProofUpload({ onNotify }) {
  const { user, primaryAccount, refreshOverview } = useAuth();
  const fileInputRef = useRef(null);
  const [docType, setDocType] = useState(primaryAccount?.kyc?.docType || 'Passport');
  const [docNumber, setDocNumber] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [localSuccess, setLocalSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const kyc = primaryAccount?.kyc || { status: 'Not Submitted' };
  const isDisabled = !primaryAccount || loading;

  const handleFileChange = (file) => {
    if (!file || !primaryAccount) return;
    setSubmitError('');
    setLocalSuccess('');

    const validMime = ALLOWED_MIME.includes(file.type);
    const validExt = ALLOWED_EXT.test(file.name || '');
    if (!validMime && !validExt) {
      setErrors((p) => ({
        ...p,
        file: isMockMode
          ? 'Upload a PDF, PNG, JPG, or WEBP document.'
          : 'Upload a PDF or JPEG/JPG document.',
      }));
      return;
    }
    if (file.size <= 0) {
      setErrors((p) => ({ ...p, file: 'Selected file is empty. Choose a valid document.' }));
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setErrors((p) => ({ ...p, file: `File size must be under ${MAX_SIZE_LABEL}.` }));
      return;
    }
    setErrors((p) => ({ ...p, file: '' }));
    setSelectedFile(file);
  };

  const clearSelectedFile = (e) => {
    e.stopPropagation();
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validateForm = () => {
    const nextErrors = {};
    const trimmedDoc = docNumber.trim();
    if (!trimmedDoc || trimmedDoc.length < 5) {
      nextErrors.docNumber = 'Enter a valid document ID number (at least 5 characters).';
    } else if (trimmedDoc.length > 30) {
      nextErrors.docNumber = 'Document ID number must be 30 characters or fewer.';
    } else if (!/^[A-Za-z0-9\-\s]+$/.test(trimmedDoc)) {
      nextErrors.docNumber = 'Document number can only contain letters, numbers, spaces, or hyphens.';
    }

    if (!selectedFile) {
      nextErrors.file = 'Please attach a scanned copy or photo of your ID document.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setLocalSuccess('');

    if (!primaryAccount) {
      setSubmitError('Please create a bank account before submitting ID proof.');
      return;
    }

    if (!validateForm()) return;

    setLoading(true);
    try {
      await bankService.uploadIdProof(user.id, primaryAccount.id, {
        docType,
        docNumber: docNumber.trim(),
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        contentType: selectedFile.type,
        file: selectedFile,
      });
      await refreshOverview();
      setDocNumber('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      const msg = 'ID proof submitted for KYC verification (status: Pending Review).';
      setLocalSuccess(msg);
      onNotify?.({ type: 'success', message: msg });
    } catch (err) {
      setSubmitError(err.message || 'Failed to upload ID proof.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card
      title="ID Proof & KYC Verification"
      subtitle="Upload government-issued identification to verify your NovaBank profile"
      action={
        <Badge variant={KYC_BADGE[kyc.status] || 'neutral'}>
          {kyc.status === 'Verified' ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <ShieldAlert className="w-3 h-3" />
          )}
          {kyc.status || 'Not Submitted'}
        </Badge>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {!primaryAccount && (
          <Alert
            type="info"
            title="Bank Account Required"
            message="Open your NovaBank account above before uploading KYC identification documents."
          />
        )}

        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
        )}

        {localSuccess && (
          <Alert type="success" message={localSuccess} onClose={() => setLocalSuccess('')} />
        )}

        {kyc.fileName && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <FileCheck2 className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-navy-900 truncate">
                  {kyc.docType} &bull; {kyc.docNumber}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  File: {kyc.fileName} &bull; Uploaded {formatDateShort(kyc.uploadedAt)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!isMockMode && kyc.s3Key && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await bankService.getKycDocumentUrl(primaryAccount.id);
                      if (res?.downloadUrl) {
                        window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
                      }
                    } catch (err) {
                      setSubmitError(err.message || 'Unable to open uploaded document.');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <span>View</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
              <Badge variant={KYC_BADGE[kyc.status] || 'neutral'}>{kyc.status}</Badge>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            id="kyc-doc-type"
            label="Document Type"
            value={docType}
            disabled={isDisabled}
            onChange={(e) => setDocType(e.target.value)}
            options={[
              { value: 'Passport', label: 'Passport' },
              { value: 'Driver License', label: 'Driver License' },
              { value: 'National ID', label: 'National ID Card' },
              { value: 'Tax ID', label: 'Government Tax ID' },
            ]}
          />
          <Input
            id="kyc-doc-number"
            label="Document Number"
            placeholder="Enter ID number"
            maxLength={30}
            disabled={isDisabled}
            value={docNumber}
            error={errors.docNumber}
            onChange={(e) => {
              setDocNumber(e.target.value);
              setSubmitError('');
              setLocalSuccess('');
              if (errors.docNumber) setErrors((p) => ({ ...p, docNumber: '' }));
            }}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Upload Document Scan ({isMockMode ? 'PDF, PNG, JPG' : 'PDF, JPEG/JPG'} — max{' '}
            {MAX_SIZE_LABEL})
          </label>
          <div
            onClick={() => !isDisabled && fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!isDisabled) handleFileChange(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
              isDisabled
                ? 'border-slate-200 bg-slate-100/70 opacity-60 cursor-not-allowed'
                : errors.file
                ? 'border-rose-300 bg-rose-50/40 cursor-pointer'
                : 'border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 bg-slate-50/50 cursor-pointer'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              disabled={isDisabled}
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
            <UploadCloud className="w-7 h-7 text-blue-600 mx-auto mb-2" />
            {selectedFile ? (
              <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
                <div className="text-left">
                  <p className="text-sm font-semibold text-navy-900">{selectedFile.name}</p>
                  <p className="text-xs text-slate-500">
                    {(selectedFile.size / 1024).toFixed(1)} KB &bull; Ready to submit
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  aria-label="Remove selected file"
                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div>
                <p className="text-sm font-semibold text-navy-900">
                  Click to select file or drag &amp; drop
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Encrypted before upload to NovaBank KYC vault
                </p>
              </div>
            )}
          </div>
          {errors.file && <p className="text-xs font-medium text-rose-600 mt-1.5">{errors.file}</p>}
        </div>

        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            icon={UploadCloud}
            loading={loading}
            disabled={!primaryAccount}
          >
            Submit ID Proof
          </Button>
        </div>
      </form>
    </Card>
  );
}
