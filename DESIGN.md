# VistaQ design system

VistaQ is a work tool. Agents open it on a phone between client meetings; managers use it on a desktop. Every screen should answer one question quickly and get out of the way. `pages/Dashboard.tsx` is the reference.

Built with Tailwind CSS v4 and shadcn/ui (Radix, `components.json`). Tokens live in `index.css`.

## Where things live

| Folder | Holds |
|---|---|
| `components/ui/` | shadcn/ui components, tuned for this app. Add more with `npx shadcn@latest add <name>` |
| `components/app/` | VistaQ's own shared pieces, built from `ui/` |
| `utils/format.ts` | `formatRM()` and `formatNumber()` for every figure on screen |

| Need | Use |
|---|---|
| Top of a page | `PageHeader` |
| Two or more related figures | `StatStrip` |
| Two to four views of the same content | `Segmented` |
| Search | `SearchInput` |
| A person | `PersonAvatar` beside their name |
| A failed request | `LoadError` with a retry, and the failure as `error` |
| Nothing to show | `EmptyState` |
| "Are you sure?" | `await confirm({ title, action, destructive })` |
| Result of an action | `showNotification()`, or `toast` from `sonner` |
| Pop-up form | `FormDialog`: Enter saves, and every way of closing it asks before typed text is lost |
| Other pop-up task | `Dialog` with `DialogHeader`, `DialogBody`, `DialogFooter` |
| One choice out of two to five, with room to explain each | `ChoiceList` |
| Choice in a form | `NativeSelect`, which opens the phone's own picker |
| Label, control, hint and error | `Field`, `FieldLabel`, `FieldDescription`, `FieldError` |

## Colour

Navy (`primary`) is for the main action, the current selection and data. The neutrals lean towards it. Every other colour means something:

| Token | Means |
|---|---|
| `success` | Done, won, active, on now |
| `warning` | Needs attention, partly done |
| `destructive` | Failed, lost, cancelled, or can't be undone |
| `info` | New or unread |

Each has a `-soft` background for badges and notes (`bg-success-soft text-success`, or `<Badge variant="success">`). Pair colour with a word, because some people can't tell the colours apart. Use tokens only: no `gray-500`, no hex, no gradients.

Charts use `--chart-1` to `--chart-5` in order. One series is always `--chart-1`.

## Type

Inter, one family. Page title `text-2xl font-semibold tracking-tight`, section title `text-base font-semibold`, body and controls `text-sm`, notes `text-xs text-muted-foreground`. Nothing is smaller than `text-xs`. Labels are in sentence case. Figures use `tabular-nums` and never wrap.

## Layout

- Pages are `flex flex-col gap-6` inside the width `Layout` sets.
- A `Card` groups one thing. Cards never sit inside cards: split content with hairlines (`divide-y`) or space.
- Tables are for comparing on desktop. Below `md`, show the same rows as a list.
- Controls are 36px tall with a mouse and 44px on touch screens. The components already do this, so leave their heights alone.
- The page scrolls, not a box inside it. On phones a 56px bar sits at the top and tabs at the bottom.

## Motion

Motion shows a change of state and takes 100 to 250ms, on `transform` and `opacity` only, with `ease-out`. Dialogs, menus and toasts already have theirs. Pages, lists and figures appear at once. Reduced-motion settings are respected in `index.css`.

## Words

- Buttons name their action: "Create group", "Delete user".
- Errors say what went wrong and what to do next. A server error (500 and above) also ends with its reference, which finds the call in the backend's log. `apiCall` puts it in the message. With words of your own, use `withReference()`, and `errorToast()` for a message that has to stay open.
- A figure that failed to load shows a dash and a message. It never shows as 0.
