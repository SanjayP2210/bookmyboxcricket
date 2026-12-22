import type { WebsiteTheme } from '@bookmyboxcricket/shared';

export const TEMPLATES_TAB_PATH = '/business/website?section=templates';

/** The full preview of one template, with the business's saved content. */
export const templatePreviewPath = (id: WebsiteTheme) => `/business/website/templates/${id.toLowerCase().replace(/_/g, '-')}`;

/** The template id from a preview address segment (`arena-pro` → `ARENA_PRO`). */
export const templateIdFromPath = (segment: string) => segment.toUpperCase().replace(/-/g, '_');
