import { useState } from 'react';
import { Mail, MapPin, Phone, Save, Tag, User } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService, isMockMode } from '../../services/bankService';
import { validateEmail, validateFullName, validateMobile } from '../../utils/validators';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';

export function EditAccountForm({ onNotify }) {
  const { user, primaryAccount, refreshOverview } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [mobile, setMobile] = useState(user?.mobile || '');
  const [email, setEmail] = useState(user?.email || '');
  const [address, setAddress] = useState(user?.address || '');
  const [nickname, setNickname] = useState(primaryAccount?.nickname || '');
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [localSuccess, setLocalSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const validateForm = () => {
    const nextErrors = {};
    const nameErr = validateFullName(fullName);
    const mobileErr = validateMobile(mobile);
    const emailErr = email.trim() ? validateEmail(email) : '';

    if (nameErr) nextErrors.fullName = nameErr;
    if (mobileErr) nextErrors.mobile = mobileErr;
    if (emailErr) nextErrors.email = emailErr;

    if (primaryAccount && nickname.trim().length > 40) {
      nextErrors.nickname = 'Account nickname must be 40 characters or fewer.';
    } else if (primaryAccount && nickname.trim().length > 0 && nickname.trim().length < 2) {
      nextErrors.nickname = 'Account nickname must be at least 2 characters.';
    }

    if (address.trim().length > 160) {
      nextErrors.address = 'Address must be 160 characters or fewer.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setLocalSuccess('');

    if (!validateForm()) return;

    setLoading(true);
    try {
      await bankService.updateAccountDetails(user.id, primaryAccount?.id || '', {
        fullName: fullName.trim(),
        mobile: mobile.trim(),
        email: email.trim(),
        address: address.trim(),
        nickname: nickname.trim(),
      });
      await refreshOverview();
      const msg = 'Account holder details updated successfully.';
      setLocalSuccess(msg);
      onNotify?.({ type: 'success', message: msg });
    } catch (err) {
      setSubmitError(err.message || 'Unable to save profile updates.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card
      title="Edit Account Details"
      subtitle="Update your registered contact information and primary account label"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
        )}
        {localSuccess && (
          <Alert type="success" message={localSuccess} onClose={() => setLocalSuccess('')} />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            id="edit-fullname"
            label="Full Name"
            icon={User}
            value={fullName}
            error={errors.fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              setSubmitError('');
              setLocalSuccess('');
              if (errors.fullName) setErrors((p) => ({ ...p, fullName: '' }));
            }}
          />

          <Input
            id="edit-mobile"
            label="Mobile Number"
            type="tel"
            inputMode="numeric"
            icon={Phone}
            disabled={!isMockMode}
            hint={
              isMockMode
                ? 'Unique per NovaBank profile (10 digits)'
                : 'Registered mobile number cannot be changed'
            }
            value={mobile}
            error={errors.mobile}
            onChange={(e) => {
              setMobile(e.target.value);
              setSubmitError('');
              setLocalSuccess('');
              if (errors.mobile) setErrors((p) => ({ ...p, mobile: '' }));
            }}
          />

          <Input
            id="edit-email"
            label="Email Address"
            type="email"
            placeholder="name@example.com"
            icon={Mail}
            value={email}
            error={errors.email}
            onChange={(e) => {
              setEmail(e.target.value);
              setSubmitError('');
              setLocalSuccess('');
              if (errors.email) setErrors((p) => ({ ...p, email: '' }));
            }}
          />

          <Input
            id="edit-nickname"
            label="Account Nickname"
            placeholder={primaryAccount ? 'Primary Everyday Account' : 'Create an account first'}
            icon={Tag}
            maxLength={40}
            disabled={!primaryAccount}
            value={nickname}
            error={errors.nickname}
            onChange={(e) => {
              setNickname(e.target.value);
              setSubmitError('');
              setLocalSuccess('');
              if (errors.nickname) setErrors((p) => ({ ...p, nickname: '' }));
            }}
          />
        </div>

        <Input
          id="edit-address"
          label="Residential / Mailing Address"
          placeholder="Street, City, State, Postal Code"
          icon={MapPin}
          maxLength={160}
          value={address}
          error={errors.address}
          onChange={(e) => {
            setAddress(e.target.value);
            setSubmitError('');
            setLocalSuccess('');
            if (errors.address) setErrors((p) => ({ ...p, address: '' }));
          }}
        />

        <div className="flex justify-end pt-1">
          <Button type="submit" variant="primary" icon={Save} loading={loading}>
            Save Account Changes
          </Button>
        </div>
      </form>
    </Card>
  );
}
