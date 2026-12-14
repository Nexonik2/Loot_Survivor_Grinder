import type { DungeonMode } from "../types/agent";

const ART_BASE = "https://lootsurvivor.io";
const LOOT_DUNGEON_BEASTS_STATIC =
  "https://cdn.jsdelivr.net/npm/@provable-games/collectables@0.11.0/images/beasts/static/regular";
const LOOT_DUNGEON_BEASTS_ANIMATED =
  "https://cdn.jsdelivr.net/npm/@provable-games/collectables@0.11.0/images/beasts/animated/regular";

const at = (path: string) => `${ART_BASE}${path}`;

export const icon = {
  favicon: at("/favicon.png"),
  logo: at("/images/mobile/logo.png"),
  bag: at("/images/inventory.png"),
  skull: at("/images/skull.png"),
  gold: at("/images/mobile/gold.png"),
  potion: at("/images/life-potion.png"),
  dungeonTicket: at("/images/dungeon_ticket.png"),
  survivorToken: at("/images/survivor_token.png"),
};

const slugify = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]/g, "");

const snakeSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

export function animatedBeastArt(
  species: string,
  collection: DungeonMode = "lootBag"
): string {
  if (collection === "abstract") {
    return at(`/images/themes/abstract-nft/${snakeSlug(species)}.gif`);
  }
  return `${LOOT_DUNGEON_BEASTS_ANIMATED}/${slugify(species)}.gif`;
}

export function beastArt(species: string, collection: DungeonMode = "lootBag"): string {
  if (collection === "lootBag") {
    return `${LOOT_DUNGEON_BEASTS_STATIC}/${slugify(species)}.png`;
  }
  if (collection === "abstract") {
    return at(`/images/themes/abstract-shared/beasts/${snakeSlug(species)}.webp`);
  }
  return at(`/images/beasts/${slugify(species)}.png`);
}

export function lootArt(itemName: string): string {
  const slug = itemName.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return at(`/images/loot/${slug}.png`);
}

export function statArt(statName: string): string {
  return at(`/images/types/${statName[0].toUpperCase()}${statName.slice(1)}.svg`);
}
