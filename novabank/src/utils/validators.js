export function validateFullName(name) {
  const trimmed = (name || '').trim();
  if (!trimmed) return 'Full name is required.';
  if (trimmed.length < 3) return 'Full name must be at least 3 characters.';
  if (!/^[a-zA-Z\s.'-]+$/.test(trimmed)) {
    return 'Full name can only contain letters, spaces, periods, hyphens, and apostrophes.';
  }
  return '';
}

export function validateMobile(mobile) {
  const digits = (mobile || '').replace(/\D/g, '');
  if (!digits) return 'Mobile number is required.';
  if (!/^\d{10}$/.test(digits)) return 'Enter a valid 10-digit mobile number.';
  return '';
}

export function validatePassword(password, isRegister = false) {
  if (!password) return 'Password is required.';
  if (password.length < 6) return 'Password must be at least 6 characters.';
  if (isRegister && !/(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return '';
}

export function validateAmount(value, { min = 1, max = 1000000, availableBalance = null } = {}) {
  if (value === '' || value === null || value === undefined) {
    return 'Amount is required.';
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return 'Enter a valid amount greater than 0.';
  }
  if (num < min) {
    return `Minimum amount is $${min.toFixed(2)}.`;
  }
  if (num > max) {
    return `Maximum single transaction limit is $${max.toLocaleString()}.`;
  }
  if (availableBalance !== null && num > availableBalance) {
    return 'Insufficient available balance for this withdrawal.';
  }
  return '';
}

export function validateEmail(email) {
  const trimmed = (email || '').trim();
  if (!trimmed) return 'Email address is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Enter a valid email address.';
  }
  return '';
}
