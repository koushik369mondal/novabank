import axios from 'axios';

const TOKEN_STORAGE_KEY = 'novabank_auth_token';

/**
 * Pre-configured Axios client for AWS API Gateway + AWS Lambda integration.
 * Set VITE_API_BASE_URL and VITE_USE_MOCK_API=false in .env when deploying.
 */
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const serverMessage =
      error?.response?.data?.message ||
      error?.response?.data?.error ||
      error?.message ||
      'An unexpected network error occurred.';

    const normalizedError = new Error(serverMessage);
    normalizedError.status = error?.response?.status || 500;
    normalizedError.code = error?.response?.data?.code || 'API_ERROR';
    return Promise.reject(normalizedError);
  }
);

export { TOKEN_STORAGE_KEY };
