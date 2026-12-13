import { describe, expect, it } from "vitest";
import { Tag } from "lucide-react";
import { CATEGORY_ICON_NAMES, calendarCategoryClass, categoryBandClass, categoryIcon, categoryNumber, categorySolidClass } from "./categoryStyle";

describe("category colors (tinted blocks)", () => {
  it("maps tokens to numbered classes and no category to the dashed grey", () => {
    expect(categoryNumber("category-3")).toBe(3);
    expect(categoryNumber("category-9")).toBeNull();
    expect(categoryNumber(null)).toBeNull();
    expect(calendarCategoryClass("category-7")).toBe("tm-cat-7");
    expect(calendarCategoryClass(undefined)).toBe("tm-cat-none");
    expect(categorySolidClass("category-2")).toBe("bg-category-2 text-on-accent");
    expect(categorySolidClass(null)).toContain("border-dashed");
    expect(categoryBandClass("category-4")).toBe("bg-category-4-soft");
    expect(categoryBandClass(null)).toBe("");
  });

  it("has an icon for every name the backend guesses, and a tag for anything else", () => {
    for (const name of ["briefcase", "book", "graduation-cap", "code", "dumbbell", "heart", "house", "users", "shopping-cart", "plane", "stethoscope", "wallet", "music"]) {
      expect(CATEGORY_ICON_NAMES).toContain(name);
      expect(categoryIcon(name)).not.toBe(Tag);
    }
    expect(categoryIcon("tag")).toBe(Tag);
    expect(categoryIcon("no-such-icon")).toBe(Tag);
    expect(categoryIcon(null)).toBe(Tag);
  });
});
