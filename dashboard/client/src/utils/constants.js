// Severity display config — single source of truth for all components
export const SEV_STYLE = {
  CRITICAL: { badge: 'badge badge-critical', color: 'var(--red)'    },
  RED:      { badge: 'badge badge-red',      color: 'var(--orange)' },
  YELLOW:   { badge: 'badge badge-yellow',   color: 'var(--amber)'  },
  NORMAL:   { badge: 'badge',                color: 'var(--green)'  },
};

export const STATUS_STYLE = {
  Open:         { color: 'var(--red)',   bg: 'var(--red-soft)'   },
  Acknowledged: { color: 'var(--amber)', bg: 'var(--amber-soft)' },
  Closed:       { color: 'var(--green)', bg: 'var(--green-soft)' },
};

export const SEV_ORDER    = { CRITICAL: 0, RED: 1, YELLOW: 2 };
export const STATUS_ORDER = { Open: 0, Acknowledged: 1, Closed: 2 };

export const POLL = {
  dashboard:   3_000,
  alerts:      5_000,
  headerStats: 5_000,
};
