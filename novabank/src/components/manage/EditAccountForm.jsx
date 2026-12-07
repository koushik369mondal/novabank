import { useState } from 'react';
import { Mail, MapPin, Phone, Save, Tag, User } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService } from '../../services/bankService';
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
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    const nextErrors = {};
    const nameErr = validateFullName(fullName);
    const mobileErr = validateMobile(mobile);
    const emailErr = email.trim() ? validateEmail(email) : '';

    if (nameErr) nextErrors.fullName = nameErr;
    if (mobileErr) nextErrors.mobile = mobileErr;
    if (emailErr) nextErrors.email = emailErr;

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setLoading(true);
    try {
      await bankService.updateAccountDetails(user.id, primaryAccount?.id || '', {
        fullName,
        mobile,
        email,
        address,
        nickname,
      });
      await refreshOverview();
      onNotify?.('Account holder details updated successfully.');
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
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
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
              if (errors.fullName) setErrors((p) => ({ ...p, fullName: '' }));
            }}
          />

          <Input
            id="edit-mobile"
            label="Mobile Number"
            icon={Phone}
            value={mobile}
            error={errors.mobile}
            onChange={(e) => {
              setMobile(e.target.value);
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
              if (errors.email) setErrors((p) => ({ ...p, email: '' }));
            }}
          />

          <Input
            id="edit-nickname"
            label="Primary Account Nickname"
            placeholder="Primary Everyday Account"
            icon={Tag}
            disabled={!primaryAccount}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
        </div>

        <Input
          id="edit-address"
          label="Residential / Mailing Address"
          placeholder="Street, City, State, Postal Code"
          icon={MapPin}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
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
