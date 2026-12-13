import {
  BookOpen,
  Briefcase,
  Code,
  Dumbbell,
  GraduationCap,
  Heart,
  House,
  Music,
  Plane,
  ShoppingCart,
  Star,
  Stethoscope,
  Tag,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/**
 * Category icons ("Tinted blocks", docs/design/category-colors): every category has an icon as well as
 * a color and its name, so color is never the only clue. Names match the backend's guesses
 * (backend/app/services/categories.py ICON_GUESSES); unknown names fall back to the tag.
 */
export const CATEGORY_ICONS = {
  tag: Tag,
  briefcase: Briefcase,
  book: BookOpen,
  "graduation-cap": GraduationCap,
  code: Code,
  dumbbell: Dumbbell,
  heart: Heart,
  house: House,
  users: Users,
  "shopping-cart": ShoppingCart,
  plane: Plane,
  stethoscope: Stethoscope,
  wallet: Wallet,
  music: Music,
  star: Star,
} satisfies Record<string, LucideIcon>;

export type CategoryIconName = keyof typeof CATEGORY_ICONS;
export const CATEGORY_ICON_NAMES = Object.keys(CATEGORY_ICONS) as CategoryIconName[];

export function categoryIcon(name: string | null | undefined): LucideIcon {
  return (CATEGORY_ICONS as Record<string, LucideIcon>)[name ?? ""] ?? Tag;
}

/** 1..8 for a category color token, or null (no category / unknown token). */
export function categoryNumber(token: string | null | undefined): number | null {
  const m = /^category-([1-8])$/.exec(token ?? "");
  return m ? Number(m[1]) : null;
}

/** Calendar block class: `tm-cat-3`, or `tm-cat-none` (grey with a dashed line) when there is no category. */
export function calendarCategoryClass(token: string | null | undefined): string {
  const n = categoryNumber(token);
  return n ? `tm-cat-${n}` : "tm-cat-none";
}

// Written out in full so Tailwind sees every class.
const SOLID = [
  "bg-category-1 text-on-accent",
  "bg-category-2 text-on-accent",
  "bg-category-3 text-on-accent",
  "bg-category-4 text-on-accent",
  "bg-category-5 text-on-accent",
  "bg-category-6 text-on-accent",
  "bg-category-7 text-on-accent",
  "bg-category-8 text-on-accent",
];
const BAND = [
  "bg-category-1-soft",
  "bg-category-2-soft",
  "bg-category-3-soft",
  "bg-category-4-soft",
  "bg-category-5-soft",
  "bg-category-6-soft",
  "bg-category-7-soft",
  "bg-category-8-soft",
];
const RING = [
  "ring-category-1",
  "ring-category-2",
  "ring-category-3",
  "ring-category-4",
  "ring-category-5",
  "ring-category-6",
  "ring-category-7",
  "ring-category-8",
];

/** Solid chip: the category color with white text (all eight pass 4.5:1). */
export function categorySolidClass(token: string | null | undefined): string {
  const n = categoryNumber(token);
  return n ? SOLID[n - 1]! : "border border-dashed border-strong bg-canvas text-ink";
}

/** Light wash for the top band of a task card; empty for no category. */
export function categoryBandClass(token: string | null | undefined): string {
  const n = categoryNumber(token);
  return n ? BAND[n - 1]! : "";
}

/** Selection ring in the color pickers. */
export function categoryRingClass(token: string | null | undefined): string {
  const n = categoryNumber(token);
  return n ? RING[n - 1]! : "ring-strong";
}
