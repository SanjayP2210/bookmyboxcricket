import type { WebsiteTemplateId } from '@bookmyboxcricket/shared';
import { activeClub } from './active-club';
import { arenaPro } from './arena-pro';
import { boxArena } from './box-arena';
import { cricketZone } from './cricket-zone';
import { eliteClub } from './elite-club';
import { playSpace } from './play-space';
import { primeSports } from './prime-sports';
import { sportsHub } from './sports-hub';
import { urbanArena } from './urban-arena';
import { victoryGround } from './victory-ground';
import type { SiteTemplate } from './types';

/**
 * Every gallery template's renderer, by stable id. Adding a template: add its id and catalogue entry in the shared
 * package, write its file here and register it. The page renderer needs no change.
 */
export const SITE_TEMPLATES: Record<WebsiteTemplateId, SiteTemplate> = {
  ARENA_PRO: arenaPro,
  ELITE_CLUB: eliteClub,
  CRICKET_ZONE: cricketZone,
  PLAY_SPACE: playSpace,
  SPORTS_HUB: sportsHub,
  URBAN_ARENA: urbanArena,
  VICTORY_GROUND: victoryGround,
  PRIME_SPORTS: primeSports,
  BOX_ARENA: boxArena,
  ACTIVE_CLUB: activeClub,
};
