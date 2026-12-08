export const DEFAULT_API =
  'https://script.google.com/macros/s/AKfycbxSrbVC5nONLVcSLugthCPYglkEW92Uw6_uNkDgYSh0tb2J3oyFpERxXDpqbDv_04Y9Qw/exec';

function resolveDefaultApkUrl(): string {
  const envUrl = import.meta.env.VITE_APK_URL;
  if (envUrl && envUrl.trim() && envUrl.trim() !== '/jajali.apk') {
    return envUrl.trim();
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.github.io')) {
      const owner = host.split('.')[0];
      const repo = window.location.pathname.split('/').filter(Boolean)[0];
      if (owner && repo) {
        return `https://github.com/${owner}/${repo}/releases/latest/download/jajali.apk`;
      }
    }
  }
  return '/jajali.apk';
}

export const DEFAULT_APK_URL: string = resolveDefaultApkUrl();

export const CUSTOMER_FIELDS: ReadonlyArray<[string, string]> = [
  ['country', 'Country'],
  ['state', 'State'],
  ['district', 'District'],
  ['address', 'Address'],
  ['pincode', 'Pincode'],
  ['post', 'Post'],
  ['problem', 'Problem'],
  ['product', 'Product'],
  ['amount', 'Amount (Rs)'],
  ['other', 'Other'],
];

export const ORDER_STATUS_OPTIONS = [
  '',
  'New',
  'Confirmed',
  'Packed',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Returned',
] as const;

export const CALL_STATUS_OPTIONS = [
  '',
  'Interested',
  'Not Interested',
  'Follow-up',
  'Closed',
] as const;

export const PERMISSION_FIELDS: ReadonlyArray<[string, string]> = [
  ['name', 'Naam'],
  ...CUSTOMER_FIELDS.filter(([k]) => k !== 'amount' && k !== 'other'),
  ['amount', 'Amount (Rs)'],
  ['other', 'Other'],
  ['order_status', 'Order status'],
  ['status', 'Status'],
  ['notes', 'Notes'],
  ['followup', 'Follow-up'],
];
