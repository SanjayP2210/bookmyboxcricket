/**
 * Creates demo businesses with published websites, so the public site renderer can be tried locally before the
 * publish workflow exists. LOCAL DATABASES ONLY: it reads `LOCAL_SEED_MONGODB_URI` (never `MONGODB_URI`) and refuses
 * anything but localhost, so it cannot touch Atlas or production by accident.
 *
 *   LOCAL_SEED_MONGODB_URI=mongodb://127.0.0.1:27017/bookmybox-local npm run db:seed:demo-websites
 *
 * Images are Cloudinary's public demo sample, so no credentials are needed. Re-running skips what already exists.
 */
import { websiteConfigSchema, facilityNameKey, toStoredPublishedContent, toStoredWebsiteConfig } from '@bookmyboxcricket/shared';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Business } from '../modules/businesses/businesses.model.js';
import { Facility } from '../modules/facilities/facilities.model.js';
import { buildWebsiteContent } from '../modules/websites/website-snapshot.js';
import { WebsiteMedia } from '../modules/websites/website-media.model.js';
import { BusinessWebsite } from '../modules/websites/websites.model.js';

const LOCAL_URI = /^mongodb:\/\/(?:[^@/]+@)?(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/;

export function assertLocalDatabase(uri: string | undefined): string {
  if (!uri) throw new Error('Set LOCAL_SEED_MONGODB_URI to a local MongoDB, e.g. mongodb://127.0.0.1:27017/bookmybox-local');
  if (!LOCAL_URI.test(uri)) throw new Error('Refusing to seed: LOCAL_SEED_MONGODB_URI must point at localhost.');
  return uri;
}

const demoImage = (name: string) => `https://res.cloudinary.com/demo/image/upload/${name}`;

interface DemoSite {
  name: string;
  slug: string;
  status: 'PUBLISHED' | 'DRAFT';
  theme: 'MODERN_SPORTS' | 'PREMIUM_SPORTS' | 'CLASSIC_SPORTS';
  tagline: string;
  about: string;
  primaryColor: string | null;
  facilities: { name: string; description: string | null }[];
  phone: string;
  bookingUrl: string | null;
  gallery: string[];
}

const DEMO_SITES: DemoSite[] = [
  {
    name: 'Boundarybox',
    slug: 'boundarybox',
    status: 'PUBLISHED',
    theme: 'MODERN_SPORTS',
    tagline: 'Box cricket under lights',
    about: 'Demo content for local testing. Two turf boxes and floodlights.',
    primaryColor: null,
    facilities: [
      { name: 'Box A', description: 'Turf pitch' },
      { name: 'Box B', description: null },
    ],
    phone: '+91 98765 43210',
    bookingUrl: 'https://example.com/book/boundarybox',
    gallery: ['sample.jpg', 'sample.jpg'],
  },
  {
    name: 'Night Owl Arena',
    slug: 'night-owl-arena',
    status: 'PUBLISHED',
    theme: 'PREMIUM_SPORTS',
    tagline: 'After-dark cricket',
    about: 'Demo content for local testing. One court, open late.',
    primaryColor: '#c9a24d',
    facilities: [{ name: 'Court 1', description: 'Open until midnight' }],
    phone: '+91 90000 11111',
    bookingUrl: null,
    gallery: [],
  },
  {
    name: 'Classic Greens',
    slug: 'classic-greens',
    status: 'PUBLISHED',
    theme: 'CLASSIC_SPORTS',
    tagline: 'Simple, friendly cricket',
    about: 'Demo content for local testing.',
    primaryColor: null,
    facilities: [],
    phone: '+91 91111 22222',
    bookingUrl: null,
    gallery: ['sample.jpg'],
  },
  {
    name: 'Unpublished Demo',
    slug: 'unpublished-demo',
    status: 'DRAFT',
    theme: 'MODERN_SPORTS',
    tagline: 'Draft only',
    about: 'This website is a draft, so the public address must say it is not available.',
    primaryColor: null,
    facilities: [],
    phone: '+91 92222 33333',
    bookingUrl: null,
    gallery: [],
  },
];

/** Creates the demo businesses that do not exist yet (matched by website address). Returns the addresses created. */
export async function seedDemoWebsites(): Promise<string[]> {
  const created: string[] = [];
  for (const demo of DEMO_SITES) {
    if (await BusinessWebsite.exists({ slug: demo.slug })) continue;

    const business = await Business.create({ name: demo.name, timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes: 30 });
    const facilities = await Facility.insertMany(
      demo.facilities.map((facility) => ({
        tenantId: business._id,
        name: facility.name,
        nameKey: facilityNameKey(facility.name),
        sport: 'box_cricket',
      })),
    );

    const config = websiteConfigSchema.parse({
      theme: demo.theme,
      primaryColor: demo.primaryColor,
      tagline: demo.tagline,
      about: demo.about,
      hero: { heading: demo.name, description: 'Demo content for local testing.' },
      contact: { phone: demo.phone, whatsapp: demo.phone, address: 'Demo address, Surat' },
      facilities: facilities.map((facility, index) => ({ facilityId: facility.id as string, description: demo.facilities[index]?.description ?? null })),
      whyChooseUs: [{ title: 'Floodlights', description: 'Play after dark' }],
      bookingUrl: demo.bookingUrl,
    });

    const website = await BusinessWebsite.create({
      tenantId: business._id,
      slug: demo.slug,
      status: demo.status,
      draft: toStoredWebsiteConfig(config),
      published: null,
      publishedAt: null,
    });

    await WebsiteMedia.insertMany(
      demo.gallery.map((file, index) => ({
        tenantId: business._id,
        businessWebsiteId: website._id,
        type: 'GALLERY',
        cloudinaryPublicId: `demo-${demo.slug}-${index}`,
        secureUrl: demoImage(file),
        format: 'jpg',
        bytes: 1000,
        altText: `${demo.name} photo ${index + 1}`,
        displayOrder: index,
      })),
    );

    if (demo.status === 'PUBLISHED') {
      const built = await buildWebsiteContent({ tenantId: business._id, websiteId: website._id, businessName: business.name, config });
      await BusinessWebsite.updateOne(
        { _id: website._id },
        {
          published: {
            version: 1,
            content: toStoredPublishedContent(built.content),
            sourceConfig: toStoredWebsiteConfig(config),
            mediaIds: built.mediaIds,
            galleryMediaIds: built.galleryMediaIds,
          },
          publishedAt: new Date(),
        },
      );
    }
    created.push(demo.slug);
  }
  return created;
}

async function main(): Promise<void> {
  await connectDatabase(assertLocalDatabase(process.env.LOCAL_SEED_MONGODB_URI));
  const created = await seedDemoWebsites();
  console.info(created.length > 0 ? `[seed] Created: ${created.join(', ')}` : '[seed] Demo websites already exist');
  console.info('[seed] Open http://localhost:5173/sites/boundarybox (also night-owl-arena, classic-greens, unpublished-demo)');
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop() ?? '')) {
  main()
    .catch((error: unknown) => {
      console.error('[seed] Failed:', error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => {
      disconnectDatabase().catch(() => undefined);
    });
}
