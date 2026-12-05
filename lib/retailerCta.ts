// Visibility + label rules for retailer CTAs. Backed by the per-retailer
// *Url / *ValidationStatus / *IsExact fields written to BookCatalog rows by
// the bookshopUrlValidator pipeline. Unknown future status strings fall
// through to the normal label so the app never crashes on a new status.

export type RetailerKey = 'amazonKindle' | 'audible' | 'bookshop';

export type RetailerValidationStatus =
  | 'valid'
  | 'repaired'
  | 'fallback_isbn_search'
  | 'fallback_title_search'
  | 'no_match'
  | 'manual_broken'
  | 'check_failed';

export type RetailerCTAFields = {
  amazonKindleUrl?: string | null;
  amazonKindleValidationStatus?: RetailerValidationStatus | string | null;
  amazonKindleIsExact?: boolean | null;
  audibleUrl?: string | null;
  audibleValidationStatus?: RetailerValidationStatus | string | null;
  audibleIsExact?: boolean | null;
  bookshopUrl?: string | null;
  bookshopValidationStatus?: RetailerValidationStatus | string | null;
  bookshopIsExact?: boolean | null;
  // Set in admin (Search & Edit): hide that retailer's button.
  kindleHidden?: boolean | null;
  audibleHidden?: boolean | null;
  bookshopHidden?: boolean | null;
};

export type RetailerCTAState =
  | { visible: false }
  | {
      visible: true;
      url: string;
      label: string;
      isFallback: boolean;
      validationStatus: string | null;
    };

const LABELS: Record<RetailerKey, { normal: string; fallback: string }> = {
  amazonKindle: { normal: 'Amazon',   fallback: 'Amazon'   },
  audible:      { normal: 'Audible',  fallback: 'Audible'  },
  bookshop:     { normal: 'Bookshop', fallback: 'Bookshop' },
};

export const RETAILERS: RetailerKey[] = ['amazonKindle', 'audible', 'bookshop'];

// Maps the helper's retailer key to the short id stored in user
// profiles (preferredRetailer) and analytics — pre-existing profiles
// hold 'amazon', not 'amazonKindle'.
export const RETAILER_PROFILE_ID: Record<RetailerKey, string> = {
  amazonKindle: 'amazon',
  audible: 'audible',
  bookshop: 'bookshop',
};

const HIDDEN_FLAG: Record<RetailerKey, 'kindleHidden' | 'audibleHidden' | 'bookshopHidden'> = {
  amazonKindle: 'kindleHidden',
  audible: 'audibleHidden',
  bookshop: 'bookshopHidden',
};

// Bookshop links the app uses as-is: one set by hand in admin ('manual'), or
// an auto link the validator confirmed. Other stored links often point at a
// different edition, so those get the title+author search instead.
const BOOKSHOP_TRUSTED = new Set(['manual', 'valid', 'repaired']);

export function getRetailerCTA(
  fields: RetailerCTAFields & { title?: string | null; primaryAuthor?: string | null },
  retailer: RetailerKey,
): RetailerCTAState {
  const url = fields[`${retailer}Url`];
  const status = fields[`${retailer}ValidationStatus`] ?? null;

  if (fields[HIDDEN_FLAG[retailer]] === true) return { visible: false };

  if (retailer === 'bookshop') {
    // The API's link when it's a manual or validated one.
    if (url && status && BOOKSHOP_TRUSTED.has(status)) {
      return {
        visible: true,
        url,
        label: LABELS.bookshop.normal,
        isFallback: false,
        validationStatus: status,
      };
    }
    // Otherwise a title+author search, which finds the book whatever the
    // edition (stored product URLs often key to another edition's ISBN).
    // (/beta-search confirmed live.)
    const rawTitle = (fields.title ?? '')
      .split('|')[0]
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/\bA Novel\b/gi, '')
      .trim();
    const terms = [rawTitle, fields.primaryAuthor ?? '']
      .filter(Boolean)
      .join(' ')
      .trim()
      .toLowerCase();
    if (!terms) return { visible: false };
    return {
      visible: true,
      url: `https://bookshop.org/beta-search?keywords=${encodeURIComponent(terms)}`,
      label: LABELS.bookshop.normal,
      isFallback: true,
      validationStatus: status,
    };
  }

  if (!url) return { visible: false };
  if (status === 'no_match' || status === 'manual_broken') {
    return { visible: false };
  }

  const isFallback =
    status === 'fallback_isbn_search' || status === 'fallback_title_search';

  return {
    visible: true,
    url,
    label: isFallback ? LABELS[retailer].fallback : LABELS[retailer].normal,
    isFallback,
    validationStatus: status,
  };
}
