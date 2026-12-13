import { createElement } from "react";
import { categoryIcon } from "../lib/categoryStyle";

/** A category's icon by name (decorative: the name is always shown or read out next to it). */
export function CategoryIcon({ name, className }: { name: string | null | undefined; className?: string }) {
  return createElement(categoryIcon(name), { "aria-hidden": true, className });
}
