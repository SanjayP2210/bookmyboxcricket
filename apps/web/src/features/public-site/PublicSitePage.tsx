import { useParams } from 'react-router';
import { PublicSlugPage } from './PublicSiteView';

/**
 * `/sites/:slug` inside the admin app's router (an in-app navigation to a website). A direct visit never gets here: a
 * page load at `/sites/<slug>` starts the lightweight website app instead (`lib/entry-mode.ts`).
 */
export function PublicSitePage() {
  const { slug = '' } = useParams();
  return <PublicSlugPage slug={slug} />;
}
