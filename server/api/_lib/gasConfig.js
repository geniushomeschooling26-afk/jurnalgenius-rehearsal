function envValue(name) {
  return String(process.env[name] || '').trim();
}

export function getGasConfig() {
  // There is no isolated Google Sheets/GAS staging service yet. A Preview
  // must not send fixture journals or facility records to the live spreadsheet,
  // even if Production GAS variables accidentally overlap Preview scope.
  if (process.env.VERCEL_ENV === 'preview') {
    return { url: '', apiSecret: '', configured: false };
  }
  const url = envValue('GAS_WEB_APP_URL');
  const apiSecret = envValue('GAS_API_SECRET');
  return {
    url,
    apiSecret,
    configured: Boolean(url && apiSecret.length >= 32),
  };
}

export function requireGasConfig() {
  const config = getGasConfig();
  if (!config.url) throw new Error('GAS_WEB_APP_URL_MISSING');
  if (!config.apiSecret) throw new Error('GAS_API_SECRET_MISSING');
  if (config.apiSecret.length < 32) throw new Error('GAS_API_SECRET_TOO_SHORT');
  return config;
}

export function withGasApiSecret(payload, apiSecret) {
  return { ...payload, apiSecret };
}
