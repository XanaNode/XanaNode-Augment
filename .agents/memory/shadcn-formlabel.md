---
name: shadcn FormLabel outside FormField
description: shadcn/ui FormLabel throws a runtime error when rendered outside a FormField context.
---

**Rule:** Only use `<FormLabel>` directly inside a `<FormField>` render prop. For section headings or standalone labels in a form, use a plain `<label>` element with equivalent Tailwind classes.

**Why:** `FormLabel` calls `useFormField()` internally, which throws "useFormField should be used within <FormField>" when no FormFieldContext is present. This is a runtime error, not a TypeScript error, so it passes typecheck but crashes in the browser.

**How to apply:** Any time you see a `<FormLabel>` that is NOT the direct child of a `<FormField>` render prop (e.g. a label for a Tabs group or a fieldset header), replace it with `<label className="text-sm font-medium leading-none ...">`.
