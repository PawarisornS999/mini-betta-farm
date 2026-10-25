---
name: project-ui
description: Build or revise UI in the Mini Betta Farm project using its existing reusable components and admin patterns.
---

# Project UI

When changing a page or component in this project, inspect nearby screens and the reusable UI components before adding new markup or styling.

- For shared buttons, cards, badges, loading states, and empty states, check `src/lib/ui/` and its exports in `src/lib/ui/index.tsx`.
- For text and date fields, use `Input` and `DatePicker` from `src/components/ui/` when their behavior fits. The date picker composes shadcn-style `Popover` and `Calendar` and handles one calendar date, without a time value.
- For selection controls, use `src/components/BaseDropdown.tsx` where its options and interaction fit.
- For confirmations, use `src/components/Modal.tsx`; follow existing admin examples for status-changing actions.
- Keep admin pages consistent with `src/components/admin/` and the spacing supplied by `AdminShell`. Use local markup when the shared component does not fit the required behavior.
- Preserve accessible labels, button types, disabled or loading states, and Thai/English text behavior already present on the page.
- After editing, run TypeScript and targeted ESLint checks. Preserve unrelated work in the working tree.
