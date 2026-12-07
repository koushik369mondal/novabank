import { useRef, useState } from 'react';
import { CheckCircle2, FileCheck2, ShieldAlert, UploadCloud } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService } from '../../services/bankService';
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
  'Not Submitted': 'neutral',
};

export function IdProofUpload({ onNotify }) {
  const { user, primaryAccount, refreshOverview } = useAuth();
  const fileInputRef = useRef(null);
  const [docType, setDocType] = useState(primaryAccount?.kyc?.docType || 'Passport');
  const [docNumber, setDocNumber] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [loading, setLoading] = useState(false);

  const kyc = primaryAccount?.kyc || { status: 'Not Submitted' };

  const handleFileChange = (file) => {
    if (!file) return;
    const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setErrors((p) => ({ ...p, file: 'Upload a PDF, PNG, JPG, or WEBP document.' }));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrors((p) => ({ ...p, file: 'File size must be under 5 MB.' }));
      return;
    }
    setErrors((p) => ({ ...p, file: '' }));
    setSelectedFile(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!primaryAccount) {
      setSubmitError('Please create a bank account before submitting ID proof.');
      return;
    }

    const nextErrors = {};
    if (!docNumber.trim() || docNumber.trim().length < 5) {
      nextErrors.docNumber = 'Enter a valid document ID number (at least 5 characters).';
    }
    if (!selectedFile) {
      nextErrors.file = 'Please attach a scanned copy or photo of your ID document.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setLoading(true);
    try {
      await bankService.uploadIdProof(user.id, primaryAccount.id, {
        docType,
        docNumber,
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
      });
      await refreshOverview();
      setDocNumber('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify?.('ID proof submitted for KYC verification.');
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
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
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
            <Badge variant={KYC_BADGE[kyc.status] || 'neutral'}>{kyc.status}</Badge>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            id="kyc-doc-type"
            label="Document Type"
            value={docType}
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
            value={docNumber}
            error={errors.docNumber}
            onChange={(e) => {
              setDocNumber(e.target.value);
              if (errors.docNumber) setErrors((p) => ({ ...p, docNumber: '' }));
            }}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Upload Document Scan (PDF, PNG, JPG — max 5 MB)
          </label>
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFileChange(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors ${
              errors.file
                ? 'border-rose-300 bg-rose-50/40'
                : 'border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 bg-slate-50/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
            <UploadCloud className="w-7 h-7 text-blue-600 mx-auto mb-2" />
            {selectedFile ? (
              <div>
                <p className="text-sm font-semibold text-navy-900">{selectedFile.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {(selectedFile.size / 1024).toFixed(1)} KB &bull; Click to replace
                </p>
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
